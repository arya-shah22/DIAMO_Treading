import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, rmSync, mkdirSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

test('offline desktop UI side drawers, full transaction workflows, confirmations and all 18 destinations', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'diamo-desktop-'))
  const env: Record<string, string | undefined> = { ...process.env, DIAMO_TEST_DATA: dir }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({
    args: ['.', '--use-mock-keychain'],
    env: env as Record<string, string>,
  })
  const page = await app.firstWindow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  const network: string[] = []
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url())
  })
  mkdirSync('test-results/screenshots', { recursive: true })

  try {
    // 1. Login goes straight into workspace (no forced password change prompt)
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    await page.screenshot({ path: 'test-results/screenshots/01-login.png' })

    await page.getByLabel('Username').fill('admin@gmail.com')
    await page.getByLabel('Password', { exact: true }).fill('wrong')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('alert')).toContainText('Incorrect')

    await page.getByLabel('Password', { exact: true }).fill('Admin@123')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()

    // First-login non-blocking Side Drawer shows auto-generated Recovery Code + hidden PDF created -> Step 2 PIN setup
    await expect(page.locator('.drawer')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Your offline recovery code' })).toBeVisible()
    const initialKey = (await page.locator('.recovery-key-box code').innerText()).trim()
    expect(initialKey).toMatch(/^[0-9a-f]{8}(-[0-9a-f]{8}){7}$/)
    const hiddenBefore = readdirSync(dir).filter((n) => /^\.diamo-recovery-.*\.pdf$/.test(n))
    expect(hiddenBefore).toHaveLength(1)

    await page.getByRole('button', { name: /Continue/ }).click()
    await expect(page.getByRole('heading', { name: 'Set up 6-digit device PIN' })).toBeVisible()
    await page.locator('.drawer').getByLabel('Current password').fill('Admin@123')
    await page.locator('.drawer').getByLabel('6-digit Device PIN').fill('654321')
    await page.locator('.drawer').getByLabel('Confirm 6-digit PIN').fill('654321')
    await page.getByRole('button', { name: 'Save Device PIN', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    // 2. Create company directly via Side Drawer (and verify live uppercase typing)
    await page.getByRole('button', { name: 'Create company', exact: true }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.getByLabel('Company name').fill('Parth Diamond Trading')
    await expect(page.getByLabel('Company name')).toHaveValue('PARTH DIAMOND TRADING')
    await page.getByLabel('Opening date').fill('2026-04-01')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()

    // 3. Create Masters via Side Drawer (Parties, Quality, Bank)
    await page.getByRole('button', { name: 'Parties Master', exact: true }).click()
    await page.getByRole('button', { name: 'Add party', exact: true }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.getByLabel('Party name').fill('Test Supplier')
    await page.getByLabel('Credit days').fill('15')
    await page.getByRole('button', { name: 'Save', exact: true }).click()

    await page.getByRole('button', { name: 'Add party', exact: true }).click()
    await page.getByLabel('Party name').fill('Test Customer')
    await page.getByLabel('supplier').uncheck()
    await page.getByLabel('customer').check()
    await page.getByLabel('Credit days').fill('30')
    await page.getByRole('button', { name: 'Save', exact: true }).click()

    await page.getByRole('button', { name: 'Add party', exact: true }).click()
    await page.getByLabel('Party name').fill('Test Broker')
    await page.getByLabel('supplier').uncheck()
    await page.getByLabel('broker').check()
    await page.getByRole('button', { name: 'Save', exact: true }).click()

    await page.getByRole('button', { name: 'Quality Master', exact: true }).click()
    await page.getByRole('button', { name: 'Add quality', exact: true }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.getByLabel('Quality name').fill('CVD ROUND')
    await page.getByRole('button', { name: 'Save', exact: true }).click()

    await page.getByRole('button', { name: 'Bank Accounts', exact: true }).click()
    await page.getByRole('button', { name: 'Add bank', exact: true }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.getByLabel('Bank name').fill('HDFC Trading Bank')
    await page.getByRole('button', { name: 'Save', exact: true }).click()

    // 4. Capital JV via Side Drawer so funds are positive
    await page.getByRole('button', { name: 'Journal Voucher', exact: true }).click()
    await page.getByRole('button', { name: 'Add journal voucher', exact: true }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.getByLabel('Invoice date', { exact: false }).count()
    await page.getByLabel('Voucher date').fill('2026-11-01')
    await page.getByLabel('Narration').fill('Opening capital')
    const accountSelects = page.locator('.drawer select[aria-label="Account"]')
    await accountSelects.nth(0).selectOption({ label: 'Cash in Hand' })
    await page.locator('.drawer input[aria-label="Debit ₹"]').nth(0).fill('500000')
    await accountSelects.nth(1).selectOption({ label: 'Capital' })
    await page.locator('.drawer input[aria-label="Credit ₹"]').nth(1).fill('500000')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    // 5. Purchase via Side Drawer (Verify right-side drawer position & Review -> Confirm & post)
    await page.getByRole('button', { name: 'Purchase', exact: true }).click()
    await page.getByRole('button', { name: 'Add purchase', exact: true }).click()
    const purchaseDrawer = page.locator('.drawer')
    await expect(purchaseDrawer).toBeVisible()
    await expect(async () => {
      const box = await purchaseDrawer.boundingBox()
      const viewport = page.viewportSize()
      expect(box).not.toBeNull()
      if (box && viewport) {
        expect(Math.abs(box.x + box.width - viewport.width)).toBeLessThanOrEqual(2)
      }
    }).toPass()
    await page.getByLabel('Invoice date').fill('2026-11-01')
    const supplierSelect = page.getByLabel('Supplier')
    expect(await supplierSelect.evaluate((el) => getComputedStyle(el).appearance)).toBe(
      'base-select',
    )
    expect(
      await page.getByLabel('Active company').evaluate((el) => getComputedStyle(el).appearance),
    ).toBe('base-select')
    expect(
      await page.getByLabel('Financial year').evaluate((el) => getComputedStyle(el).appearance),
    ).toBe('base-select')
    await supplierSelect.click()
    await expect(page.locator('select:open')).toHaveCount(1)
    await expect(async () => {
      const opacity = await supplierSelect.evaluate(
        (el) => getComputedStyle(el, '::picker(select)').opacity,
      )
      expect(opacity).toBe('1')
    }).toPass()
    await page.screenshot({ path: 'test-results/screenshots/custom-dropdown-open.png' })
    await page.locator('select:open option', { hasText: 'TEST SUPPLIER' }).click()
    await page.getByLabel('Quality').selectOption({ label: 'CVD ROUND' })
    await page.getByLabel('Carats').fill('50')
    await page.getByLabel('Rate ₹ / ct').fill('4000')
    await page.screenshot({ path: 'test-results/screenshots/side-drawer-purchase.png' })
    await page.getByRole('button', { name: 'Review totals', exact: true }).click()
    await expect(page.getByText('Review calculated totals')).toBeVisible()
    await page.getByRole('button', { name: 'Confirm & post', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)
    await expect(page.getByText('PUR/2026-27/0001')).toBeVisible()
    expect(
      await page.getByLabel('Status filter').evaluate((el) => getComputedStyle(el).appearance),
    ).toBe('base-select')

    // 6. Sale via Side Drawer (with Brokerage + Adjustment)
    await page.getByRole('button', { name: 'Sale', exact: true }).click()
    await page.getByRole('button', { name: 'Add sale', exact: true }).click()
    const saleDrawer = page.locator('.drawer')
    await expect(saleDrawer).toBeVisible()
    await expect(async () => {
      const box = await saleDrawer.boundingBox()
      const viewport = page.viewportSize()
      expect(box).not.toBeNull()
      if (box && viewport) {
        expect(Math.abs(box.x + box.width - viewport.width)).toBeLessThanOrEqual(2)
      }
    }).toPass()
    await page.getByLabel('Invoice date').fill('2026-11-10')
    await page.getByLabel('Customer').selectOption({ label: 'TEST CUSTOMER' })
    await page.getByLabel('Quality').selectOption({ label: 'CVD ROUND' })
    await page.getByLabel('Carats').fill('10')
    await page.getByLabel('Rate ₹ / ct').fill('6000')
    await page.screenshot({ path: 'test-results/screenshots/side-drawer-sale.png' })
    await page.getByRole('button', { name: 'Review totals', exact: true }).click()
    await expect(page.getByText('Review calculated totals')).toBeVisible()
    await page.getByRole('button', { name: 'Confirm & post', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)
    await expect(page.getByText('SAL/2026-27/0001')).toBeVisible()

    // 7. Edit & Cancel Sale via Side Drawer + ConfirmDialog (verifies no window.prompt failure!)
    await page.getByRole('button', { name: 'Edit', exact: true }).first().click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.getByLabel('Reason for edit').fill('Update remarks')
    await page.getByLabel('Remarks').fill('Edited remark')
    await page.getByRole('button', { name: 'Review totals', exact: true }).click()
    await page.getByRole('button', { name: 'Confirm & post', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    await page.getByRole('button', { name: 'Delete', exact: true }).first().click()
    await expect(page.locator('.confirm-dialog')).toBeVisible()
    await page.getByLabel('Reason for deletion').fill('Test cancellation flow')
    await page.getByRole('button', { name: 'Delete', exact: true }).last().click()
    await expect(page.locator('.confirm-dialog')).toHaveCount(0)
    await expect(page.locator('.status.cancelled')).toBeVisible()

    // Re-post Sale for Dashboard & Reports checks
    await page.getByRole('button', { name: 'Add sale', exact: true }).click()
    await page.getByLabel('Invoice date').fill('2026-11-10')
    await page.getByLabel('Customer').selectOption({ label: 'TEST CUSTOMER' })
    await page.getByLabel('Quality').selectOption({ label: 'CVD ROUND' })
    await page.getByLabel('Carats').fill('10')
    await page.getByLabel('Rate ₹ / ct').fill('6000')
    await page.getByRole('button', { name: 'Review totals', exact: true }).click()
    await page.getByRole('button', { name: 'Confirm & post', exact: true }).click()

    // 8. Payment via Side Drawer & Negative Funds ConfirmDialog test
    await page.getByRole('button', { name: 'Payments', exact: true }).click()
    await page.getByRole('button', { name: 'Add payment', exact: true }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.locator('.drawer').getByLabel('Payment date').fill('2026-11-12')
    await page
      .locator('.drawer')
      .getByLabel('Allocate oldest invoices first; excess becomes an advance')
      .check()
    await page
      .locator('.drawer')
      .getByLabel('Party', { exact: true })
      .selectOption({ label: 'TEST SUPPLIER' })
    await page
      .locator('.drawer')
      .getByLabel('Cash / bank account')
      .selectOption({ label: 'HDFC TRADING BANK' })
    await page.locator('.drawer').getByLabel('Amount ₹').fill('10000')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.confirm-dialog')).toBeVisible()
    await page.getByRole('button', { name: 'Confirm & post anyway', exact: true }).click()
    await expect(page.locator('.confirm-dialog')).toHaveCount(0)
    await expect(page.locator('.drawer')).toHaveCount(0)
    await expect(page.getByText('PAY/2026-27/0001')).toBeVisible()

    // 9. Loan & Settle via Side Drawer + Reverse settlement via ConfirmDialog
    await page.getByRole('button', { name: 'Loans', exact: true }).click()
    await page.getByRole('button', { name: 'Add loan', exact: true }).click()
    await page
      .locator('.drawer')
      .getByLabel('Party', { exact: true })
      .selectOption({ label: 'TEST SUPPLIER' })
    await page.locator('.drawer').getByLabel('Principal ₹').fill('100000')
    await page.locator('.drawer').getByLabel('Interest rate %').fill('1')
    await page.locator('.drawer').getByLabel('Loan date').fill('2026-11-01')
    await page
      .locator('.drawer')
      .getByLabel('Cash / bank account')
      .selectOption({ label: 'Cash in Hand' })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('LT/2026-27/0001')).toBeVisible()

    await page.getByRole('button', { name: 'Settle / interest', exact: true }).click()
    await page.locator('.drawer').getByLabel('Payment / settlement date').fill('2026-12-01')
    await page
      .locator('.drawer')
      .getByLabel('Cash / bank account')
      .selectOption({ label: 'Cash in Hand' })
    await page.locator('.drawer').getByLabel('Interest payment ₹').fill('1000')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.status.closed')).toBeVisible()

    await page.getByRole('button', { name: 'Reverse settlement', exact: true }).click()
    await expect(page.locator('.confirm-dialog')).toBeVisible()
    await page.getByLabel('Reason for reversal').fill('Test reverse settlement')
    await page
      .locator('.confirm-dialog')
      .getByRole('button', { name: 'Reverse settlement', exact: true })
      .click()
    await expect(page.locator('.status.open')).toBeVisible()

    // Check Party Profile Side Drawer & Sale View Detail Side Drawer
    await page.getByRole('button', { name: 'Parties Master', exact: true }).click()
    await page.getByRole('button', { name: 'Profile', exact: true }).first().click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.getByRole('button', { name: 'Close drawer' }).click()

    await page.getByRole('button', { name: 'Sale', exact: true }).click()
    await page.getByRole('button', { name: 'View', exact: true }).first().click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.getByRole('button', { name: 'Close drawer' }).click()

    // 9b. Individual Stone Quality (IGI): USD + ExRate Purchase -> Stock Inventory status Hold -> Sold opens pre-filled Sale
    await page.getByRole('button', { name: 'Quality Master', exact: true }).click()
    await page.getByRole('button', { name: 'Add quality', exact: true }).click()
    await page.getByLabel('Quality name').fill('IGI')
    await page.getByLabel('Inventory type').selectOption('individual')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    await page.getByRole('button', { name: 'Purchase', exact: true }).click()
    await page.getByRole('button', { name: 'Add purchase', exact: true }).click()
    await page.getByLabel('Invoice date').fill('2026-11-05')
    await page.getByLabel('Supplier').selectOption({ label: 'TEST SUPPLIER' })
    await page.getByLabel('Slip no.').fill('BK-P-101')
    await page.getByLabel('Quality').selectOption({ label: 'IGI' })
    await expect(page.getByLabel('Sr.')).toHaveValue('IGI-0001')
    await page.getByRole('button', { name: 'Add row', exact: true }).first().click()
    await page.locator('.drawer select[aria-label="Quality"]').nth(1).selectOption({ label: 'IGI' })
    await expect(page.locator('.drawer input[aria-label="Sr."]').nth(1)).toHaveValue('IGI-0002')
    await page.getByRole('button', { name: 'Remove Diamond lines row 2', exact: true }).click()
    await page.getByLabel('Carat Weight').fill('2')
    await page.getByRole('button', { name: 'USD $', exact: true }).click()
    await page.getByLabel('Exchange Rate (₹ / $)').fill('85')
    await page.getByLabel('Total Price ($)').fill('1000')
    await expect(page.getByLabel('Price / ct ($)')).toHaveValue('500')
    await page.getByLabel('Price / ct ($)').fill('600')
    await expect(page.getByLabel('Total Price ($)')).toHaveValue('1200.00')
    await page.getByLabel('Price / ct ($)').fill('500')
    await expect(page.getByLabel('Total Price ($)')).toHaveValue('1000.00')
    await page.getByRole('button', { name: /Stone details/ }).click()
    await page.getByLabel('Shape').fill('Oval')
    await page.getByLabel('Color', { exact: true }).fill('D')
    await page.getByLabel('Clarity').fill('IF')
    await page.getByLabel('Lab', { exact: true }).fill('IGI')
    await page.getByLabel('Report #').fill('987654321')
    await page.getByLabel('Growth').selectOption('CVD')
    await page.getByLabel('Show unbilled warning chip on this stone').check()
    await expect(page.locator('.preview-bar .currency-main')).toHaveText('$1,000.00')
    await expect(page.locator('.preview-bar .currency-sub')).toContainText('₹85,000.00 @ ₹85 / $')
    await page.getByRole('button', { name: 'Review totals', exact: true }).click()
    await expect(page.locator('.review-totals .currency-main').first()).toHaveText('$1,000.00')
    await expect(page.locator('.review-totals .currency-sub').first()).toContainText(
      '₹85,000.00 @ ₹85 / $',
    )
    await page.getByRole('button', { name: 'Confirm & post', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    await page.getByRole('button', { name: 'Stock Inventory', exact: true }).click()
    await expect(page.getByText('IGI #987654321')).toBeVisible()
    await expect(page.locator('.unbilled-chip')).toBeVisible()
    await expect(page.locator('main table .currency-main').last()).toHaveText('$1,000.00')
    await expect(page.locator('main table .currency-sub').last()).toContainText(
      '₹85,000.00 @ ₹85 / $',
    )
    await page.locator('.status-chip.available').click()
    await page.getByRole('menuitem', { name: 'Hold', exact: true }).click()
    await expect(page.locator('.status-chip.hold')).toBeVisible()
    await page.locator('.status-chip.hold').click()
    await page.getByRole('menuitem', { name: 'Sold (New Sale Invoice)', exact: true }).click()

    await expect(page.locator('.drawer')).toBeVisible()
    await expect(page.getByRole('heading', { name: 'Sale invoice' })).toBeVisible()
    await expect(page.getByLabel('Carats (whole stone)')).toHaveValue('2')
    await page.getByLabel('Invoice date').fill('2026-11-06')
    await page.getByLabel('Customer').selectOption({ label: 'TEST CUSTOMER' })
    await page.getByLabel('Slip no.').fill('BK-S-202')
    await page.getByLabel('Exchange Rate (₹ / $)').fill('80')
    await page.getByLabel('Price / ct (₹)').fill('50000')
    await expect(page.locator('.preview-bar .currency-main')).toHaveText('₹1,00,000.00')
    await expect(page.locator('.preview-bar .currency-sub')).toContainText('$1,250.00 @ ₹80 / $')
    await page.getByRole('button', { name: 'Review totals', exact: true }).click()
    await expect(page.locator('.review-totals .currency-main').first()).toHaveText('₹1,00,000.00')
    await expect(page.locator('.review-totals .currency-sub').first()).toContainText(
      '$1,250.00 @ ₹80 / $',
    )
    await page.getByRole('button', { name: 'Confirm & post', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    await page.getByRole('button', { name: 'Stock Inventory', exact: true }).click()
    await expect(page.locator('.status-chip.sold')).toContainText('Sold')
    await expect(page.getByText('BK-P-101 / BK-S-202')).toBeVisible()

    // Search by diamond Sr. & Slip No. across global workspace search and table filter
    await page.getByLabel('Search workspace').fill('IGI-0001')
    await page.locator('.search-results button', { hasText: 'IGI-0001' }).first().click()
    await expect(page.locator('.drawer')).toBeVisible()
    await expect(page.locator('.drawer').getByText('BK-S-202')).toBeVisible()
    await page.getByRole('button', { name: 'Close drawer' }).click()

    await page.getByLabel('Search workspace').fill('BK-P-101')
    await page.locator('.search-results button', { hasText: 'Slip BK-P-101' }).first().click()
    await expect(page.locator('.drawer')).toBeVisible()
    await expect(page.locator('.drawer').getByText('BK-P-101', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Close drawer' }).click()

    await page.getByRole('button', { name: 'Purchase', exact: true }).click()
    await page.getByLabel('Search Purchases').fill('BK-P-101')
    await expect(page.locator('main table').getByText('BK-P-101', { exact: true })).toBeVisible()
    await page.getByLabel('Search Purchases').fill('')

    // 9b. Pending invoice multi-select, partial payment, per-invoice discount & pure discount closure
    await page.getByRole('button', { name: 'Payments', exact: true }).click()
    await page.getByRole('button', { name: 'Add payment', exact: true }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.locator('.drawer').getByLabel('Payment date').fill('2026-11-12')
    await page.locator('.drawer').getByLabel('Direction').selectOption('receive')
    await page
      .locator('.drawer')
      .getByLabel('Party', { exact: true })
      .selectOption({ label: 'TEST CUSTOMER' })
    await expect(page.locator('.alloc-table tbody tr')).toHaveCount(2)
    // Pay ONLY the latest sale (second row); earlier sale must stay Pending
    await page.locator('.alloc-table tbody tr').nth(1).locator('input[type="checkbox"]').check()
    await page
      .locator('.drawer')
      .getByLabel(/Cash \/ bank account/)
      .selectOption({ label: 'Cash in Hand' })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    await page.getByRole('button', { name: 'Sale', exact: true }).click()
    await expect(page.locator('main table .status.paid')).toHaveCount(1)
    await expect(page.locator('main table .status.pending')).toHaveCount(1)

    // Partial payment + rupee discount on remaining sale
    await page.getByRole('button', { name: 'Payments', exact: true }).click()
    await page.getByRole('button', { name: 'Add payment', exact: true }).click()
    await page.locator('.drawer').getByLabel('Payment date').fill('2026-11-13')
    await page.locator('.drawer').getByLabel('Direction').selectOption('receive')
    await page
      .locator('.drawer')
      .getByLabel('Party', { exact: true })
      .selectOption({ label: 'TEST CUSTOMER' })
    await expect(page.locator('.alloc-table tbody tr')).toHaveCount(1)
    const row0 = page.locator('.alloc-table tbody tr').first()
    await row0.locator('input[type="checkbox"]').check()
    await row0.getByLabel(/Received /).fill('25000')
    await row0.getByLabel(/Discount /).fill('5000')
    await expect(row0.locator('.status.partial')).toContainText('70,000.00')
    await page
      .locator('.drawer')
      .getByLabel(/Cash \/ bank account/)
      .selectOption({ label: 'Cash in Hand' })
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    await page.getByRole('button', { name: 'Sale', exact: true }).click()
    await expect(page.locator('main table .status.partial')).toContainText('Partial')

    // Pure-discount closure of remaining ₹70,000 without selecting a bank account
    await page.getByRole('button', { name: 'Payments', exact: true }).click()
    await page.getByRole('button', { name: 'Add payment', exact: true }).click()
    await page.locator('.drawer').getByLabel('Payment date').fill('2026-11-14')
    await page.locator('.drawer').getByLabel('Direction').selectOption('receive')
    await page
      .locator('.drawer')
      .getByLabel('Party', { exact: true })
      .selectOption({ label: 'TEST CUSTOMER' })
    const pureRow = page.locator('.alloc-table tbody tr').first()
    await pureRow.locator('input[type="checkbox"]').check()
    await pureRow.getByLabel(/Received /).fill('0')
    await pureRow.getByLabel(/Discount /).fill('70000')
    await expect(page.locator('.pure-disc-note')).toBeVisible()
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    await page.getByRole('button', { name: 'Sale', exact: true }).click()
    await expect(page.locator('main table .status.paid')).toHaveCount(2)

    // 9c. Quick-Add Master (Ctrl+A / Cmd+A) in Purchase (Supplier & Quality), Sale (Customer & Broker),
    // and ensure Sale Quality & text inputs preserve normal behavior
    const shortcutKey = process.platform === 'darwin' ? 'Meta+a' : 'Control+a'
    await page.getByRole('button', { name: 'Purchase', exact: true }).click()
    await page.getByRole('button', { name: 'Add purchase', exact: true }).click()
    await page.getByLabel('Invoice date').fill('2026-11-15')
    await page.getByLabel('Slip no.').fill('QA-SLIP-1')
    // Text input Cmd+A / Ctrl+A must NOT open Quick-Add popup
    await page.getByLabel('Slip no.').press(shortcutKey)
    await expect(page.locator('.quick-add-dialog')).toHaveCount(0)

    // Quick-Add Supplier via shortcut on Supplier dropdown -> preserves Slip no. & auto-selects
    await page.getByLabel('Supplier').focus()
    await page.getByLabel('Supplier').press(shortcutKey)
    await expect(page.locator('.quick-add-dialog')).toBeVisible()
    await expect(page.locator('.quick-add-dialog')).toContainText('Quick add supplier')
    await page.locator('.quick-add-dialog').getByLabel('Party name').fill('QUICK SUPPLIER')
    await page.locator('.quick-add-dialog').getByLabel('Credit days').fill('15')
    await page.locator('.quick-add-dialog').getByRole('button', { name: 'Save & select party' }).click()
    await expect(page.locator('.quick-add-dialog')).toHaveCount(0)
    await expect(page.getByLabel('Slip no.')).toHaveValue('QA-SLIP-1')
    await expect(page.getByLabel('Due days')).toHaveValue('15')
    await expect(page.locator('.drawer select[name="supplier"] option:checked')).toHaveText('QUICK SUPPLIER')

    // Quick-Add Quality (Individual Stone) during Purchase -> auto-selects & generates Sr.
    await page.getByLabel('Quality').focus()
    await page.getByLabel('Quality').press(shortcutKey)
    await expect(page.locator('.quick-add-dialog')).toBeVisible()
    await expect(page.locator('.quick-add-dialog')).toContainText('Quick add diamond quality')
    await page.locator('.quick-add-dialog').getByLabel('Quality name').fill('QUICK CERT')
    await page.locator('.quick-add-dialog').getByLabel('Inventory type').selectOption('individual')
    await page.locator('.quick-add-dialog').getByRole('button', { name: 'Save & select quality' }).click()
    await expect(page.locator('.quick-add-dialog')).toHaveCount(0)
    await expect(page.locator('.drawer select[name="quality"] option:checked')).toHaveText('QUICK CERT')
    await expect(page.getByLabel('Sr.')).toHaveValue(/-0001$/)
    await page.getByRole('button', { name: 'Close drawer' }).click()

    // Quick-Add Customer & Broker in Sale, and confirm Sale Quality does NOT trigger Quick-Add
    await page.getByRole('button', { name: 'Sale', exact: true }).click()
    await page.getByRole('button', { name: 'Add sale', exact: true }).click()
    await page.getByLabel('Quality').focus()
    await page.getByLabel('Quality').press(shortcutKey)
    await expect(page.locator('.quick-add-dialog')).toHaveCount(0)

    await page.getByLabel('Customer').focus()
    await page.getByLabel('Customer').press(shortcutKey)
    await expect(page.locator('.quick-add-dialog')).toContainText('Quick add customer')
    await page.locator('.quick-add-dialog').getByLabel('Party name').fill('QUICK CUSTOMER')
    await page.locator('.quick-add-dialog').getByRole('button', { name: 'Save & select party' }).click()
    await expect(page.locator('.drawer select[name="customer"] option:checked')).toHaveText('QUICK CUSTOMER')

    await page
      .locator('.form-section', { hasText: 'Brokerage' })
      .getByRole('button', { name: 'Add row', exact: true })
      .click()
    await page.getByLabel('Broker', { exact: true }).focus()
    await page.getByLabel('Broker', { exact: true }).press(shortcutKey)
    await expect(page.locator('.quick-add-dialog')).toContainText('Quick add broker')
    await page.locator('.quick-add-dialog').getByLabel('Party name').fill('QUICK BROKER')
    await page.locator('.quick-add-dialog').getByRole('button', { name: 'Save & select party' }).click()
    await expect(page.locator('.drawer select[name="broker"] option:checked')).toHaveText('QUICK BROKER')
    await page.getByRole('button', { name: 'Close drawer' }).click()

    // Confirm all 4 shortcut-created entries were added to Masters
    await page.getByRole('button', { name: 'Parties Master', exact: true }).click()
    await expect(page.locator('main table').getByText('QUICK SUPPLIER', { exact: true })).toBeVisible()
    await expect(page.locator('main table').getByText('QUICK CUSTOMER', { exact: true })).toBeVisible()
    await expect(page.locator('main table').getByText('QUICK BROKER', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Quality Master', exact: true }).click()
    await expect(page.locator('main table').getByText('QUICK CERT', { exact: true })).toBeVisible()

    // 9d. Verify 4 actions (Print, View, Edit, Delete) across lists + 5-section Print Preview & Settings Terms
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Edit company settings', exact: true }).click()
    await page
      .getByLabel('Terms & conditions (printed invoices)')
      .fill('1. Strictly certified diamonds only.\n2. Subject to Surat jurisdiction.')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    for (const navName of ['Purchase', 'Sale', 'Payments', 'Loans']) {
      await page.getByRole('button', { name: navName, exact: true }).click()
      const firstRowActions = page.locator('main table tbody tr').first().locator('.row-actions')
      await expect(firstRowActions.getByRole('button', { name: 'Print', exact: true })).toBeVisible()
      await expect(firstRowActions.getByRole('button', { name: 'View', exact: true })).toBeVisible()
    }

    await page.getByRole('button', { name: 'Sale', exact: true }).click()
    await page
      .locator('main table tbody tr')
      .first()
      .locator('.row-actions')
      .getByRole('button', { name: 'Print', exact: true })
      .click()
    const printDlg = page.locator('.print-preview-dialog')
    await expect(printDlg).toBeVisible()
    await expect(printDlg.locator('.a4-badge')).toContainText('A4')
    const sheetBox = await printDlg.locator('.invoice-sheet').boundingBox()
    expect(sheetBox).toBeTruthy()
    expect(sheetBox!.width).toBeGreaterThan(780)
    expect(sheetBox!.width).toBeLessThan(810)
    expect(sheetBox!.height).toBeGreaterThan(1100)
    await expect(printDlg.locator('.inv-sec-1')).toContainText('SALE INVOICE')
    await expect(printDlg.locator('.inv-sec-2')).toContainText('TEST CUSTOMER')
    await expect(printDlg.locator('.inv-sec-3 thead')).toContainText('Sr.')
    await expect(printDlg.locator('.inv-sec-3 thead')).toContainText('Product Category')
    await expect(printDlg.locator('.inv-sec-3 thead')).toContainText('Carats')
    await expect(printDlg.locator('.inv-sec-3 thead')).toContainText('Price / ct')
    await expect(printDlg.locator('.inv-sec-3 thead')).toContainText('Total Price')
    await expect(printDlg.locator('.inv-sec-3 thead')).toContainText('Less %')
    await expect(printDlg.locator('.inv-sec-3 thead')).toContainText('Total Price After Less')
    const tableFit = await printDlg.locator('.inv-sec-3').evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      height: el.getBoundingClientRect().height,
    }))
    expect(tableFit.scrollWidth).toBeLessThanOrEqual(tableFit.clientWidth)
    expect(tableFit.height).toBeLessThan(180)
    await expect(printDlg.locator('.inv-sec-4')).toContainText('Final Invoice Total')
    await expect(printDlg.locator('.inv-sec-5')).toContainText('Strictly certified diamonds only.')
    await expect(printDlg.locator('.inv-signs')).toHaveCount(0)
    await expect(printDlg.getByText(/Authorized Signatory/)).toHaveCount(0)
    const layoutMetrics = await printDlg.locator('.invoice-frame').evaluate((frame) => {
      const s1 = frame.querySelector('.inv-sec-1')!.getBoundingClientRect()
      const s2 = frame.querySelector('.inv-sec-2')!.getBoundingClientRect()
      const s3 = frame.querySelector('.inv-sec-3')!.getBoundingClientRect()
      const s4 = frame.querySelector('.inv-sec-4')!.getBoundingClientRect()
      const s5 = frame.querySelector('.inv-sec-5')!.getBoundingClientRect()
      const f = frame.getBoundingClientRect()
      return {
        gap1to2: Math.round(s2.top - s1.bottom),
        gap2to3: Math.round(s3.top - s2.bottom),
        gap3to4: Math.round(s4.top - s3.bottom),
        sec5BottomDelta: Math.abs(f.bottom - s5.bottom),
      }
    })
    expect(layoutMetrics.gap1to2).toBeGreaterThanOrEqual(8)
    expect(layoutMetrics.gap1to2).toBeLessThanOrEqual(14)
    expect(layoutMetrics.gap2to3).toBeGreaterThanOrEqual(8)
    expect(layoutMetrics.gap2to3).toBeLessThanOrEqual(14)
    expect(layoutMetrics.gap3to4).toBeGreaterThanOrEqual(8)
    expect(layoutMetrics.gap3to4).toBeLessThanOrEqual(14)
    expect(layoutMetrics.sec5BottomDelta).toBeLessThan(4)
    await printDlg.getByRole('button', { name: 'Close' }).click()
    await expect(printDlg).toHaveCount(0)

    // 10. Verify date filters and all 18 destinations cleanly
    await page.getByRole('button', { name: 'This FY', exact: true }).click()
    await page.getByLabel('Through date').fill('2026-11-26')

    for (const name of [
      'Dashboard',
      'Parties Master',
      'Quality Master',
      'Bank Accounts',
      'Stock Inventory',
      'Purchase',
      'Sale',
      'Loans',
      'Payments',
      'Cash & Bank',
      'Journal Voucher',
      'Party Ledger',
      'Balance Sheet',
      'Profit & Loss',
      'Day Book',
      'Manage Companies',
      'Settings',
      'Backup & Restore',
    ]) {
      await page.getByRole('button', { name, exact: true }).click()
      await expect(page.getByRole('heading', { name, exact: true }).first()).toBeVisible()
      await expect(page.locator('.error.banner')).toHaveCount(0)
      if (['Dashboard', 'Purchase', 'Balance Sheet'].includes(name)) {
        await page.screenshot({
          path: `test-results/screenshots/${name.replaceAll(' ', '-')}.png`,
          fullPage: true,
        })
      }
    }

    // 11. Change username & password from Settings and verify login with new credentials
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await expect(page.getByText('Signed in as admin@gmail.com')).toBeVisible()

    await page.getByRole('button', { name: 'Change username', exact: true }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.getByLabel('New username').fill('arya_admin')
    await page.getByLabel('Current password').fill('Admin@123')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)
    await expect(page.getByText('Signed in as arya_admin')).toBeVisible()

    await page.getByRole('button', { name: 'Change password', exact: true }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await page.getByLabel('Current password').fill('Admin@123')
    await page.getByLabel('New password').fill('pass12')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    await page.getByRole('button', { name: 'Administrator · Sign out', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
    await page.getByLabel('Username').fill('arya_admin')
    await page.getByLabel('Password', { exact: true }).fill('pass12')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()
    await page.getByLabel('Active company').selectOption({ label: 'PARTH DIAMOND TRADING' })
    await expect(page.getByText('Actual net profit')).toBeVisible()

    // Set PARTH DIAMOND TRADING as default company, create a second company HERO, and switch between both cleanly!
    await page.getByRole('button', { name: 'Manage Companies', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Set as default', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Set as default', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Default ✓', exact: true })).toBeVisible()
    await page.getByRole('button', { name: 'Create company', exact: true }).click()
    await page.getByLabel('Company name').fill('hero')
    await expect(page.getByLabel('Company name')).toHaveValue('HERO')
    await page.getByLabel('Opening date').fill('2026-04-01')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByLabel('Active company')).toContainText('HERO')
    await page.getByRole('button', { name: 'Manage Companies', exact: true }).click()
    await page.getByRole('button', { name: 'Open company', exact: true }).first().click()
    await expect(page.getByLabel('Active company')).toContainText('PARTH DIAMOND TRADING')
    await page.getByRole('button', { name: 'Dashboard', exact: true }).click()
    await expect(page.getByText('Actual net profit')).toBeVisible()

    // Test Cash & Bank Fund Transfer + Settings custom ledger account creation in UI
    await page.getByRole('button', { name: 'Cash & Bank', exact: true }).click()
    await page.getByRole('button', { name: 'Transfer funds', exact: true }).click()
    await page.getByLabel('Transfer date').fill('2026-11-15')
    await page.getByLabel('From account').selectOption({ label: 'Cash in Hand' })
    await page.getByLabel('To account').selectOption({ label: 'HDFC TRADING BANK' })
    await page.getByLabel('Transfer amount ₹').fill('25000')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('TRF/2026-27/0001')).toBeVisible()

    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Add ledger account', exact: true }).click()
    await page.getByLabel('Ledger name').fill('office travel')
    await expect(page.getByLabel('Ledger name')).toHaveValue('OFFICE TRAVEL')
    await page.getByLabel('Account type').selectOption('expense')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await page.getByLabel('Search Ledger accounts').fill('OFFICE TRAVEL')
    await expect(page.getByText('OFFICE TRAVEL')).toBeVisible()

    await page.getByRole('button', { name: 'Administrator · Sign out', exact: true }).click()
    await page.getByLabel('Username').fill('arya_admin')
    await page.getByLabel('Password', { exact: true }).fill('pass12')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()
    await expect(page.getByText('Actual net profit')).toBeVisible()

    // 12. Offline Forgot Password flows: Channel B (Device PIN) & Channel A (Recovery Code) + Rotate Key
    await page.getByRole('button', { name: 'Administrator · Sign out', exact: true }).click()
    await page.getByRole('button', { name: 'Forgot password?', exact: true }).click()
    await expect(page.locator('.drawer')).toBeVisible()
    await expect(page.getByText('PIN attempts remaining: 5')).toBeVisible()

    // Wrong PIN decrements counter
    await page.getByLabel('Recovery username').fill('arya_admin')
    await page.getByLabel('6-digit Device PIN').fill('000000')
    await page.getByLabel('Recovery new password').fill('ResetPin1!')
    await page.getByLabel('Repeat new password').fill('ResetPin1!')
    await page.getByRole('button', { name: 'Reset password', exact: true }).click()
    await expect(page.getByText('PIN attempts remaining: 4')).toBeVisible()

    // Correct PIN resets password and restores 5 attempts
    await page.getByLabel('6-digit Device PIN').fill('654321')
    await page.getByRole('button', { name: 'Reset password', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)
    await expect(page.getByText('Password reset. Sign in with your new password.')).toBeVisible()

    // Sign in with PIN-reset password, sign out, and reset again via Recovery Code (Channel A)
    await page.getByLabel('Username').fill('arya_admin')
    await page.getByLabel('Password', { exact: true }).fill('ResetPin1!')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('button', { name: 'Administrator · Sign out', exact: true }).click()

    await page.getByRole('button', { name: 'Forgot password?', exact: true }).click()
    await expect(page.getByText('PIN attempts remaining: 5')).toBeVisible()
    await page.getByRole('button', { name: 'Use recovery code', exact: true }).click()
    await page.getByLabel('Recovery username').fill('arya_admin')
    await page.getByLabel('Recovery code').fill(`  ${initialKey.toUpperCase()} \n `)
    await page.getByLabel('Recovery new password').fill('ResetCode1!')
    await page.getByLabel('Repeat new password').fill('ResetCode1!')
    await page.getByRole('button', { name: 'Reset password', exact: true }).click()
    await expect(page.locator('.drawer')).toHaveCount(0)

    // Sign in, rotate recovery key in Settings -> hidden PDF updates -> Device PIN still works!
    await page.getByLabel('Username').fill('arya_admin')
    await page.getByLabel('Password', { exact: true }).fill('ResetCode1!')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByRole('button', { name: 'Generate / rotate recovery code', exact: true }).click()
    await page.locator('.drawer').getByLabel('Current password').fill('ResetCode1!')
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    const rotatedKey = (await page.locator('.recovery-key-box code').innerText()).trim()
    expect(rotatedKey).not.toBe(initialKey)
    const hiddenAfter = readdirSync(dir).filter((n) => /^\.diamo-recovery-.*\.pdf$/.test(n))
    expect(hiddenAfter).toHaveLength(1)
    expect(hiddenAfter[0]).not.toBe(hiddenBefore[0])
    await page.getByRole('button', { name: 'Done', exact: true }).click()

    // Confirm PIN still works after rotating recovery code
    await page.getByRole('button', { name: 'Administrator · Sign out', exact: true }).click()
    await page.getByRole('button', { name: 'Forgot password?', exact: true }).click()
    await page.getByLabel('Recovery username').fill('arya_admin')
    await page.getByLabel('6-digit Device PIN').fill('654321')
    await page.getByLabel('Recovery new password').fill('FinalPass1!')
    await page.getByLabel('Repeat new password').fill('FinalPass1!')
    await page.getByRole('button', { name: 'Reset password', exact: true }).click()
    await page.getByLabel('Username').fill('arya_admin')
    await page.getByLabel('Password', { exact: true }).fill('FinalPass1!')
    await page.getByRole('button', { name: 'Sign in', exact: true }).click()
    await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()

    expect(await page.evaluate(() => typeof (window as any).require)).toBe('undefined')
    expect(network).toEqual([])
    expect(errors).toEqual([])
  } finally {
    await app.close()
    rmSync(dir, { recursive: true, force: true })
  }
})
