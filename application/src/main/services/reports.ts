import PDFDocument from 'pdfkit'
import ExcelJS from 'exceljs'
import { writeFileSync } from 'node:fs'
import type { InvoicePrintPayload } from '../../shared/contracts'
export type ReportRow = Record<string, string | number | boolean | null>
const escape = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
export function printHtml(title: string, company: string, rows: ReportRow[]) {
  const keys = Object.keys(rows[0] ?? {})
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'"><style>@page{size:landscape;margin:16mm}body{font:11px Arial,sans-serif;color:#243047}h1{font-size:22px}h2{font-size:15px}table{width:100%;border-collapse:collapse}th,td{padding:7px;border-bottom:1px solid #dfe5eb;text-align:left;overflow-wrap:anywhere}th{background:#edf1f6}thead{display:table-header-group}tr{break-inside:avoid}footer{margin-top:20px;color:#667085}</style></head><body><h1>DIAMO</h1><h2>${escape(company)}</h2><p>${escape(title)}</p><table><thead><tr>${keys.map((k) => `<th>${escape(k)}</th>`).join('')}</tr></thead><tbody>${rows.map((r) => `<tr>${keys.map((k) => `<td>${escape(r[k])}</td>`).join('')}</tr>`).join('')}</tbody></table><footer>Offline report · ${rows.length} rows</footer></body></html>`
}
export async function writeReport(
  format: 'csv' | 'xlsx' | 'pdf',
  path: string,
  title: string,
  company: string,
  rows: ReportRow[],
  fontPath: string,
  logoPath?: string,
) {
  const keys = Object.keys(rows[0] ?? {})
  if (format === 'csv') {
    const quote = (v: unknown) => {
      let s = String(v ?? '')
      if (/^[=+@-]/.test(s)) s = "'" + s
      return '"' + s.replaceAll('"', '""') + '"'
    }
    writeFileSync(
      path,
      '\uFEFF' +
        [
          keys.map(quote).join(','),
          ...rows.map((r) => keys.map((k) => quote(r[k])).join(',')),
        ].join('\r\n'),
    )
    return
  }
  if (format === 'xlsx') {
    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'DIAMO_TREADING'
    const sheet = workbook.addWorksheet('Report')
    sheet.columns = keys.map((k) => ({
      header: k,
      key: k,
      width: Math.max(15, Math.min(38, k.length + 5)),
    }))
    for (const r of rows) sheet.addRow(r)
    sheet.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } }
    sheet.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1D283A' } }
    sheet.views = [{ state: 'frozen', ySplit: 1 }]
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: Math.max(1, keys.length) },
    }
    sheet.headerFooter.oddHeader = company + ' — ' + title
    sheet.headerFooter.oddFooter = 'DIAMO | Page &P of &N'
    sheet.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 }
    await workbook.xlsx.writeFile(path)
    return
  }
  const doc = new PDFDocument({
    margin: 35,
    size: 'A4',
    layout: keys.length > 5 ? 'landscape' : 'portrait',
    bufferPages: true,
  })
  const chunks: Buffer[] = []
  doc.on('data', (c) => chunks.push(c))
  const done = new Promise<void>((resolve, reject) => {
    doc.on('end', resolve)
    doc.on('error', reject)
  })
  doc.font(fontPath)
  const width = doc.page.width - 70
  const cellWidth = width / Math.max(1, keys.length)
  const fontSize = keys.length > 8 ? 7 : 9
  let y = 0
  const heading = () => {
    if (logoPath) doc.image(logoPath, 35, 30, { width: 30, height: 30 })
    doc
      .fillColor('#1d283a')
      .fontSize(18)
      .text(company || 'DIAMO', logoPath ? 75 : 35, 33, { width: width - 40 })
    doc.fontSize(10).fillColor('#64748b').text(title, 35, 72, { width })
    y = Math.max(103, doc.y + 15)
    doc.fillColor('#edf1f6').rect(35, y, width, 28).fill()
    keys.forEach((k, i) =>
      doc
        .fillColor('#263449')
        .fontSize(fontSize)
        .text(k, 40 + i * cellWidth, y + 7, { width: cellWidth - 10, height: 21, ellipsis: true }),
    )
    y += 28
  }
  heading()
  for (const row of rows) {
    const values = keys.map((k) => String(row[k] ?? ''))
    const heights = values.map((v) =>
      doc.fontSize(fontSize).heightOfString(v, { width: cellWidth - 10 }),
    )
    const height = Math.min(160, Math.max(28, ...heights.map((h) => h + 14)))
    if (y + height > doc.page.height - 60) {
      doc.addPage()
      heading()
    }
    values.forEach((v, i) =>
      doc
        .fillColor('#334155')
        .fontSize(fontSize)
        .text(v, 40 + i * cellWidth, y + 7, {
          width: cellWidth - 10,
          height: height - 12,
          ellipsis: true,
        }),
    )
    doc
      .strokeColor('#e4e9f0')
      .lineWidth(0.4)
      .moveTo(35, y + height)
      .lineTo(35 + width, y + height)
      .stroke()
    y += height
  }
  const range = doc.bufferedPageRange()
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(i)
    doc
      .fontSize(8)
      .fillColor('#8490a1')
      .text(
        `DIAMO · ${rows.length} rows · Page ${i + 1} of ${range.count}`,
        35,
        doc.page.height - 40,
        { width, align: 'right', lineBreak: false },
      )
  }
  doc.end()
  await done
  writeFileSync(path, Buffer.concat(chunks))
}

export function buildInvoiceHtml(p: InvoicePrintPayload) {
  const logoImg = p.companyLogoDataUrl
    ? `<img class="logo" src="${escape(p.companyLogoDataUrl)}" alt="Logo" />`
    : ''
  const cancelledStamp = /cancel|revers/i.test(p.statusLabel)
    ? `<span class="stamp danger">${escape(p.statusLabel)}</span>`
    : `<span class="stamp">${escape(p.statusLabel)}</span>`
  const termsLines = p.termsText
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)

  const colWidths =
    p.columns.length === 7
      ? ['10%', '23%', '9%', '16%', '17%', '8%', '17%']
      : p.columns.length === 6
        ? ['18%', '14%', '14%', '18%', '16%', '20%']
        : p.columns.length === 3
          ? ['52%', '24%', '24%']
          : p.columns.map(() => `${(100 / p.columns.length).toFixed(2)}%`)

  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:" />
<title>${escape(p.billTitle)}</title>
<style>
  @page { size: A4 portrait; margin: 4mm; }
  * { box-sizing: border-box; }
  html, body { width: 100%; min-height: 289mm; margin: 0; font-family: Arial, Helvetica, sans-serif; font-size: 11px; color: #162033; line-height: 1.45; }
  .sheet { width: 100%; min-height: 289mm; display: flex; flex-direction: column; gap: 10px; }
  .sec { padding: 11px 14px; border: 1px solid #cbd5e1; border-radius: 6px; background: #fff; overflow: hidden; }
  .sec-1 { display: flex; justify-content: space-between; align-items: flex-start; gap: 14px; background: #f8fafc; }
  .brand { display: flex; align-items: center; gap: 10px; }
  .logo { width: 42px; height: 42px; object-fit: contain; border-radius: 6px; border: 1px solid #e2e8f0; background: #fff; }
  .co-name { margin: 0 0 2px; font-size: 16px; font-weight: 700; color: #0f172a; letter-spacing: 0.3px; }
  .muted { color: #475569; font-size: 10.5px; margin: 1px 0; }
  .bill-head { text-align: right; }
  .bill-title { margin: 0 0 4px; font-size: 15px; font-weight: 700; color: #7b5d16; letter-spacing: 0.6px; }
  .stamp { display: inline-block; padding: 2px 8px; border-radius: 4px; font-size: 9.5px; font-weight: 700; border: 1px solid #86efac; background: #dcfce7; color: #166534; }
  .stamp.danger { border-color: #fecaca; background: #fef2f2; color: #991b1b; }
  .sec-2 { display: grid; grid-template-columns: 1.1fr 0.9fr; gap: 14px; }
  .box-label { font-size: 9.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.6px; color: #64748b; margin-bottom: 4px; }
  .party-name { font-size: 12.5px; font-weight: 700; color: #0f172a; margin-bottom: 2px; }
  .meta-table { width: 100%; border-collapse: collapse; }
  .meta-table td { padding: 2px 0; font-size: 10.5px; }
  .meta-table td:first-child { color: #64748b; width: 42%; }
  .meta-table td:last-child { font-weight: 600; text-align: right; color: #0f172a; }
  .sec-3 { padding: 0; }
  .items-table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 10px; }
  .items-table thead { display: table-header-group; }
  .items-table tr { break-inside: avoid; page-break-inside: avoid; }
  .items-table th { background: #1d283a; color: #fff; font-size: 9.5px; font-weight: 700; padding: 7px 5px; text-align: left; line-height: 1.25; white-space: normal; word-break: break-word; }
  .items-table th.num, .items-table td.num { text-align: right; }
  .items-table td { padding: 7px 5px; border-bottom: 1px solid #e2e8f0; vertical-align: top; font-size: 10px; overflow-wrap: anywhere; }
  .items-table tr:last-child td { border-bottom: 0; }
  .cell-sub { font-size: 8.5px; line-height: 1.25; color: #64748b; margin-top: 2px; overflow-wrap: anywhere; }
  .sec-4 { background: #fcfcfd; break-inside: avoid; page-break-inside: avoid; }
  .summary-grid { display: grid; grid-template-columns: 1fr 300px; gap: 16px; align-items: end; }
  .words-box { background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 5px; padding: 8px 10px; }
  .summary-table { width: 100%; border-collapse: collapse; }
  .summary-table td { padding: 4px 0; font-size: 10.5px; border-bottom: 1px dashed #e2e8f0; }
  .summary-table tr:last-child td { border-bottom: 0; }
  .summary-table td:last-child { text-align: right; font-weight: 600; }
  .summary-table tr.emph td { font-size: 12px; font-weight: 700; color: #0f172a; border-top: 1px solid #cbd5e1; border-bottom: 1px solid #cbd5e1; padding: 6px 0; background: #fbf6ea; }
  .sec-5 { margin-top: auto; background: #f8fafc; display: flex; flex-direction: column; gap: 10px; break-inside: avoid; page-break-inside: avoid; }
  .terms-list { margin: 2px 0 0; padding-left: 16px; color: #334155; font-size: 10px; }
  .terms-list li { margin: 2px 0; }
</style>
</head>
<body>
  <div class="sheet">
    <section class="sec sec-1">
      <div class="brand">
        ${logoImg}
        <div>
          <h1 class="co-name">${escape(p.companyName)}</h1>
          ${p.companyAddress ? `<p class="muted">${escape(p.companyAddress)}</p>` : ''}
          ${p.companyContact ? `<p class="muted">${escape(p.companyContact)}</p>` : ''}
        </div>
      </div>
      <div class="bill-head">
        <div class="bill-title">${escape(p.billTitle)}</div>
        ${cancelledStamp}
      </div>
    </section>

    <section class="sec sec-2">
      <div>
        <div class="box-label">${escape(p.partyHeading)}</div>
        <div class="party-name">${escape(p.partyName)}</div>
        ${p.partyDetails.map((d) => `<div class="muted">${escape(d)}</div>`).join('')}
      </div>
      <div>
        <div class="box-label">Invoice / Voucher Details</div>
        <table class="meta-table">
          <tbody>
            ${p.metaRows
              .map((m) => `<tr><td>${escape(m.label)}</td><td>${escape(m.value)}</td></tr>`)
              .join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="sec sec-3">
      <table class="items-table">
        <colgroup>
          ${colWidths.map((w) => `<col style="width:${w}" />`).join('')}
        </colgroup>
        <thead>
          <tr>
            ${p.columns
              .map(
                (c) => `<th class="${c.align === 'right' ? 'num' : ''}">${escape(c.label)}</th>`,
              )
              .join('')}
          </tr>
        </thead>
        <tbody>
          ${
            p.lineRows.length
              ? p.lineRows
                  .map(
                    (cells) =>
                      `<tr>${cells
                        .map(
                          (cell, idx) =>
                            `<td class="${p.columns[idx]?.align === 'right' ? 'num' : ''}"><div>${escape(cell.main)}</div>${cell.sub ? `<div class="cell-sub">${escape(cell.sub)}</div>` : ''}</td>`,
                        )
                        .join('')}</tr>`,
                  )
                  .join('')
              : `<tr><td colspan="${p.columns.length}" class="muted">No line items recorded.</td></tr>`
          }
        </tbody>
      </table>
    </section>

    <section class="sec sec-4">
      <div class="summary-grid">
        <div>
          ${
            p.amountInWords
              ? `<div class="words-box"><div class="box-label">Amount in Words</div><div><strong>${escape(p.amountInWords)}</strong></div></div>`
              : ''
          }
        </div>
        <table class="summary-table">
          <tbody>
            ${p.summaryRows
              .map(
                (r) =>
                  `<tr class="${r.emphasis ? 'emph' : ''}"><td>${escape(r.label)}</td><td><div>${escape(r.main)}</div>${r.sub ? `<div class="cell-sub">${escape(r.sub)}</div>` : ''}</td></tr>`,
              )
              .join('')}
          </tbody>
        </table>
      </div>
    </section>

    <section class="sec sec-5">
      ${p.remarks ? `<div><div class="box-label">Remarks</div><div>${escape(p.remarks)}</div></div>` : ''}
      ${p.bankLine ? `<div><div class="box-label">Bank Details</div><div>${escape(p.bankLine)}</div></div>` : ''}
      ${
        termsLines.length
          ? `<div><div class="box-label">Terms &amp; Conditions</div><ol class="terms-list">${termsLines.map((line) => `<li>${escape(line.replace(/^\d+[\.)]\s*/, ''))}</li>`).join('')}</ol></div>`
          : ''
      }
    </section>
  </div>
</body>
</html>`
}
