import { useEffect, useId, useState, type FormEvent } from 'react'
import { AlertTriangle, Clock, Eye, EyeOff, Infinity as InfinityIcon, Lock, ShieldAlert, ShieldCheck, X } from 'lucide-react'
import type { SoftwareValidityInfo } from '../../../shared/contracts'
import { addDays } from '../../../shared/math'

export function formatValidityDate(iso: string | null | undefined): string {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return '—'
  const [y, m, d] = iso.split('-').map(Number)
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(y, m - 1, d)))
}

function parseDaysInput(raw: string): number | null {
  const trimmed = raw.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const n = Number(trimmed)
  if (!Number.isSafeInteger(n) || n < 1 || n > 3650) return null
  return n
}

function ValidityModeFields({
  mode,
  setMode,
  daysInput,
  setDaysInput,
  baseDate,
  additive,
  busy,
}: {
  mode: 'trial' | 'permanent'
  setMode: (m: 'trial' | 'permanent') => void
  daysInput: string
  setDaysInput: (v: string) => void
  baseDate: string
  additive: boolean
  busy: boolean
}) {
  const daysId = useId()
  const parsedDays = parseDaysInput(daysInput)
  const previewEndDate = parsedDays ? addDays(baseDate, parsedDays) : null

  return (
    <div className="validity-mode-block">
      <div className="mode-toggle" role="radiogroup" aria-label="Subscription duration mode">
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'trial'}
          className={mode === 'trial' ? 'active' : ''}
          disabled={busy}
          onClick={() => setMode('trial')}
        >
          <Clock size={15} />
          Manual days
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'permanent'}
          className={mode === 'permanent' ? 'active' : ''}
          disabled={busy}
          onClick={() => setMode('permanent')}
        >
          <InfinityIcon size={15} />
          Permanent forever
        </button>
      </div>

      {mode === 'trial' ? (
        <div className="validity-days-wrap">
          <label className="field" htmlFor={daysId}>
            <span>{additive ? 'Additional validity days *' : 'Validity days *'}</span>
            <input
              id={daysId}
              aria-label="Validity days"
              type="number"
              min={1}
              max={3650}
              step={1}
              inputMode="numeric"
              placeholder="e.g. 30"
              value={daysInput}
              disabled={busy}
              onChange={(e) => setDaysInput(e.target.value)}
              required
            />
          </label>
          {previewEndDate && (
            <div className="validity-preview">
              {additive ? (
                <>
                  Extends current expiry by <strong>{parsedDays}</strong>{' '}
                  {parsedDays === 1 ? 'day' : 'days'} &rarr; New valid until:{' '}
                  <strong>{formatValidityDate(previewEndDate)}</strong>
                </>
              ) : (
                <>
                  Valid from <strong>{formatValidityDate(baseDate)}</strong> through{' '}
                  <strong>{formatValidityDate(previewEndDate)}</strong>
                </>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="info validity-permanent-note">
          <strong>Permanent license selected.</strong> Once saved, the software will work forever
          with no expiry date and no reminder banners.
        </div>
      )}
    </div>
  )
}

export function ValiditySetupScreen({
  validity,
  logo,
  onActivated,
}: {
  validity: SoftwareValidityInfo
  logo: string
  onActivated: () => Promise<void>
}) {
  const pwdId = useId()
  const [mode, setMode] = useState<'trial' | 'permanent'>('trial')
  const [daysInput, setDaysInput] = useState('30')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setError('')
    let daysNum: number | undefined
    if (mode === 'trial') {
      const parsed = parseDaysInput(daysInput)
      if (!parsed) {
        setError('Enter a whole number of days between 1 and 3650.')
        return
      }
      daysNum = parsed
    }
    if (!password) {
      setError('Enter the developer password.')
      return
    }
    setBusy(true)
    try {
      const res = await window.diamo.command('validity.activate', {
        password,
        mode,
        days: daysNum,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      setPassword('')
      await onActivated()
    } finally {
      setBusy(false)
    }
  }

  return (
    <main className="login">
      <div className="login-brand">
        <img src={logo} alt="DIAMO logo" />
        <strong>DIAMO</strong>
      </div>
      <form className="login-card validity-setup-card" onSubmit={handleSubmit}>
        <h1>Software validity setup</h1>
        <p>Activate software validity for this computer before signing in.</p>
        <ValidityModeFields
          mode={mode}
          setMode={(m) => {
            setMode(m)
            setError('')
          }}
          daysInput={daysInput}
          setDaysInput={(v) => {
            setDaysInput(v)
            setError('')
          }}
          baseDate={validity.currentDate}
          additive={false}
          busy={busy}
        />
        <div className="password-field">
          <label className="field" htmlFor={pwdId}>
            <span>Developer password *</span>
            <input
              id={pwdId}
              aria-label="Developer password"
              type={showPassword ? 'text' : 'password'}
              value={password}
              disabled={busy}
              onChange={(e) => {
                setPassword(e.target.value)
                setError('')
              }}
              required
            />
          </label>
          <button
            type="button"
            aria-label="Toggle developer password visibility"
            onClick={() => setShowPassword((v) => !v)}
          >
            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
        <button type="submit" className="primary" disabled={busy}>
          {busy ? 'Activating…' : 'Activate software'}
        </button>
      </form>
      <footer>
        DIAMO v1.0.0 <b>·</b> Offline Mode <b>·</b> Local Data Storage
      </footer>
    </main>
  )
}

export function ValidityLockedScreen({
  validity,
  logo,
}: {
  validity: SoftwareValidityInfo
  logo: string
}) {
  const isClock = validity.status === 'clock_tampered'
  const isTamper = validity.status === 'device_mismatch' || validity.status === 'corrupted'
  const title = isClock
    ? 'System date verification required'
    : isTamper
      ? 'License verification required'
      : 'Software validity expired'

  return (
    <main className="login">
      <div className="login-brand">
        <img src={logo} alt="DIAMO logo" />
        <strong>DIAMO</strong>
      </div>
      <section className="login-card validity-lock-card" role="alert" aria-live="polite">
        <div className="validity-lock-icon" aria-hidden="true">
          {isClock ? <Clock size={28} /> : isTamper ? <ShieldAlert size={28} /> : <Lock size={28} />}
        </div>
        <h1>{title}</h1>
        <p className="error lock-notice">{validity.lockReason}</p>
        {validity.endDate && !isClock && (
          <div className="validity-lock-meta">
            <span>Last valid date</span>
            <strong>{formatValidityDate(validity.endDate)}</strong>
          </div>
        )}
        <p className="muted lock-subtext">
          All login, trading, reporting, and backup features are currently disabled until extended
          by your developer.
        </p>
      </section>
      <footer>
        DIAMO v1.0.0 <b>·</b> Offline Mode <b>·</b> Local Data Storage
      </footer>
    </main>
  )
}

export function DeveloperPasswordModal({
  open,
  target,
  validity,
  onClose,
  onSettingsUnlocked,
  onExtended,
}: {
  open: boolean
  target: 'lock' | 'settings'
  validity: SoftwareValidityInfo
  onClose: () => void
  onSettingsUnlocked: (token: string) => void
  onExtended: () => Promise<void>
}) {
  const pwdId = useId()
  const [phase, setPhase] = useState<'password' | 'extend'>('password')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [unlockToken, setUnlockToken] = useState('')
  const [mode, setMode] = useState<'trial' | 'permanent'>('trial')
  const [daysInput, setDaysInput] = useState('30')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (open) {
      setPhase('password')
      setPassword('')
      setShowPassword(false)
      setUnlockToken('')
      setMode('trial')
      setDaysInput('30')
      setError('')
    }
  }, [open, target])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, busy, onClose])

  if (!open) return null

  async function handleVerify(e: FormEvent) {
    e.preventDefault()
    setError('')
    if (!password) {
      setError('Enter the developer password.')
      return
    }
    setBusy(true)
    try {
      const res = await window.diamo.command('validity.verifyDeveloper', { password })
      if (!res.ok) {
        setError(res.error)
        return
      }
      const token = String(res.data?.unlockToken ?? '')
      setPassword('')
      if (target === 'settings') {
        onSettingsUnlocked(token)
        onClose()
      } else {
        setUnlockToken(token)
        setPhase('extend')
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleExtend(e: FormEvent) {
    e.preventDefault()
    setError('')
    let daysNum: number | undefined
    if (mode === 'trial') {
      const parsed = parseDaysInput(daysInput)
      if (!parsed) {
        setError('Enter a whole number of days between 1 and 3650.')
        return
      }
      daysNum = parsed
    }
    setBusy(true)
    try {
      const res = await window.diamo.command('validity.extend', {
        unlockToken,
        mode,
        days: daysNum,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      await onExtended()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="confirm-overlay validity-overlay"
      role="presentation"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose()
      }}
    >
      <section
        className="confirm-dialog validity-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="dev-validity-title"
      >
        <header className="confirm-header">
          <div className="confirm-title">
            <ShieldCheck size={20} className="warn-icon" />
            <h2 id="dev-validity-title">
              {phase === 'password' ? 'Developer verification' : 'Extend software validity'}
            </h2>
          </div>
          <button
            type="button"
            className="icon-button"
            aria-label="Close developer dialog"
            disabled={busy}
            onClick={onClose}
          >
            <X size={18} />
          </button>
        </header>

        {phase === 'password' ? (
          <form onSubmit={handleVerify}>
            <div className="confirm-body">
              <p className="confirm-message">
                Enter the developer password to unlock software validity controls.
              </p>
              <div className="password-field">
                <label className="field" htmlFor={pwdId}>
                  <span>Developer password *</span>
                  <input
                    id={pwdId}
                    aria-label="Developer password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    disabled={busy}
                    onChange={(e) => {
                      setPassword(e.target.value)
                      setError('')
                    }}
                    autoFocus
                    required
                  />
                </label>
                <button
                  type="button"
                  aria-label="Toggle developer password visibility"
                  onClick={() => setShowPassword((v) => !v)}
                >
                  {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </div>
            <footer className="drawer-footer">
              <button type="button" disabled={busy} onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="primary" disabled={busy}>
                {busy ? 'Verifying…' : 'Verify password'}
              </button>
            </footer>
          </form>
        ) : (
          <form onSubmit={handleExtend}>
            <div className="confirm-body">
              <ValidityModeFields
                mode={mode}
                setMode={(m) => {
                  setMode(m)
                  setError('')
                }}
                daysInput={daysInput}
                setDaysInput={(v) => {
                  setDaysInput(v)
                  setError('')
                }}
                baseDate={validity.currentDate}
                additive={false}
                busy={busy}
              />
              {error && (
                <p className="error" role="alert">
                  {error}
                </p>
              )}
            </div>
            <footer className="drawer-footer">
              <button type="button" disabled={busy} onClick={onClose}>
                Cancel
              </button>
              <button type="submit" className="primary" disabled={busy}>
                {busy
                  ? 'Saving…'
                  : mode === 'permanent'
                    ? 'Enable permanent license'
                    : 'Extend validity'}
              </button>
            </footer>
          </form>
        )}
      </section>
    </div>
  )
}

export function ValidityWarningBanner({ validity }: { validity?: SoftwareValidityInfo | null }) {
  if (!validity || validity.status !== 'expiring_soon' || !validity.warningMessage) return null
  return (
    <div className="banner warning" role="alert">
      <AlertTriangle size={17} style={{ flexShrink: 0 }} />
      <span>{validity.warningMessage}</span>
    </div>
  )
}

export function SoftwareValidityPanel({
  validity,
  unlockToken,
  onLockControls,
  onExtended,
}: {
  validity?: SoftwareValidityInfo | null
  unlockToken: string | null
  onLockControls: () => void
  onExtended: () => Promise<void>
}) {
  const [mode, setMode] = useState<'trial' | 'permanent'>('trial')
  const [daysInput, setDaysInput] = useState('30')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [savedNotice, setSavedNotice] = useState('')

  useEffect(() => {
    if (unlockToken) {
      setMode('trial')
      setDaysInput('30')
      setError('')
      setSavedNotice('')
    }
  }, [unlockToken])

  if (!validity) return null

  const badgeClass = validity.permanent
    ? 'permanent'
    : validity.status === 'expiring_soon'
      ? 'warning'
      : 'active'
  const badgeText = validity.permanent
    ? 'Valid forever'
    : validity.status === 'expiring_soon'
      ? 'Expiring soon'
      : 'Active'

  const baseExtendDate =
    validity.endDate && validity.endDate >= validity.currentDate
      ? validity.endDate
      : validity.currentDate

  async function handleInlineExtend(e: FormEvent) {
    e.preventDefault()
    if (!unlockToken) return
    setError('')
    let daysNum: number | undefined
    if (mode === 'trial') {
      const parsed = parseDaysInput(daysInput)
      if (!parsed) {
        setError('Enter a whole number of days between 1 and 3650.')
        return
      }
      daysNum = parsed
    }
    setBusy(true)
    try {
      const res = await window.diamo.command('validity.extend', {
        unlockToken,
        mode,
        days: daysNum,
      })
      if (!res.ok) {
        setError(res.error)
        return
      }
      setSavedNotice(
        mode === 'permanent'
          ? 'Software validity updated to Permanent (Valid forever).'
          : 'Software validity extended successfully.',
      )
      onLockControls()
      await onExtended()
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="panel settings-card">
      <div className="validity-header-row">
        <div>
          <h2>Software validity</h2>
          <p className="muted">
            Current license status and validity schedule for this workstation.
          </p>
        </div>
        <span className={`validity-badge ${badgeClass}`}>
          {validity.permanent ? <InfinityIcon size={14} /> : <ShieldCheck size={14} />}
          {badgeText}
        </span>
      </div>

      {savedNotice && (
        <div className="success banner" role="status">
          <ShieldCheck size={16} />
          <span>{savedNotice}</span>
        </div>
      )}

      <dl>
        <dt>License type</dt>
        <dd>{validity.permanent ? 'Permanent license (Valid forever)' : 'Limited validity period'}</dd>
        <dt>Activated on</dt>
        <dd>{formatValidityDate(validity.startDate)}</dd>
        <dt>Valid until</dt>
        <dd>{validity.permanent ? 'Valid forever — no expiry' : formatValidityDate(validity.endDate)}</dd>
        {!validity.permanent && (
          <>
            <dt>Remaining</dt>
            <dd>
              {validity.daysRemaining === 0
                ? 'Expires after today'
                : validity.daysRemaining !== null
                  ? `${validity.daysRemaining} day${validity.daysRemaining === 1 ? '' : 's'}`
                  : '—'}
            </dd>
          </>
        )}
      </dl>

      {(!unlockToken || validity.permanent) && (
        <p className="muted validity-readonly-note">
          {validity.permanent
            ? 'This installation has a permanent license and works without expiration.'
            : 'Software validity settings are read-only and managed by your developer.'}
        </p>
      )}

      {unlockToken && !validity.permanent && (
        <form className="validity-inline-box" onSubmit={handleInlineExtend}>
          <h3>Extend or upgrade software validity</h3>
          <ValidityModeFields
            mode={mode}
            setMode={(m) => {
              setMode(m)
              setError('')
            }}
            daysInput={daysInput}
            setDaysInput={(v) => {
              setDaysInput(v)
              setError('')
            }}
            baseDate={baseExtendDate}
            additive={Boolean(validity.endDate && validity.endDate >= validity.currentDate)}
            busy={busy}
          />
          {error && (
            <p className="error" role="alert">
              {error}
            </p>
          )}
          <div className="button-row" style={{ marginTop: 14 }}>
            <button type="button" disabled={busy} onClick={onLockControls}>
              Cancel
            </button>
            <button type="submit" className="primary" disabled={busy}>
              {busy
                ? 'Saving…'
                : mode === 'permanent'
                  ? 'Save permanent validity'
                  : 'Save extended days'}
            </button>
          </div>
        </form>
      )}
    </section>
  )
}
