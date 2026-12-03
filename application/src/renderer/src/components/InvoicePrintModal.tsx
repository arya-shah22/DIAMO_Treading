import { useEffect, useState } from 'react'
import { FileDown, MessageCircle, Printer, X } from 'lucide-react'
import type { InvoicePrintPayload, Row } from '../../../shared/contracts'
import { money } from '../../../shared/math'
import { ct, displayDate } from './FormFields'

export const DEFAULT_INVOICE_TERMS = [
  '1. Goods once sold will not be returned or exchanged.',
  '2. Payment must be cleared on or before the agreed due date.',
  '3. All disputes are subject to local jurisdiction only.',
].join('\n')

const ONES = [
  '',
  'ONE',
  'TWO',
  'THREE',
  'FOUR',
  'FIVE',
  'SIX',
  'SEVEN',
  'EIGHT',
  'NINE',
  'TEN',
  'ELEVEN',
  'TWELVE',
  'THIRTEEN',
  'FOURTEEN',
  'FIFTEEN',
  'SIXTEEN',
  'SEVENTEEN',
  'EIGHTEEN',
  'NINETEEN',
]
const TENS = ['', '', 'TWENTY', 'THIRTY', 'FORTY', 'FIFTY', 'SIXTY', 'SEVENTY', 'EIGHTY', 'NINETY']

function twoDigitsToWords(n: number): string {
  if (n < 20) return ONES[n]
  return [TENS[Math.floor(n / 10)], ONES[n % 10]].filter(Boolean).join(' ')
}

function intToIndianWords(n: number): string {
  if (n === 0) return 'ZERO'
  const parts: string[] = []
  const crore = Math.floor(n / 10000000)
  n %= 10000000
  const lakh = Math.floor(n / 100000)
  n %= 100000
  const thousand = Math.floor(n / 1000)
  n %= 1000
  const hundred = Math.floor(n / 100)
  const rest = n % 100
  if (crore) parts.push(`${intToIndianWords(crore)} CRORE`)
  if (lakh) parts.push(`${twoDigitsToWords(lakh)} LAKH`)
  if (thousand) parts.push(`${twoDigitsToWords(thousand)} THOUSAND`)
  if (hundred) parts.push(`${ONES[hundred]} HUNDRED`)
  if (rest) parts.push(twoDigitsToWords(rest))
  return parts.join(' ')
}

export function amountInWordsInr(paise: number): string {
  const abs = Math.abs(Math.round(Number(paise || 0)))
  const rupees = Math.floor(abs / 100)
  const paisa = abs % 100
  const prefix = paise < 0 ? 'MINUS ' : ''
  const rupeePart = `${intToIndianWords(rupees)} RUPEES`
  const paisaPart = paisa > 0 ? ` AND ${twoDigitsToWords(paisa)} PAISE` : ''
  return `INR ${prefix}${rupeePart}${paisaPart} ONLY`
}

const fmtUsd = (val: string | number | null | undefined): string => {
  const n = Number(val)
  if (!Number.isFinite(n)) return ''
  return '$' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

function formatLineCell(
  currency: string | undefined,
  inrPaise: number,
  usdAmount: string | number | null | undefined,
  exRate: string | number | null | undefined,
): { main: string; sub?: string } {
  const isUsd = currency === 'USD'
  const usdText = usdAmount !== undefined && usdAmount !== null && usdAmount !== '' ? fmtUsd(usdAmount) : ''
  const fx = exRate && Number(exRate) > 0 ? ` @ ₹${exRate} / $` : ''
  if (isUsd && usdText) {
    return {
      main: usdText,
      sub: `${money(inrPaise)}${fx}`,
    }
  }
  return {
    main: money(inrPaise),
    sub: usdText ? `${usdText}${fx}` : undefined,
  }
}

export function buildInvoicePayload(kind: string, doc: Row, state: Row): InvoicePrintPayload {
  const profile = state.profile ?? {}
  const parties: Row[] = state.parties ?? []
  const qualities: Row[] = state.qualities ?? []
  const banks: Row[] = state.banks ?? []
  const activeBank = banks.find((b) => b.active !== 0)
  const bankLine = activeBank
    ? [
        activeBank.bank_name,
        activeBank.account_number ? `A/C ${activeBank.account_number}` : '',
        activeBank.ifsc ? `IFSC ${activeBank.ifsc}` : '',
        activeBank.holder ? `HOLDER ${activeBank.holder}` : '',
      ]
        .filter(Boolean)
        .join(' · ')
    : ''
  const rawTerms = String(state.settings?.invoice_terms ?? '').trim()
  const termsText = rawTerms || DEFAULT_INVOICE_TERMS

  const partyObj = parties.find((p) => p.id === doc.party_id || p.name === doc.party)
  const partyDetails = partyObj
    ? [
        partyObj.contact_person ? `Attn: ${partyObj.contact_person}` : '',
        partyObj.phone ? `Phone: ${partyObj.phone}` : '',
        partyObj.address ? partyObj.address : '',
        [partyObj.pan ? `PAN: ${partyObj.pan}` : '', partyObj.gstin ? `GSTIN: ${partyObj.gstin}` : '']
          .filter(Boolean)
          .join(' · '),
      ].filter(Boolean)
    : []

  const statusLabel = doc.reversed
    ? 'REVERSED'
    : doc.status === 'cancelled'
      ? 'CANCELLED'
      : doc.settlement_status
        ? `POSTED · ${String(doc.settlement_status).toUpperCase()}`
        : String(doc.status ?? 'POSTED').toUpperCase()

  const base = {
    statusLabel,
    companyName: String(profile.name || 'DIAMO'),
    companyAddress: String(profile.address || ''),
    companyContact: String(profile.contact || ''),
    companyLogoDataUrl: String(state.companyLogo || ''),
    partyDetails,
    remarks: String(doc.remarks ?? doc.narration ?? ''),
    bankLine,
    termsText,
  }

  if (kind === 'purchase' || kind === 'sale') {
    const isPurchase = kind === 'purchase'
    const items: Row[] = doc.items ?? []
    const columns: InvoicePrintPayload['columns'] = [
      { label: 'Sr.', align: 'left' },
      { label: 'Product Category', align: 'left' },
      { label: 'Carats', align: 'right' },
      { label: 'Price / ct', align: 'right' },
      { label: 'Total Price', align: 'right' },
      { label: 'Less %', align: 'right' },
      { label: 'Total Price After Less', align: 'right' },
    ]
    const lineRows: InvoicePrintPayload['lineRows'] = items.map((l, idx) => {
      const qName =
        l.quality ?? qualities.find((q) => q.id === l.quality_id)?.name ?? `QUALITY #${l.quality_id}`
      const st = l.stone ?? l.stones?.[0]
      const srLabel = st?.sr_no ? String(st.sr_no) : String(idx + 1)
      const specsSub = st
        ? [
            st.shape,
            st.fancy_color || st.color,
            st.clarity,
            [st.cut, st.polish, st.symmetry].filter(Boolean).join('/'),
            st.report_number ? `${st.lab || 'LAB'} #${st.report_number}` : '',
          ]
            .filter(Boolean)
            .join(' · ')
        : ''
      const exRateNum = Number(l.exchange_rate || 0)
      const grossUsd =
        l.price_currency === 'USD' && exRateNum > 0
          ? (Number(l.gross || 0) / 100 / exRateNum).toFixed(2)
          : undefined
      const pricePerCtCell = formatLineCell(
        l.price_currency,
        Math.round(Number(l.rate || 0) * 100),
        l.rate_usd,
        l.exchange_rate,
      )
      const grossCell = formatLineCell(l.price_currency, Number(l.gross || 0), grossUsd, l.exchange_rate)
      const netCell = formatLineCell(l.price_currency, Number(l.net || 0), l.total_usd, l.exchange_rate)
      return [
        { main: srLabel },
        { main: qName, sub: specsSub || undefined },
        { main: `${ct(l.carats)} ct` },
        pricePerCtCell,
        grossCell,
        { main: `${l.less_pct ?? '0'}%` },
        netCell,
      ]
    })

    const subAfterLess = items.reduce((s, l) => s + Number(l.net || 0), 0)
    const grandTotal = isPurchase ? Number(doc.supplier_total || 0) : Number(doc.invoice_total || 0)
    const outstanding = Number(doc.outstanding ?? 0)
    const paidSoFar = doc.status === 'cancelled' ? 0 : Math.max(0, grandTotal - outstanding)
    const summaryRows: InvoicePrintPayload['summaryRows'] = [
      { label: 'Subtotal After Less', main: money(subAfterLess) },
    ]
    if (isPurchase) {
      for (const exp of doc.expenses ?? []) {
        summaryRows.push({
          label: `Expense · ${exp.description || 'CHARGES'} (${exp.mode === 'supplier' ? 'Supplier' : exp.account || 'Separate'})`,
          main: money(exp.amount),
        })
      }
      summaryRows.push({
        label: 'Final Supplier Payable Total',
        ...formatLineCell(doc.display_currency, grandTotal, doc.total_usd, doc.exchange_rate),
        emphasis: true,
      })
      summaryRows.push({ label: 'Inventory Cost', main: money(Number(doc.stock_total || 0)) })
      summaryRows.push({ label: 'Paid So Far', main: money(paidSoFar) })
      summaryRows.push({
        label: 'Remaining Balance Due',
        main: money(doc.status === 'cancelled' ? 0 : outstanding),
        emphasis: true,
      })
    } else {
      for (const exp of (doc.saleExpenses ?? []).filter((e: Row) => e.client_effect !== 'none')) {
        const isReduce = exp.client_effect === 'reduce'
        summaryRows.push({
          label: `${isReduce ? 'Expense Deduction (−)' : 'Extra Expense (+)'} · ${exp.description || 'EXPENSE'}`,
          main: money(isReduce ? -Number(exp.amount || 0) : Number(exp.amount || 0)),
        })
      }
      for (const adj of doc.adjustments ?? []) {
        summaryRows.push({
          label: `Adjustment · ${adj.description || 'ADJUSTMENT'}`,
          main: money(Number(adj.amount || 0)),
        })
      }
      summaryRows.push({
        label: 'Final Invoice Total (Net Receivable)',
        ...formatLineCell(doc.display_currency, grandTotal, doc.total_usd, doc.exchange_rate),
        emphasis: true,
      })
      for (const b of doc.brokerages ?? []) {
        summaryRows.push({
          label: `Brokerage · ${b.broker || `BROKER #${b.broker_id}`} (${b.mode === 'percent' ? `${b.input_value}%` : 'Fixed'})`,
          main: money(Number(b.amount || 0)),
        })
      }
      if (Number(doc.brokerage || 0) > 0) {
        summaryRows.push({ label: 'Total Brokerage', main: money(Number(doc.brokerage || 0)) })
      }
      summaryRows.push({ label: 'Received / Discount Settled', main: money(paidSoFar) })
      summaryRows.push({
        label: 'Remaining Balance Due',
        main: money(doc.status === 'cancelled' ? 0 : outstanding),
        emphasis: true,
      })
    }

    return {
      ...base,
      billTitle: isPurchase ? 'PURCHASE INVOICE' : 'SALE INVOICE',
      partyHeading: isPurchase ? 'Supplier Details' : 'Customer Details',
      partyName: String(doc.party ?? partyObj?.name ?? '—'),
      metaRows: [
        { label: 'Invoice No.', value: String(doc.number ?? '—') },
        { label: 'Invoice Date', value: displayDate(doc.bill_date) },
        ...(doc.slip_no ? [{ label: 'Slip No.', value: String(doc.slip_no) }] : []),
        { label: 'Due Date', value: displayDate(doc.due_date ?? doc.bill_date) },
      ],
      columns,
      lineRows,
      summaryRows,
      amountInWords: amountInWordsInr(grandTotal),
    }
  }

  if (kind === 'payment') {
    const allocs: Row[] = (doc.allocations ?? []).filter((a: Row) => a.active !== 0)
    const allocatedCash = allocs.reduce((s, a) => s + Number(a.amount || 0), 0)
    const advanceAmt = Math.max(0, Number(doc.amount || 0) - allocatedCash)
    const discountTotal = Number(doc.discount_total || 0)
    const totalSettled = Number(doc.amount || 0) + discountTotal

    return {
      ...base,
      billTitle: doc.direction === 'receive' ? 'RECEIPT VOUCHER' : 'PAYMENT VOUCHER',
      partyHeading: doc.direction === 'receive' ? 'Received From' : 'Paid To',
      partyName: String(doc.party ?? partyObj?.name ?? '—'),
      metaRows: [
        { label: 'Voucher No.', value: String(doc.number ?? '—') },
        { label: 'Date', value: displayDate(doc.payment_date) },
        { label: 'Mode', value: String(doc.mode || '—') },
        { label: 'Account', value: String(doc.account_name || 'DISCOUNT ADJUSTMENT') },
        ...(doc.reference ? [{ label: 'Reference', value: String(doc.reference) }] : []),
      ],
      columns: [
        { label: 'Invoice', align: 'left' },
        { label: 'Slip No.', align: 'left' },
        { label: 'Bill Date', align: 'left' },
        { label: 'Paid / Rec ₹', align: 'right' },
        { label: 'Discount ₹', align: 'right' },
        { label: 'Total Settled ₹', align: 'right' },
      ],
      lineRows: allocs.map((a) => [
        { main: String(a.reference || '—') },
        { main: String(a.slip_no || '—') },
        { main: a.bill_date ? displayDate(a.bill_date) : '—' },
        { main: money(Number(a.amount || 0)) },
        { main: money(Number(a.discount || 0)) },
        { main: money(Number(a.amount || 0) + Number(a.discount || 0)) },
      ]),
      summaryRows: [
        { label: 'Cash / Bank Amount', main: money(Number(doc.amount || 0)) },
        ...(discountTotal > 0
          ? [
              {
                label: doc.direction === 'receive' ? 'Discount Allowed' : 'Discount Received',
                main: money(discountTotal),
              },
            ]
          : []),
        ...(advanceAmt > 0 ? [{ label: 'Unapplied Advance', main: money(advanceAmt) }] : []),
        { label: 'Total Settled', main: money(totalSettled), emphasis: true },
      ],
      amountInWords: amountInWordsInr(totalSettled),
    }
  }

  if (kind === 'loan') {
    return {
      ...base,
      billTitle: doc.kind === 'taken' ? 'LOAN TAKEN VOUCHER' : 'LOAN GIVEN VOUCHER',
      partyHeading: doc.kind === 'taken' ? 'Lender Details' : 'Borrower Details',
      partyName: String(doc.party ?? partyObj?.name ?? '—'),
      metaRows: [
        { label: 'Loan No.', value: String(doc.number ?? '—') },
        { label: 'Loan Date', value: displayDate(doc.loan_date) },
        { label: 'Rate / Basis', value: `${doc.rate}% (${doc.frequency})` },
        { label: 'Return Date', value: doc.return_date ? displayDate(doc.return_date) : 'Open' },
      ],
      columns: [
        { label: 'Particulars', align: 'left' },
        { label: 'Rate & Basis', align: 'left' },
        { label: 'Amount ₹', align: 'right' },
      ],
      lineRows: [
        [
          { main: `Loan Principal (${doc.kind === 'taken' ? 'Taken' : 'Given'})` },
          { main: `${doc.rate}% ${doc.frequency}` },
          { main: money(Number(doc.principal || 0)) },
        ],
        [
          { main: 'Interest Accrued till Period End' },
          { main: 'Accrual basis' },
          { main: money(Number(doc.accrued || 0)) },
        ],
        [
          { main: 'Interest Paid / Received' },
          { main: 'Settled' },
          { main: money(Number(doc.paid || 0)) },
        ],
      ],
      summaryRows: [
        { label: 'Principal Amount', main: money(Number(doc.principal || 0)) },
        { label: 'Interest Due', main: money(Number(doc.outstanding || 0)) },
        {
          label: 'Total Principal + Interest Due',
          main: money(
            (doc.status === 'closed' || doc.status === 'cancelled' ? 0 : Number(doc.principal || 0)) +
              Number(doc.outstanding || 0),
          ),
          emphasis: true,
        },
      ],
      amountInWords: amountInWordsInr(Number(doc.principal || 0)),
    }
  }

  const lines: Row[] = doc.lines ?? []
  const totalDebit = lines.reduce((s, l) => s + Number(l.debit || 0), 0)
  const totalCredit = lines.reduce((s, l) => s + Number(l.credit || 0), 0)
  const isTransfer = kind === 'transfer'
  return {
    ...base,
    billTitle: isTransfer ? 'FUND TRANSFER VOUCHER' : 'JOURNAL VOUCHER',
    partyHeading: 'Voucher Particulars',
    partyName: isTransfer ? `${doc.from ?? 'SOURCE'} → ${doc.to ?? 'DESTINATION'}` : 'INTERNAL JOURNAL',
    metaRows: [
      { label: 'Voucher No.', value: String(doc.number ?? '—') },
      { label: 'Date', value: displayDate(doc.transfer_date ?? doc.entry_date) },
      ...(doc.reference ? [{ label: 'Reference', value: String(doc.reference) }] : []),
    ],
    columns: [
      { label: 'Account', align: 'left' },
      { label: 'Debit ₹', align: 'right' },
      { label: 'Credit ₹', align: 'right' },
    ],
    lineRows: isTransfer
      ? [
          [{ main: String(doc.to ?? 'Destination') }, { main: money(Number(doc.amount || 0)) }, { main: '—' }],
          [{ main: String(doc.from ?? 'Source') }, { main: '—' }, { main: money(Number(doc.amount || 0)) }],
        ]
      : lines.map((l) => [
          { main: String(l.account || '') },
          { main: l.debit ? money(Number(l.debit)) : '—' },
          { main: l.credit ? money(Number(l.credit)) : '—' },
        ]),
    summaryRows: [
      {
        label: 'Voucher Total',
        main: money(isTransfer ? Number(doc.amount || 0) : totalDebit || totalCredit),
        emphasis: true,
      },
    ],
    amountInWords: amountInWordsInr(isTransfer ? Number(doc.amount || 0) : totalDebit),
  }
}

export function InvoicePrintModal({
  kind,
  doc,
  state,
  onSendWhatsApp,
  onClose,
}: {
  kind: string
  doc: Row
  state: Row
  onSendWhatsApp?: () => Promise<void> | void
  onClose: () => void
}) {
  const [busy, setBusy] = useState<'print' | 'pdf' | 'whatsapp' | null>(null)
  const [statusMsg, setStatusMsg] = useState('')
  const [error, setError] = useState('')
  const payload = buildInvoicePayload(kind, doc, state)
  const termsLines = payload.termsText
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [busy, onClose])

  async function runExport(mode: 'print' | 'pdf') {
    setBusy(mode)
    setError('')
    setStatusMsg('')
    try {
      const title = `${payload.billTitle} ${doc.number ?? ''}`.trim()
      const res = await window.diamo.exportInvoice(mode, title, payload)
      if (!res.ok) throw Error(res.error)
      if (res.data) setStatusMsg(mode === 'pdf' ? `Saved PDF: ${res.data}` : res.data)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(null)
    }
  }

  const colWidths =
    payload.columns.length === 7
      ? ['10%', '23%', '9%', '16%', '17%', '8%', '17%']
      : payload.columns.length === 6
        ? ['18%', '14%', '14%', '18%', '16%', '20%']
        : payload.columns.length === 3
          ? ['52%', '24%', '24%']
          : payload.columns.map(() => `${(100 / payload.columns.length).toFixed(2)}%`)

  return (
    <div
      className="confirm-overlay print-preview-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <section
        className="confirm-dialog print-preview-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`Print preview ${doc.number ?? payload.billTitle}`}
      >
        <header className="confirm-header">
          <div className="confirm-title">
            <Printer size={18} />
            <h2>
              Print preview · {payload.billTitle} {doc.number ?? ''}
            </h2>
          </div>
          <div className="print-toolbar-actions">
            <span className="a4-badge">A4 · 210 × 297 mm</span>
            <button type="button" onClick={() => void runExport('pdf')} disabled={Boolean(busy)}>
              <FileDown size={15} />
              {busy === 'pdf' ? 'Saving PDF…' : 'Save as PDF'}
            </button>
            {onSendWhatsApp && (
              <button
                type="button"
                className="whatsapp-btn"
                onClick={async () => {
                  setBusy('whatsapp')
                  setError('')
                  setStatusMsg('')
                  try {
                    await onSendWhatsApp()
                    setStatusMsg('WhatsApp chat opened with invoice text & PDF ready.')
                  } catch (e) {
                    setError(e instanceof Error ? e.message : String(e))
                  } finally {
                    setBusy(null)
                  }
                }}
                disabled={Boolean(busy)}
              >
                <MessageCircle size={15} />
                {busy === 'whatsapp' ? 'Opening…' : 'WhatsApp'}
              </button>
            )}
            <button
              type="button"
              className="primary"
              onClick={() => void runExport('print')}
              disabled={Boolean(busy)}
            >
              <Printer size={15} />
              {busy === 'print' ? 'Printing…' : 'Print'}
            </button>
            <button type="button" className="icon-btn" aria-label="Close" onClick={() => !busy && onClose()}>
              <X size={17} />
            </button>
          </div>
        </header>

        <div className="print-preview-scroll">
          {error && <p className="error">{error}</p>}
          {statusMsg && <p className="pure-disc-note" style={{ marginBottom: 10 }}>{statusMsg}</p>}

          <div className="invoice-sheet" data-paper="A4">
            <div className="invoice-frame">
              {/* Section 1: Header — Company Details & Bill Title */}
              <section className="inv-sec inv-sec-1">
              <div className="inv-brand">
                {payload.companyLogoDataUrl ? (
                  <img src={payload.companyLogoDataUrl} alt="Company logo" className="inv-logo" />
                ) : null}
                <div>
                  <h3>{payload.companyName}</h3>
                  {payload.companyAddress && <p>{payload.companyAddress}</p>}
                  {payload.companyContact && <p>{payload.companyContact}</p>}
                </div>
              </div>
              <div className="inv-bill-head">
                <strong>{payload.billTitle}</strong>
                <span
                  className={`status ${/cancel|revers/i.test(payload.statusLabel) ? 'cancelled' : 'paid'}`}
                >
                  {payload.statusLabel}
                </span>
              </div>
            </section>

            {/* Section 2: Party Name & Invoice / Voucher Number */}
            <section className="inv-sec inv-sec-2">
              <div>
                <div className="inv-box-label">{payload.partyHeading}</div>
                <div className="inv-party-name">{payload.partyName}</div>
                {payload.partyDetails.map((d, i) => (
                  <p key={i} className="inv-muted">
                    {d}
                  </p>
                ))}
              </div>
              <div>
                <div className="inv-box-label">Invoice / Voucher Details</div>
                <dl className="inv-meta-grid">
                  {payload.metaRows.map((m) => (
                    <div key={m.label} className="inv-meta-row">
                      <dt>{m.label}</dt>
                      <dd>{m.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            </section>

            {/* Section 3: Product / Transaction Details Table */}
            <section className="inv-sec inv-sec-3">
              <table className="inv-items-table">
                <colgroup>
                  {colWidths.map((w, idx) => (
                    <col key={idx} style={{ width: w }} />
                  ))}
                </colgroup>
                <thead>
                  <tr>
                    {payload.columns.map((c) => (
                      <th key={c.label} className={c.align === 'right' ? 'num' : ''}>
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {payload.lineRows.length ? (
                    payload.lineRows.map((cells, rIdx) => (
                      <tr key={rIdx}>
                        {cells.map((cell, cIdx) => (
                          <td
                            key={cIdx}
                            className={payload.columns[cIdx]?.align === 'right' ? 'num' : ''}
                          >
                            <div>{cell.main}</div>
                            {cell.sub && <div className="inv-cell-sub">{cell.sub}</div>}
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={payload.columns.length} className="inv-muted">
                        No line items recorded.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </section>

            {/* Section 4: Final Price, Brokerage, Expenses & Balance */}
            <section className="inv-sec inv-sec-4">
              <div className="inv-summary-grid">
                <div>
                  {payload.amountInWords && (
                    <div className="inv-words-box">
                      <div className="inv-box-label">Amount in Words</div>
                      <strong>{payload.amountInWords}</strong>
                    </div>
                  )}
                </div>
                <table className="inv-summary-table">
                  <tbody>
                    {payload.summaryRows.map((r, i) => (
                      <tr key={i} className={r.emphasis ? 'emph' : ''}>
                        <td>{r.label}</td>
                        <td>
                          <div>{r.main}</div>
                          {r.sub && <div className="inv-cell-sub">{r.sub}</div>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>

            {/* Section 5: Terms & Conditions and Footer */}
            <section className="inv-sec inv-sec-5">
              {payload.remarks && (
                <div>
                  <div className="inv-box-label">Remarks</div>
                  <div>{payload.remarks}</div>
                </div>
              )}
              {payload.bankLine && (
                <div>
                  <div className="inv-box-label">Bank Details</div>
                  <div>{payload.bankLine}</div>
                </div>
              )}
              {termsLines.length > 0 && (
                <div>
                  <div className="inv-box-label">Terms &amp; Conditions</div>
                  <ol className="inv-terms-list">
                    {termsLines.map((line, i) => (
                      <li key={i}>{line.replace(/^\d+[\.)]\s*/, '')}</li>
                    ))}
                  </ol>
                </div>
              )}
              </section>
            </div>
          </div>
        </div>
      </section>
    </div>
  )
}
