import { describe, expect, it } from 'vitest'
import type { InvoicePrintPayload } from '../src/shared/contracts'
import {
  buildWhatsAppInvoiceMessage,
  buildWhatsAppUrls,
  extractWhatsAppPhone,
} from '../src/shared/whatsapp'

const samplePayload: InvoicePrintPayload = {
  billTitle: 'PURCHASE INVOICE',
  statusLabel: 'POSTED · PENDING',
  companyName: 'PARTH DIAMOND TRADING',
  companyAddress: '',
  companyContact: '',
  companyLogoDataUrl: '',
  partyHeading: 'Supplier Details',
  partyName: 'TEST SUPPLIER',
  partyDetails: ['Phone: +91 9876543210'],
  metaRows: [
    { label: 'Invoice No.', value: 'PUR/2026-27/0001' },
    { label: 'Invoice Date', value: '01/11/2026' },
    { label: 'Due Date', value: '16/11/2026' },
  ],
  columns: [
    { label: 'Sr.', align: 'left' },
    { label: 'Product Category', align: 'left' },
    { label: 'Carats', align: 'right' },
    { label: 'Price / ct', align: 'right' },
    { label: 'Total Price', align: 'right' },
    { label: 'Less %', align: 'right' },
    { label: 'Total Price After Less', align: 'right' },
  ],
  lineRows: [
    [
      { main: 'IGI-0001' },
      { main: 'IGI', sub: 'OVAL · D · EX · LAB #121908270' },
      { main: '8.20 ct' },
      { main: '$105.00', sub: '₹9,975.00 @ ₹95 / $' },
      { main: '$861.00', sub: '₹81,795.00 @ ₹95 / $' },
      { main: '0%' },
      { main: '$861.00', sub: '₹81,795.00 @ ₹95 / $' },
    ],
  ],
  summaryRows: [
    { label: 'Subtotal After Less', main: '₹81,795.00' },
    { label: 'Final Supplier Payable Total', main: '$861.00', sub: '₹81,795.00 @ ₹95 / $', emphasis: true },
    { label: 'Remaining Balance Due', main: '₹81,795.00', emphasis: true },
  ],
  amountInWords: 'INR EIGHTY ONE THOUSAND SEVEN HUNDRED NINETY FIVE RUPEES ONLY',
  remarks: '',
  bankLine: '',
  termsText: '',
}

describe('WhatsApp phone normalization & invoice message builder', () => {
  it('normalizes dialed country codes, legacy 10-digit numbers, and rejects invalid phones', () => {
    expect(extractWhatsAppPhone('+91 7405201227')).toBe('917405201227')
    expect(extractWhatsAppPhone('+971 509876543')).toBe('971509876543')
    expect(extractWhatsAppPhone('9876543210')).toBe('919876543210')
    expect(extractWhatsAppPhone('+1 (415) 555-0100')).toBe('14155550100')
    expect(extractWhatsAppPhone('')).toBe('')
    expect(extractWhatsAppPhone('123')).toBe('')
    expect(extractWhatsAppPhone(null)).toBe('')
  })

  it('builds encoded whatsapp:// desktop and wa.me web URLs', () => {
    const urls = buildWhatsAppUrls('+91 9876543210', 'Invoice #1 ₹1,000')
    expect(urls.desktopUrl).toBe('whatsapp://send?phone=919876543210&text=Invoice%20%231%20%E2%82%B91%2C000')
    expect(urls.webUrl).toBe('https://wa.me/919876543210?text=Invoice%20%231%20%E2%82%B91%2C000')
  })

  it('formats structured purchase invoice text and caps very large invoices safely', () => {
    const msg = buildWhatsAppInvoiceMessage('purchase', {}, samplePayload)
    expect(msg).toContain('*PARTH DIAMOND TRADING*')
    expect(msg).toContain('*PURCHASE INVOICE*')
    expect(msg).toContain('PUR/2026-27/0001')
    expect(msg).toContain('#IGI-0001 IGI [OVAL · D · EX · LAB #121908270]: 8.20 ct @ $105.00')
    expect(msg).toContain('*Remaining Balance Due: ₹81,795.00*')
    expect(msg).toContain('attached PDF')

    const manyLinesPayload: InvoicePrintPayload = {
      ...samplePayload,
      lineRows: Array.from({ length: 14 }, () => samplePayload.lineRows[0]),
    }
    const capped = buildWhatsAppInvoiceMessage('purchase', {}, manyLinesPayload)
    expect(capped).toContain('+4 more items (see attached PDF)')
    expect(capped.length).toBeLessThanOrEqual(1800)
  })
})
