import type { Row } from '../../../shared/contracts'
import { money } from '../../../shared/math'
import { displayDate } from './FormFields'

const paiseFromInput = (value: unknown): number => {
  const n = Number(value ?? 0)
  return Number.isFinite(n) ? Math.round(n * 100) : 0
}

const formatRupeesInput = (paise: number): string => {
  if (!paise) return '0'
  return (paise / 100).toFixed(2).replace(/\.00$/, '').replace(/(\.\d)0$/, '$1')
}

export function SettlementStatusBadge({
  docStatus,
  settlementStatus,
  compact = false,
}: {
  docStatus?: string
  settlementStatus?: string
  compact?: boolean
}) {
  if (docStatus === 'cancelled' || settlementStatus === 'Cancelled') {
    return <span className="status cancelled">cancelled</span>
  }
  const st = settlementStatus || 'Pending'
  const cls = st === 'Paid' ? 'paid' : st === 'Partial' ? 'partial' : 'pending'
  if (compact) {
    return <span className={`status ${cls}`}>{st}</span>
  }
  return <span className={`status ${cls}`}>Posted · {st}</span>
}

export interface PaymentCandidate extends Row {
  remainingDue: number
  settledPreviously: number
}

export function getPaymentCandidates(
  openItems: Row[] = [],
  payments: Row[] = [],
  form: Row,
): { eligible: PaymentCandidate[]; futureDated: PaymentCandidate[] } {
  const partyId = Number(form.partyId)
  if (!partyId) return { eligible: [], futureDated: [] }

  const origByItem: Record<number, number> = {}
  if (form._edit?.kind === 'payment') {
    const orig = payments.find((p) => p.id === form._edit.id)
    if (orig && orig.status === 'posted') {
      for (const a of orig.allocations ?? []) {
        if (a.active) {
          origByItem[a.open_item_id] =
            (origByItem[a.open_item_id] ?? 0) + Number(a.amount || 0) + Number(a.discount || 0)
        }
      }
    }
  }

  const isReceive = form.direction === 'receive'
  const candidates: PaymentCandidate[] = openItems
    .filter(
      (o) =>
        o.party_id === partyId &&
        ['sale', 'opening_receivable'].includes(o.kind) === isReceive,
    )
    .map((o) => {
      const creditBack = origByItem[o.id] ?? 0
      const remainingDue = Number(o.outstanding || 0) + creditBack
      const settledPreviously = Math.max(0, Number(o.amount || 0) - remainingDue)
      return {
        ...o,
        remainingDue,
        settledPreviously,
      }
    })
    .filter((o) => o.remainingDue > 0)

  const payDate = String(form.date || '')
  return {
    eligible: candidates.filter((o) => !payDate || o.bill_date <= payDate),
    futureDated: candidates.filter((o) => Boolean(payDate && o.bill_date > payDate)),
  }
}

export function PaymentAllocationSection({
  form,
  openItems,
  payments,
  onAllocationsChange,
}: {
  form: Row
  openItems: Row[]
  payments: Row[]
  onAllocationsChange: (allocations: Row[]) => void
}) {
  const { eligible, futureDated } = getPaymentCandidates(openItems, payments, form)
  const allocations: Row[] = Array.isArray(form.allocations) ? form.allocations : []
  const allocById = new Map<number, Row>(allocations.map((a) => [Number(a.itemId), a]))

  const allSelected =
    eligible.length > 0 && eligible.every((o) => allocById.has(Number(o.id)))

  const toggleAll = (checked: boolean) => {
    if (!checked) {
      onAllocationsChange([])
      return
    }
    const next = eligible.map((o) => {
      const existing = allocById.get(Number(o.id))
      if (existing) return existing
      return {
        itemId: o.id,
        amount: formatRupeesInput(o.remainingDue),
        discount: '0',
      }
    })
    onAllocationsChange(next)
  }

  const toggleRow = (o: PaymentCandidate, checked: boolean) => {
    if (!checked) {
      onAllocationsChange(allocations.filter((a) => Number(a.itemId) !== Number(o.id)))
      return
    }
    onAllocationsChange([
      ...allocations.filter((a) => Number(a.itemId) !== Number(o.id)),
      {
        itemId: o.id,
        amount: formatRupeesInput(o.remainingDue),
        discount: '0',
      },
    ])
  }

  const updateRowField = (itemId: number, field: 'amount' | 'discount', value: string) => {
    const existing = allocById.get(itemId)
    if (!existing) {
      onAllocationsChange([
        ...allocations,
        {
          itemId,
          amount: field === 'amount' ? value : '0',
          discount: field === 'discount' ? value : '0',
        },
      ])
      return
    }
    onAllocationsChange(
      allocations.map((a) => (Number(a.itemId) === itemId ? { ...a, [field]: value } : a)),
    )
  }

  const fitBalance = (o: PaymentCandidate, mode: 'adjustPaid' | 'waiveRest') => {
    const existing = allocById.get(Number(o.id)) ?? { itemId: o.id, amount: '0', discount: '0' }
    if (mode === 'adjustPaid') {
      const disc = Math.max(0, paiseFromInput(existing.discount))
      const cappedPaid = Math.max(0, o.remainingDue - disc)
      updateRowField(Number(o.id), 'amount', formatRupeesInput(cappedPaid))
    } else {
      const paid = Math.max(0, paiseFromInput(existing.amount))
      const restDisc = Math.max(0, o.remainingDue - paid)
      updateRowField(Number(o.id), 'discount', formatRupeesInput(restDisc))
    }
  }

  const selectedRows = eligible
    .filter((o) => allocById.has(Number(o.id)))
    .map((o) => {
      const entry = allocById.get(Number(o.id))!
      const cashPaise = paiseFromInput(entry.amount)
      const discPaise = paiseFromInput(entry.discount)
      return { o, cashPaise, discPaise, settledPaise: cashPaise + discPaise }
    })

  const totalCashBills = selectedRows.reduce((s, r) => s + r.cashPaise, 0)
  const totalDiscount = selectedRows.reduce((s, r) => s + r.discPaise, 0)
  const extraAdvance = paiseFromInput(form.extraAdvance)
  const totalCashBank = totalCashBills + extraAdvance
  const hasOverAllocation = selectedRows.some(
    (r) => r.cashPaise < 0 || r.discPaise < 0 || r.settledPaise > r.o.remainingDue,
  )

  return (
    <div className="alloc-section">
      <div className="alloc-header">
        <div>
          <strong>
            Pending {form.direction === 'receive' ? 'receivable' : 'payable'} invoices
          </strong>
          <span className="muted-inline">
            {eligible.length
              ? ` · ${eligible.length} pending (${allocations.length} selected)`
              : ''}
          </span>
        </div>
        {eligible.length > 0 && (
          <div className="alloc-quick-actions">
            <button
              type="button"
              onClick={() => toggleAll(true)}
              disabled={allSelected}
            >
              Select all pending
            </button>
            <button
              type="button"
              onClick={() => toggleAll(false)}
              disabled={allocations.length === 0}
            >
              Clear selection
            </button>
          </div>
        )}
      </div>

      {!form.partyId ? (
        <p className="muted alloc-empty">
          Select a party above to compare pending invoices, enter partial payments, or apply discounts.
        </p>
      ) : eligible.length === 0 ? (
        <p className="muted alloc-empty">
          No pending {form.direction === 'receive' ? 'receivable' : 'payable'} invoices on or before{' '}
          {displayDate(form.date)}. You can still enter an Extra advance / on-account amount above.
        </p>
      ) : (
        <div className="alloc-table-wrap">
          <table className="alloc-table">
            <thead>
              <tr>
                <th className="check-col">
                  <input
                    type="checkbox"
                    aria-label="Select all pending invoices"
                    checked={allSelected}
                    onChange={(e) => toggleAll(e.target.checked)}
                  />
                </th>
                <th>Invoice / Slip</th>
                <th>Date / Due</th>
                <th className="num">Original</th>
                <th className="num">Settled</th>
                <th className="num">Remaining due</th>
                <th className="num">
                  {form.direction === 'receive' ? 'Received ₹' : 'Paid ₹'}
                </th>
                <th className="num">Discount ₹</th>
                <th className="num">Still pending</th>
              </tr>
            </thead>
            <tbody>
              {eligible.map((o) => {
                const entry = allocById.get(Number(o.id))
                const checked = Boolean(entry)
                const cashPaise = checked ? paiseFromInput(entry?.amount) : 0
                const discPaise = checked ? paiseFromInput(entry?.discount) : 0
                const settledPaise = cashPaise + discPaise
                const stillPending = o.remainingDue - settledPaise
                const invalid = checked && (cashPaise < 0 || discPaise < 0 || stillPending < 0)

                return (
                  <tr
                    key={o.id}
                    className={`${checked ? 'selected-row' : ''} ${invalid ? 'invalid-row' : ''}`}
                  >
                    <td className="check-col">
                      <input
                        type="checkbox"
                        aria-label={`Select ${o.reference}`}
                        checked={checked}
                        onChange={(e) => toggleRow(o, e.target.checked)}
                      />
                    </td>
                    <td>
                      <div className="alloc-ref">
                        <strong>{o.reference}</strong>
                        {o.slip_no ? <span className="slip-pill">SLIP {o.slip_no}</span> : null}
                        {o.kind === 'brokerage' ? (
                          <span className="kind-pill">BROKERAGE</span>
                        ) : null}
                      </div>
                    </td>
                    <td>
                      <div>{displayDate(o.bill_date)}</div>
                      {o.due_date ? (
                        <div className={`small-due ${o.overdue ? 'overdue' : ''}`}>
                          Due {displayDate(o.due_date)}
                          {o.overdue ? ' · Overdue' : ''}
                        </div>
                      ) : null}
                    </td>
                    <td className="num">{money(o.amount)}</td>
                    <td className="num">
                      {o.settledPreviously > 0 ? money(o.settledPreviously) : '—'}
                    </td>
                    <td className="num due-cell">{money(o.remainingDue)}</td>
                    <td className="num input-cell">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label={`${form.direction === 'receive' ? 'Received' : 'Paid'} ${o.reference}`}
                        disabled={!checked}
                        value={checked ? (entry?.amount ?? '') : ''}
                        placeholder="0"
                        onChange={(e) =>
                          updateRowField(Number(o.id), 'amount', e.target.value)
                        }
                      />
                    </td>
                    <td className="num input-cell">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        aria-label={`Discount ${o.reference}`}
                        disabled={!checked}
                        value={checked ? (entry?.discount ?? '') : ''}
                        placeholder="0"
                        onChange={(e) =>
                          updateRowField(Number(o.id), 'discount', e.target.value)
                        }
                      />
                    </td>
                    <td className="num still-cell">
                      {!checked ? (
                        <span className="status pending">{money(o.remainingDue)}</span>
                      ) : invalid ? (
                        <div className="invalid-cell">
                          <span>Exceeds due</span>
                          <button
                            type="button"
                            className="tiny-btn"
                            onClick={() => fitBalance(o, 'adjustPaid')}
                          >
                            Fit paid
                          </button>
                        </div>
                      ) : stillPending === 0 ? (
                        <span className="status paid">₹0.00 · Paid</span>
                      ) : (
                        <div className="partial-cell">
                          <span className="status partial">{money(stillPending)}</span>
                          {discPaise === 0 && (
                            <button
                              type="button"
                              className="tiny-btn"
                              title="Put remaining balance into Discount ₹ to close this invoice"
                              onClick={() => fitBalance(o, 'waiveRest')}
                            >
                              Disc. rest
                            </button>
                          )}
                        </div>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {futureDated.length > 0 && (
        <p className="future-note">
          {futureDated.length} pending invoice(s) ({futureDated.map((x) => x.reference).join(', ')})
          are dated after {displayDate(form.date)} and cannot be settled on an earlier date.
        </p>
      )}

      {(eligible.length > 0 || extraAdvance > 0) && (
        <div className="alloc-summary">
          <div>
            <span>Invoices cash / bank</span>
            <strong>{money(totalCashBills)}</strong>
          </div>
          <div>
            <span>Discount {form.direction === 'receive' ? 'allowed' : 'received'}</span>
            <strong>{money(totalDiscount)}</strong>
          </div>
          <div>
            <span>Total settled on bills</span>
            <strong>{money(totalCashBills + totalDiscount)}</strong>
          </div>
          {extraAdvance > 0 && (
            <div>
              <span>Extra advance</span>
              <strong>{money(extraAdvance)}</strong>
            </div>
          )}
          <div className="total-box">
            <span>Total cash / bank</span>
            <strong>{money(totalCashBank)}</strong>
          </div>
        </div>
      )}

      {totalCashBank === 0 && totalDiscount > 0 && !hasOverAllocation && (
        <p className="pure-disc-note">
          Pure discount settlement (₹0.00 cash/bank movement) — Cash / Bank account is optional and
          the discount posts directly to{' '}
          {form.direction === 'receive' ? 'DISCOUNT ALLOWED' : 'DISCOUNT RECEIVED'}.
        </p>
      )}

      {hasOverAllocation && (
        <p className="alloc-error">
          Paid + Discount cannot exceed an invoice&apos;s Remaining Due. Reduce the amount or click
          &quot;Fit paid&quot;.
        </p>
      )}
    </div>
  )
}
