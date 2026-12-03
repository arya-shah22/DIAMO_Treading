import type { InvoicePrintPayload, Row } from './contracts'
import { splitPhone } from './countries'

const MAX_WHATSAPP_LINES = 10
const MAX_WHATSAPP_MESSAGE_CHARS = 1800

/** Normalize a stored phone value (including legacy local numbers) into E.164 digits without '+'. */
export function extractWhatsAppPhone(storedPhone: unknown): string {
  const raw = String(storedPhone ?? '').trim()
  if (!raw) return ''
  const { countryCode, number } = splitPhone(raw)
  const localDigits = number.replace(/\D/g, '')
  if (!localDigits) return ''
  const codeDigits = countryCode.replace(/\D/g, '')
  const combined = `${codeDigits}${localDigits}`
  return combined.length >= 7 && combined.length <= 15 ? combined : ''
}

/** Build WhatsApp Desktop deep link and WhatsApp Web fallback URL for an invoice/voucher message. */
export function buildWhatsAppUrls(
  phoneDigits: string,
  message: string,
): { desktopUrl: string; webUrl: string } {
  const digits = phoneDigits.replace(/\D/g, '')
  const encoded = encodeURIComponent(message)
  return {
    desktopUrl: `whatsapp://send?phone=${digits}&text=${encoded}`,
    webUrl: `https://wa.me/${digits}?text=${encoded}`,
  }
}

function formatAmountCell(cell?: { main: string; sub?: string }): string {
  if (!cell) return '—'
  return cell.sub ? `${cell.main} (${cell.sub})` : cell.main
}

function formatLineSummary(kind: string, row: Array<{ main: string; sub?: string }>): string {
  if (kind === 'purchase' || kind === 'sale') {
    const [sr, category, carats, rate, _gross, less, total] = row
    const title = [sr?.main && sr.main !== '—' ? `#${sr.main}` : '', category?.main]
      .filter(Boolean)
      .join(' ')
    const lessNote = less?.main && less.main !== '0%' ? `, Less ${less.main}` : ''
    const specsNote = category?.sub ? ` [${category.sub}]` : ''
    return `• ${title}${specsNote}: ${carats?.main ?? ''} @ ${rate?.main ?? ''}${lessNote} = *${formatAmountCell(total)}*`
  }
  if (kind === 'payment') {
    const [invoice, slip, _date, paid, discount, settled] = row
    const invLabel = [invoice?.main, slip?.main && slip.main !== '—' ? `(${slip.main})` : '']
      .filter(Boolean)
      .join(' ')
    const discNote = discount?.main && discount.main !== '₹0.00' ? ` + Disc ${discount.main}` : ''
    return `• ${invLabel}: Paid ${paid?.main ?? ''}${discNote} (Total ${settled?.main ?? ''})`
  }
  const [label, detail, amount] = row
  return `• ${label?.main ?? ''}${detail?.main ? ` (${detail.main})` : ''}: *${formatAmountCell(amount)}*`
}

/** Format structured WhatsApp invoice/voucher message text directly from the printable payload. */
export function buildWhatsAppInvoiceMessage(
  kind: string,
  _doc: Row,
  payload: InvoicePrintPayload,
): string {
  const lines: string[] = [
    `*${payload.companyName}* · *${payload.billTitle}* (${payload.statusLabel})`,
    `${payload.partyHeading}: *${payload.partyName}*`,
  ]

  for (const m of payload.metaRows) {
    lines.push(`${m.label}: ${m.value}`)
  }

  if (payload.lineRows.length > 0) {
    lines.push('', '*Details:*')
    const visible = payload.lineRows.slice(0, MAX_WHATSAPP_LINES)
    for (const row of visible) {
      lines.push(formatLineSummary(kind, row))
    }
    const omitted = payload.lineRows.length - visible.length
    if (omitted > 0) {
      lines.push(`_+${omitted} more item${omitted === 1 ? '' : 's'} (see attached PDF)_`)
    }
  }

  if (payload.summaryRows.length > 0) {
    lines.push('', '*Summary:*')
    for (const s of payload.summaryRows) {
      const value = formatAmountCell(s)
      lines.push(s.emphasis ? `*${s.label}: ${value}*` : `${s.label}: ${value}`)
    }
  }

  const footer = ['', 'Invoice PDF has been generated — please see the attached PDF for full details.']
  let body = [...lines, ...footer].join('\n')

  if (body.length > MAX_WHATSAPP_MESSAGE_CHARS) {
    const compact: string[] = [
      `*${payload.companyName}* · *${payload.billTitle}* (${payload.statusLabel})`,
      `${payload.partyHeading}: *${payload.partyName}*`,
      ...payload.metaRows.map((m) => `${m.label}: ${m.value}`),
      '',
      ...payload.summaryRows
        .filter((s) => s.emphasis)
        .map((s) => `*${s.label}: ${formatAmountCell(s)}*`),
      ...footer,
    ]
    body = compact.join('\n').slice(0, MAX_WHATSAPP_MESSAGE_CHARS)
  }

  return body
}
