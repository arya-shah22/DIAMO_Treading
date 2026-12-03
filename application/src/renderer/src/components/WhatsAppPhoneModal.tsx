import { useEffect, useRef, useState } from 'react'
import { MessageCircle, X } from 'lucide-react'
import type { Row } from '../../../shared/contracts'
import { DEFAULT_COUNTRY_CODE, joinPhone } from '../../../shared/countries'
import { extractWhatsAppPhone } from '../../../shared/whatsapp'
import { PhoneInputField } from './FormFields'

/** Quick dialog to save a party's WhatsApp phone number after a transaction has posted. */
export function WhatsAppPhoneModal({
  partyName,
  docLabel,
  onSavePhoneAndSend,
  onSkip,
}: {
  partyName: string
  docLabel: string
  onSavePhoneAndSend: (joinedPhone: string) => Promise<void>
  onSkip: () => void
}) {
  const [countryCode, setCountryCode] = useState(DEFAULT_COUNTRY_CODE)
  const [phoneNumber, setPhoneNumber] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const wrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const input = wrapRef.current?.querySelector<HTMLInputElement>('input:not(.phone-code-search input)')
    input?.focus()
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault()
        e.stopPropagation()
        onSkip()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [busy, onSkip])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError('')
    const joined = joinPhone(countryCode, phoneNumber)
    if (!extractWhatsAppPhone(joined)) {
      setError('Enter a valid WhatsApp phone number (at least 7 digits with country code).')
      return
    }
    setBusy(true)
    try {
      await onSavePhoneAndSend(joined)
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
      setBusy(false)
    }
  }

  return (
    <div
      className="confirm-overlay quick-add-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onSkip()
      }}
    >
      <section
        className="confirm-dialog quick-add-dialog whatsapp-phone-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={`WhatsApp phone number needed for ${partyName}`}
      >
        <header className="confirm-header">
          <div className="confirm-title">
            <span className="whatsapp-icon-badge">
              <MessageCircle size={16} />
            </span>
            <h2>WhatsApp phone needed for {partyName}</h2>
          </div>
          <button
            type="button"
            className="icon-btn"
            aria-label="Close"
            onClick={() => !busy && onSkip()}
          >
            <X size={17} />
          </button>
        </header>

        <form onSubmit={handleSubmit} className="quick-add-body">
          <p className="muted" style={{ marginTop: 0 }}>
            <strong>{docLabel}</strong> has been saved safely. Add <strong>{partyName}</strong>’s
            WhatsApp number to save it into Parties Master and open their chat with the PDF ready.
          </p>

          <div ref={wrapRef}>
            <PhoneInputField
              label="WhatsApp phone number"
              countryCode={countryCode}
              number={phoneNumber}
              onChange={(nextCode, nextNumber) => {
                setCountryCode(nextCode)
                setPhoneNumber(nextNumber)
              }}
            />
          </div>

          {error && (
            <div className="error banner" role="alert" style={{ marginTop: 12 }}>
              {error}
            </div>
          )}

          <footer className="confirm-actions" style={{ marginTop: 18 }}>
            <button type="button" onClick={() => !busy && onSkip()} disabled={busy}>
              Skip WhatsApp
            </button>
            <button type="submit" className="primary whatsapp-submit-btn" disabled={busy}>
              <MessageCircle size={15} />
              {busy ? 'Saving & opening…' : 'Save phone & open WhatsApp'}
            </button>
          </footer>
        </form>
      </section>
    </div>
  )
}

export type PendingWhatsAppRequest = {
  kind: string
  doc: Row
  party: Row
}
