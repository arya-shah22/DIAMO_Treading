import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Plus, X } from 'lucide-react'
import type { Row } from '../../../shared/contracts'
import { DEFAULT_COUNTRY_CODE, joinPhone } from '../../../shared/countries'
import { Field, PhoneInputField, dismissSelectPickers } from './FormFields'

export type QuickAddTarget =
  | { kind: 'party'; role: 'supplier' | 'customer' | 'broker'; rowIndex?: number }
  | { kind: 'quality'; rowIndex: number }

const ROLE_LABELS: Record<'supplier' | 'customer' | 'broker' | 'other', string> = {
  supplier: 'Supplier',
  customer: 'Customer',
  broker: 'Broker',
  other: 'Other',
}

export function QuickAddMasterModal({
  target,
  defaultHike,
  existingQualities,
  onSaveParty,
  onSaveQuality,
  onUseExistingQuality,
  onClose,
}: {
  target: QuickAddTarget
  defaultHike: string
  existingQualities: Row[]
  onSaveParty: (payload: Row) => Promise<void>
  onSaveQuality: (payload: Row) => Promise<void>
  onUseExistingQuality: (qualityId: number) => void
  onClose: () => void
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [moreOpen, setMoreOpen] = useState(false)
  const firstInputWrapRef = useRef<HTMLDivElement>(null)

  const [partyForm, setPartyForm] = useState<Row>(() => ({
    name: '',
    phoneCountryCode: DEFAULT_COUNTRY_CODE,
    phoneNumber: '',
    creditDays: '0',
    roles: target.kind === 'party' ? [target.role] : ['supplier'],
    contactPerson: '',
    email: '',
    address: '',
    pan: '',
    gstin: '',
    remarks: '',
  }))

  const [qualityForm, setQualityForm] = useState<Row>(() => ({
    name: '',
    inventoryMode: 'bulk',
    hike: defaultHike || '5',
    description: '',
  }))

  useLayoutEffect(() => {
    dismissSelectPickers(null, '.quick-add-dialog')
  }, [])

  useEffect(() => {
    const input = firstInputWrapRef.current?.querySelector('input')
    input?.focus()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault()
        e.stopPropagation()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [busy, onClose])

  const duplicateQuality =
    target.kind === 'quality' && qualityForm.name.trim()
      ? existingQualities.find(
        (q) =>
          String(q.name || '').trim().toUpperCase() ===
          qualityForm.name.trim().toUpperCase(),
      )
      : null

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    try {
      if (target.kind === 'party') {
        if (!partyForm.name.trim()) {
          setError('Party name is required.')
          return
        }
        if (!partyForm.roles.length) {
          setError('Select at least one party role.')
          return
        }
        setBusy(true)
        await onSaveParty({
          name: partyForm.name,
          phone: joinPhone(partyForm.phoneCountryCode, partyForm.phoneNumber),
          creditDays: Number(partyForm.creditDays || 0),
          roles: partyForm.roles,
          contactPerson: String(partyForm.contactPerson ?? '').trim(),
          email: String(partyForm.email ?? '').trim(),
          address: String(partyForm.address ?? '').trim(),
          pan: String(partyForm.pan ?? '').trim(),
          gstin: String(partyForm.gstin ?? '').trim(),
          remarks: String(partyForm.remarks ?? '').trim(),
          active: true,
        })
      } else {
        if (!qualityForm.name.trim()) {
          setError('Quality name is required.')
          return
        }
        if (duplicateQuality) {
          setError(`Quality "${duplicateQuality.name}" already exists in Quality Master.`)
          return
        }
        setBusy(true)
        const hikeRaw = String(qualityForm.hike ?? '').trim()
        await onSaveQuality({
          name: qualityForm.name,
          inventoryMode: qualityForm.inventoryMode || 'bulk',
          hike: hikeRaw ? hikeRaw : null,
          description: String(qualityForm.description ?? '').trim(),
          active: true,
        })
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  const title =
    target.kind === 'party'
      ? `Quick add ${ROLE_LABELS[target.role].toLowerCase()}`
      : 'Quick add diamond quality'

  return (
    <div
      className="confirm-overlay quick-add-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <section
        className="confirm-dialog quick-add-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <header className="confirm-header">
          <div className="confirm-title">
            <span className="quick-add-icon">
              <Plus size={16} />
            </span>
            <h2>{title}</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close"
            onClick={() => !busy && onClose()}
          >
            <X size={17} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="quick-add-body">
          <p className="muted" style={{ marginTop: 0 }}>
            {target.kind === 'party'
              ? 'Saves directly into Parties Master and selects it immediately in your invoice.'
              : 'Saves directly into Quality Master and selects it immediately in your diamond line.'}
          </p>

          {target.kind === 'party' ? (
            <>
              <div className="form-grid" ref={firstInputWrapRef}>
                <Field
                  label="Party name"
                  value={partyForm.name}
                  onChange={(v) => setPartyForm((f) => ({ ...f, name: v }))}
                  required
                />
                <PhoneInputField
                  label="Phone"
                  countryCode={partyForm.phoneCountryCode}
                  number={partyForm.phoneNumber}
                  onChange={(phoneCountryCode, phoneNumber) =>
                    setPartyForm((f) => ({ ...f, phoneCountryCode, phoneNumber }))
                  }
                />
                <Field
                  label="Credit days"
                  type="number"
                  step="1"
                  value={partyForm.creditDays}
                  onChange={(v) => setPartyForm((f) => ({ ...f, creditDays: v }))}
                />
              </div>

              <div className="checks">
                {(['supplier', 'customer', 'broker', 'other'] as const).map((role) => (
                  <label key={role}>
                    <input
                      type="checkbox"
                      checked={partyForm.roles.includes(role)}
                      onChange={(e) =>
                        setPartyForm((f) => ({
                          ...f,
                          roles: e.target.checked
                            ? [...f.roles, role]
                            : f.roles.filter((r: string) => r !== role),
                        }))
                      }
                    />
                    {ROLE_LABELS[role]}
                  </label>
                ))}
              </div>

              <button
                type="button"
                className="stone-expand-btn"
                style={{ marginTop: 10 }}
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen(!moreOpen)}
              >
                {moreOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                More details (optional)
              </button>

              {moreOpen && (
                <div className="form-grid" style={{ marginTop: 10 }}>
                  <Field
                    label="Contact person"
                    value={partyForm.contactPerson}
                    onChange={(v) => setPartyForm((f) => ({ ...f, contactPerson: v }))}
                  />
                  <Field
                    label="Email"
                    type="email"
                    uppercase={false}
                    value={partyForm.email}
                    onChange={(v) => setPartyForm((f) => ({ ...f, email: v }))}
                  />
                  <Field
                    label="Address"
                    value={partyForm.address}
                    onChange={(v) => setPartyForm((f) => ({ ...f, address: v }))}
                  />
                  <Field
                    label="PAN"
                    value={partyForm.pan}
                    onChange={(v) => setPartyForm((f) => ({ ...f, pan: v }))}
                  />
                  <Field
                    label="GSTIN"
                    value={partyForm.gstin}
                    onChange={(v) => setPartyForm((f) => ({ ...f, gstin: v }))}
                  />
                  <Field
                    label="Remarks"
                    value={partyForm.remarks}
                    onChange={(v) => setPartyForm((f) => ({ ...f, remarks: v }))}
                  />
                </div>
              )}
            </>
          ) : (
            <>
              <div className="form-grid" ref={firstInputWrapRef}>
                <Field
                  label="Quality name"
                  value={qualityForm.name}
                  onChange={(v) => setQualityForm((f) => ({ ...f, name: v }))}
                  required
                />
                <Field
                  label="Inventory type"
                  value={qualityForm.inventoryMode}
                  onChange={(v) => setQualityForm((f) => ({ ...f, inventoryMode: v }))}
                  options={[
                    { value: 'bulk', label: 'Standard (Carats / Lots)' },
                    { value: 'individual', label: 'Individual Stone (e.g. IGI Certified)' },
                  ]}
                  required
                />
                <Field
                  label="Hike % (projected valuation)"
                  type="number"
                  step="any"
                  value={qualityForm.hike}
                  onChange={(v) => setQualityForm((f) => ({ ...f, hike: v }))}
                />
              </div>

              {duplicateQuality && (
                <div className="quick-add-dup">
                  <span>
                    Quality <strong>{duplicateQuality.name}</strong> already exists.
                  </span>
                  <button
                    type="button"
                    className="tiny-btn"
                    onClick={() => onUseExistingQuality(Number(duplicateQuality.id))}
                  >
                    Select existing
                  </button>
                </div>
              )}

              <button
                type="button"
                className="stone-expand-btn"
                style={{ marginTop: 10 }}
                aria-expanded={moreOpen}
                onClick={() => setMoreOpen(!moreOpen)}
              >
                {moreOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                More details (optional)
              </button>

              {moreOpen && (
                <div style={{ marginTop: 10 }}>
                  <Field
                    label="Description"
                    value={qualityForm.description}
                    onChange={(v) => setQualityForm((f) => ({ ...f, description: v }))}
                  />
                </div>
              )}
            </>
          )}

          {error && <p className="error">{error}</p>}

          <div className="button-row" style={{ marginTop: 16 }}>
            <button type="button" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="primary" disabled={busy}>
              {busy
                ? 'Saving…'
                : target.kind === 'party'
                  ? 'Save & select party'
                  : 'Save & select quality'}
            </button>
          </div>
        </form>
      </section>
    </div>
  )
}
