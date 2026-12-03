import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Plus, Search, X } from 'lucide-react'
import type { Row } from '../../../shared/contracts'
import { COUNTRY_CODES, DEFAULT_COUNTRY_CODE } from '../../../shared/countries'

export const displayDate = (d: string) =>
  d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.split('-').reverse().join('/') : d

export const ct = (v: number) => (v / 100).toFixed(2)

export const units = (v: unknown) => {
  const n = Number(v)
  if (
    !Number.isFinite(n) ||
    Math.abs(n) > 1e11 ||
    Math.abs(n * 100 - Math.round(n * 100)) > 0.00001
  ) {
    throw Error('Enter an amount with at most two decimal places')
  }
  return Math.round(n * 100)
}

/** Close any open customizable `<select>` pickers (which sit in the browser Top Layer above modals). */
export function dismissSelectPickers(
  target?: HTMLSelectElement | null,
  excludeSelector?: string,
): void {
  const candidates = new Set<HTMLSelectElement>()
  if (target) candidates.add(target)
  for (const node of Array.from(document.querySelectorAll('select:open'))) {
    if (node instanceof HTMLSelectElement) candidates.add(node)
  }
  const hidden: Array<{ el: HTMLSelectElement; display: string }> = []
  for (const el of candidates) {
    if (excludeSelector && el.closest(excludeSelector)) continue
    el.blur()
    hidden.push({ el, display: el.style.display })
    el.style.display = 'none'
  }
  if (hidden.length) {
    // Force style/layout recalc while hidden so Chromium detaches the open ::picker(select) top-layer popover.
    void document.body.offsetHeight
    for (const { el, display } of hidden) el.style.display = display
  }
  if (document.body && typeof HTMLElement.prototype.showPopover === 'function') {
    const tmp = document.createElement('div')
    tmp.setAttribute('popover', 'auto')
    tmp.style.cssText =
      'position:fixed;inset:0;width:0;height:0;opacity:0;pointer-events:none;border:0;padding:0;background:transparent'
    document.body.appendChild(tmp)
    try {
      tmp.showPopover()
      tmp.hidePopover()
    } catch {
      // Ignore if environment lacks popover support
    } finally {
      tmp.remove()
    }
  }
}

export function Field({
  label,
  value,
  onChange,
  type = 'text',
  options,
  required = false,
  step = '0.01',
  placeholder,
  uppercase = true,
  onQuickAdd,
  quickAddLabel,
}: {
  label: string
  value: any
  onChange: (v: any) => void
  type?: string
  options?: { value: any; label: string }[]
  required?: boolean
  step?: string
  placeholder?: string
  uppercase?: boolean
  onQuickAdd?: () => void
  quickAddLabel?: string
}) {
  const selectId = useId()
  const shouldUppercase = uppercase && (type === 'text' || type === 'textarea') && !options
  const handleTextChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const el = e.target
    const next = shouldUppercase ? el.value.toUpperCase() : el.value
    if (shouldUppercase && el.value !== next) {
      const start = el.selectionStart
      const end = el.selectionEnd
      el.value = next
      if (start !== null && end !== null) {
        requestAnimationFrame(() => el.setSelectionRange(start, end))
      }
    }
    onChange(next)
  }

  if (options && onQuickAdd) {
    return (
      <div className="field">
        <div className="field-label-row">
          <label htmlFor={selectId}>
            {label}
            {required ? ' *' : ''}
          </label>
          <button
            type="button"
            className="field-quick-add"
            title={`${quickAddLabel ?? 'New'} (Ctrl+A / Cmd+A)`}
            onClick={onQuickAdd}
          >
            <Plus size={11} />
            New
          </button>
        </div>
        <select
          id={selectId}
          aria-label={label}
          name={label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (
              (e.metaKey || e.ctrlKey) &&
              !e.shiftKey &&
              !e.altKey &&
              e.key.toLowerCase() === 'a'
            ) {
              e.preventDefault()
              e.stopPropagation()
              dismissSelectPickers(e.currentTarget)
              onQuickAdd()
            }
          }}
          required={required}
        >
          <option value="">Select…</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </div>
    )
  }

  return (
    <label className="field">
      <span>
        {label}
        {required ? ' *' : ''}
      </span>
      {options ? (
        <select
          aria-label={label}
          name={label.toLowerCase().replace(/[^a-z0-9]+/g, '_')}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          required={required}
        >
          <option value="">Select…</option>
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      ) : type === 'textarea' ? (
        <textarea aria-label={label} value={value ?? ''} onChange={handleTextChange} />
      ) : (
        <input
          aria-label={label}
          value={value ?? ''}
          type={type}
          step={type === 'number' ? step : undefined}
          placeholder={placeholder}
          onChange={handleTextChange}
          required={required}
        />
      )}
    </label>
  )
}

export function ListEditor({
  title,
  items,
  setItems,
  empty,
  children,
}: {
  title: string
  items: Row[]
  setItems: (v: Row[]) => void
  empty: Row
  children: (r: Row, update: (key: string, value: any) => void, i: number) => ReactNode
}) {
  return (
    <section className="form-section">
      <div className="section-heading">
        <h3>{title}</h3>
        <button type="button" onClick={() => setItems([...items, { ...empty }])}>
          <Plus size={14} />
          Add row
        </button>
      </div>
      {items.map((r, i) => (
        <div className="entry-row" key={i}>
          {children(
            r,
            (key, value) => setItems(items.map((v, j) => (j === i ? { ...v, [key]: value } : v))),
            i,
          )}
          <button
            type="button"
            className="remove"
            aria-label={`Remove ${title} row ${i + 1}`}
            onClick={() => setItems(items.filter((_, j) => i !== j))}
          >
            <X size={16} />
          </button>
        </div>
      ))}
      {!items.length && <p className="muted">No {title.toLowerCase()} added.</p>}
    </section>
  )
}

export function PhoneInputField({
  label = 'Phone',
  countryCode,
  number,
  onChange,
}: {
  label?: string
  countryCode: string
  number: string
  onChange: (nextCountryCode: string, nextNumber: string) => void
}) {
  const inputId = useId()
  const resolvedCode = countryCode || DEFAULT_COUNTRY_CODE
  const activeCountry =
    COUNTRY_CODES.find((c) => c.code === resolvedCode) ?? COUNTRY_CODES[0]
  const [open, setOpen] = useState(false)
  const [search, setSearch] = useState('')
  const [pos, setPos] = useState<{ top: number; left: number }>({ top: 0, left: 0 })
  const btnRef = useRef<HTMLButtonElement>(null)
  const popoverRef = useRef<HTMLDivElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  const q = search.trim().toLowerCase()
  const filteredCountries = q
    ? COUNTRY_CODES.filter((c) => {
      const cleanQ = q.replace(/^\+/, '')
      return (
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.code.slice(1).includes(cleanQ)
      )
    })
    : COUNTRY_CODES

  useEffect(() => {
    if (!open) return
    requestAnimationFrame(() => searchRef.current?.focus())

    const onDown = (e: MouseEvent) => {
      const target = e.target as Node
      if (btnRef.current?.contains(target) || popoverRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        e.stopPropagation()
        setOpen(false)
        btnRef.current?.focus()
      }
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey, true)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [open])

  const openMenu = () => {
    if (open) {
      setOpen(false)
      return
    }
    const rect = btnRef.current?.getBoundingClientRect()
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom
      const top = spaceBelow >= 280 ? rect.bottom + 4 : Math.max(12, rect.top - 290)
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - 308))
      setPos({ top, left })
    }
    setSearch('')
    setOpen(true)
  }

  return (
    <div className="field">
      <label htmlFor={inputId}>{label}</label>
      <div className="phone-input-group">
        <button
          ref={btnRef}
          type="button"
          className="phone-code-select phone-code-btn"
          aria-label="Country code"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={openMenu}
        >
          <span className="phone-code-text">
            {activeCountry.code} · {activeCountry.name}
          </span>
          <ChevronDown size={14} />
        </button>

        {open &&
          createPortal(
            <div
              ref={popoverRef}
              className="phone-code-popover"
              style={{ top: pos.top, left: pos.left }}
            >
              <div className="phone-code-search">
                <Search size={14} />
                <input
                  ref={searchRef}
                  type="search"
                  aria-label="Search country code"
                  placeholder="Search country or +code…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && filteredCountries.length > 0) {
                      e.preventDefault()
                      onChange(filteredCountries[0].code, number)
                      setOpen(false)
                    }
                  }}
                />
              </div>
              <div className="phone-code-list" role="listbox" aria-label="Country calling codes">
                {filteredCountries.length ? (
                  filteredCountries.map((c) => {
                    const selected = c.code === resolvedCode
                    return (
                      <button
                        key={c.code}
                        type="button"
                        role="option"
                        aria-selected={selected}
                        className={`phone-code-option ${selected ? 'active' : ''}`}
                        onClick={() => {
                          onChange(c.code, number)
                          setOpen(false)
                        }}
                      >
                        <span>
                          {c.code} · {c.name}
                        </span>
                        {selected && <Check size={14} />}
                      </button>
                    )
                  })
                ) : (
                  <div className="phone-code-empty">No matching country found</div>
                )}
              </div>
            </div>,
            document.body,
          )}

        <input
          id={inputId}
          aria-label={label}
          type="tel"
          placeholder="Phone number"
          value={number ?? ''}
          onChange={(e) => onChange(resolvedCode, e.target.value.toUpperCase())}
        />
      </div>
    </div>
  )
}
