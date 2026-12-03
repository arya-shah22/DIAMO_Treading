import { test, expect, _electron as electron } from '@playwright/test'
import { mkdtempSync, mkdirSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const SHOT_DIR = 'test-results/screenshots/validity'
const DEV_PASS = 'Admin@AryaShah'
const VALID_SHORTCUT =
  process.platform === 'darwin' ? 'Meta+Alt+Shift+KeyD' : 'Control+Alt+Shift+KeyD'
const WRONG_OS_SHORTCUT =
  process.platform === 'darwin' ? 'Control+Alt+Shift+KeyD' : 'Meta+Alt+Shift+KeyD'

async function launchWithDate(dir: string, simulatedDate: string) {
  const env: Record<string, string | undefined> = {
    ...process.env,
    DIAMO_TEST_DATA: dir,
    DIAMO_SKIP_EXTERNAL_LAUNCH: '1',
    DIAMO_TEST_NOW: simulatedDate,
  }
  delete env.ELECTRON_RUN_AS_NODE
  const app = await electron.launch({
    args: ['.', '--use-mock-keychain'],
    env: env as Record<string, string>,
  })
  const page = await app.firstWindow()
  const errors: string[] = []
  page.on('pageerror', (e) => errors.push(e.message))
  return { app, page, errors }
}

test('Software validity complete E2E lifecycle: setup, 5-day warnings, expiry & clock-tamper locks, hidden shortcut unlock, early extension, permanent forever & screenshots', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'diamo-validity-e2e-'))
  mkdirSync(SHOT_DIR, { recursive: true })

  try {
    // 1. First Launch (2026-12-03): Very first screen asks Developer Password + Days / Permanent
    {
      const { app, page, errors } = await launchWithDate(dir, '2026-12-03')
      try {
        await expect(page.getByRole('heading', { name: 'Software validity setup' })).toBeVisible()
        await expect(page.getByRole('heading', { name: 'Welcome back' })).toHaveCount(0)

        // Zero hint of shortcut or secret password anywhere in DOM
        await expect(page.locator('body')).not.toContainText(/Admin@AryaShah|Alt\+Shift|Shift\+D/i)

        // IPC business login blocked while uninitialized
        const uninitLogin = await page.evaluate(() =>
          window.diamo.command('auth.login', { email: 'admin@gmail.com', password: 'Admin@123' }),
        )
        expect(uninitLogin).toMatchObject({ ok: false })

        // Test wrong developer password feedback
        await page.getByLabel('Validity days').fill('30')
        await expect(page.locator('.validity-preview')).toContainText('02 Jan 2027')
        await page.screenshot({ path: `${SHOT_DIR}/01-first-run-setup.png` })

        await page.getByLabel('Developer password', { exact: true }).fill('WrongDevPass')
        await page.getByRole('button', { name: 'Activate software', exact: true }).click()
        await expect(page.getByRole('alert')).toContainText('Incorrect developer password')

        // Activate 30 days with real developer password -> Login screen opens cleanly (no warning yet)
        await page.getByLabel('Developer password', { exact: true }).fill(DEV_PASS)
        await page.getByRole('button', { name: 'Activate software', exact: true }).click()

        await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
        await expect(page.locator('.banner.warning')).toHaveCount(0)

        // Sign in, dismiss onboarding recovery drawer, inspect Dashboard (no warning at 30 days left)
        await page.getByLabel('Username').fill('admin@gmail.com')
        await page.getByLabel('Password', { exact: true }).fill('Admin@123')
        await page.getByRole('button', { name: 'Sign in', exact: true }).click()
        await page.getByRole('button', { name: /Continue|Done/ }).click()
        const skipBtn = page.getByRole('button', { name: 'Skip for now', exact: true })
        if (await skipBtn.isVisible()) await skipBtn.click()
        await expect(page.locator('.drawer')).toHaveCount(0)

        await expect(page.locator('.banner.warning')).toHaveCount(0)

        // Shortcut must NOT open anything on Dashboard or other Settings tabs
        await page.keyboard.press(VALID_SHORTCUT)
        await expect(page.locator('.validity-dialog')).toHaveCount(0)

        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        await page.keyboard.press(VALID_SHORTCUT)
        await expect(page.locator('.validity-dialog')).toHaveCount(0)

        // Open Software validity tab -> read-only trial info & zero shortcut hint
        await page.getByRole('tab', { name: 'Software validity', exact: true }).click()
        const validityPanel = page.getByRole('tabpanel', { name: 'Software validity' })
        await expect(validityPanel).toContainText('Limited validity period')
        await expect(validityPanel).toContainText('02 Jan 2027')
        await expect(validityPanel).toContainText('30 days')
        await expect(validityPanel).toContainText('read-only')
        await expect(validityPanel).not.toContainText(/Alt\+Shift|Shift\+D|Command\+Option/i)
        await page.screenshot({ path: `${SHOT_DIR}/02-settings-validity-trial.png` })

        expect(errors).toEqual([])
      } finally {
        await app.close()
      }
    }

    // 2. Boundary Check (2026-12-27 -> 6 days remaining): NO warning yet
    {
      const { app, page, errors } = await launchWithDate(dir, '2026-12-27')
      try {
        await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
        await expect(page.locator('.banner.warning')).toHaveCount(0)
        expect(errors).toEqual([])
      } finally {
        await app.close()
      }
    }

    // 3. 5-Day Expiry Reminder (2026-12-30 -> 3 days remaining): Banner on Login & Dashboard
    {
      const { app, page, errors } = await launchWithDate(dir, '2026-12-30')
      try {
        await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
        await expect(page.locator('.login-card .banner.warning')).toContainText(
          'Your software will expire on 02 Jan 2027 (3 days remaining)',
        )
        await page.screenshot({ path: `${SHOT_DIR}/03-login-5day-warning.png` })

        await page.getByLabel('Username').fill('admin@gmail.com')
        await page.getByLabel('Password', { exact: true }).fill('Admin@123')
        await page.getByRole('button', { name: 'Sign in', exact: true }).click()

        await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()
        await expect(page.locator('.content .banner.warning')).toContainText(
          'Your software will expire on 02 Jan 2027 (3 days remaining)',
        )
        await page.screenshot({ path: `${SHOT_DIR}/04-dashboard-5day-warning.png` })
        expect(errors).toEqual([])
      } finally {
        await app.close()
      }
    }

    // 4. Hard Lock After Expiry (2027-01-03): Login blocked, wrong shortcuts ignored, secret shortcut unlocks & extends
    {
      const { app, page, errors } = await launchWithDate(dir, '2027-01-03')
      try {
        await expect(page.getByRole('heading', { name: 'Software validity expired' })).toBeVisible()
        await expect(page.getByRole('heading', { name: 'Welcome back' })).toHaveCount(0)
        await expect(page.locator('body')).not.toContainText(/Alt\+Shift|Shift\+D|Admin@AryaShah/i)
        await page.screenshot({ path: `${SHOT_DIR}/05-expired-lock-screen.png` })

        // Main-process guard rejects login & backup/system calls while locked
        const blockedLogin = await page.evaluate(() =>
          window.diamo.command('auth.login', { email: 'admin@gmail.com', password: 'Admin@123' }),
        )
        expect(blockedLogin).toMatchObject({ ok: false })

        // Wrong OS shortcut / partial shortcut must NOT open developer modal
        await page.keyboard.press(WRONG_OS_SHORTCUT)
        await expect(page.locator('.validity-dialog')).toHaveCount(0)

        // Press OS-specific developer shortcut -> Developer Password Popup opens
        await page.keyboard.press(VALID_SHORTCUT)
        const devDlg = page.locator('.validity-dialog')
        await expect(devDlg).toBeVisible()
        await expect(devDlg).toContainText('Developer verification')
        await page.screenshot({ path: `${SHOT_DIR}/06-dev-password-popup.png` })

        // Reject wrong password, accept Admin@AryaShah -> opens Manual Days / Permanent step
        await devDlg.getByLabel('Developer password', { exact: true }).fill('NotThePassword')
        await devDlg.getByRole('button', { name: 'Verify password', exact: true }).click()
        await expect(devDlg.getByRole('alert')).toContainText('Incorrect developer password')

        await devDlg.getByLabel('Developer password', { exact: true }).fill(DEV_PASS)
        await devDlg.getByRole('button', { name: 'Verify password', exact: true }).click()

        await expect(devDlg).toContainText('Extend software validity')
        await devDlg.getByLabel('Validity days').fill('15')
        await expect(devDlg.locator('.validity-preview')).toContainText('18 Jan 2027')
        await page.screenshot({ path: `${SHOT_DIR}/07-extend-manual-days.png` })

        await devDlg.getByRole('button', { name: 'Extend validity', exact: true }).click()
        await expect(devDlg).toHaveCount(0)

        // Software unlocks straight to Login screen cleanly with zero warning banner (15 days left)
        await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
        await expect(page.locator('.banner.warning')).toHaveCount(0)
        await page.screenshot({ path: `${SHOT_DIR}/08-unlocked-after-extend.png` })
        expect(errors).toEqual([])
      } finally {
        await app.close()
      }
    }

    // 5. Clock Rollback Tamper Check (jump clock back 3 days to 2026-12-31)
    {
      const { app, page, errors } = await launchWithDate(dir, '2026-12-31')
      try {
        await expect(
          page.getByRole('heading', { name: 'System date verification required' }),
        ).toBeVisible()
        await expect(page.getByRole('heading', { name: 'Welcome back' })).toHaveCount(0)
        await page.screenshot({ path: `${SHOT_DIR}/09-clock-tamper-lock.png` })
        expect(errors).toEqual([])
      } finally {
        await app.close()
      }
    }

    // 6. Early Extension + Permanent (Valid Forever) inside Settings -> Software validity
    {
      const { app, page, errors } = await launchWithDate(dir, '2027-01-10')
      try {
        await page.getByLabel('Username').fill('admin@gmail.com')
        await page.getByLabel('Password', { exact: true }).fill('Admin@123')
        await page.getByRole('button', { name: 'Sign in', exact: true }).click()

        await page.getByRole('button', { name: 'Settings', exact: true }).click()
        await page.getByRole('tab', { name: 'Software validity', exact: true }).click()
        const panel = page.getByRole('tabpanel', { name: 'Software validity' })
        await expect(panel).toContainText('18 Jan 2027')
        await expect(panel).toContainText('8 days')

        // Press developer shortcut inside Settings -> Software validity
        await page.keyboard.press(VALID_SHORTCUT)
        const devDlg = page.locator('.validity-dialog')
        await expect(devDlg).toBeVisible()
        await devDlg.getByLabel('Developer password', { exact: true }).fill(DEV_PASS)
        await devDlg.getByRole('button', { name: 'Verify password', exact: true }).click()
        await expect(devDlg).toHaveCount(0)

        // Inline extension panel opens right inside Software validity tab!
        await expect(panel.getByRole('heading', { name: 'Extend or upgrade software validity' })).toBeVisible()
        await panel.getByLabel('Validity days').fill('10')
        await expect(panel.locator('.validity-preview')).toContainText('28 Jan 2027')
        await page.screenshot({ path: `${SHOT_DIR}/10-settings-inline-extend.png` })
        await panel.getByRole('button', { name: 'Save extended days', exact: true }).click()

        await expect(panel).toContainText('28 Jan 2027')
        await expect(panel).toContainText('18 days')

        // Re-unlock via shortcut and toggle Permanent forever
        await page.keyboard.press(VALID_SHORTCUT)
        await expect(devDlg).toBeVisible()
        await devDlg.getByLabel('Developer password', { exact: true }).fill(DEV_PASS)
        await devDlg.getByRole('button', { name: 'Verify password', exact: true }).click()

        await panel.getByRole('radio', { name: 'Permanent forever' }).click()
        await expect(panel.locator('.validity-permanent-note')).toBeVisible()
        await panel.getByRole('button', { name: 'Save permanent validity', exact: true }).click()

        await expect(panel.locator('.validity-badge.permanent')).toHaveText('Valid forever')
        await expect(panel).toContainText('Valid forever — no expiry')
        await expect(panel.locator('.validity-inline-box')).toHaveCount(0)
        await page.screenshot({ path: `${SHOT_DIR}/11-settings-valid-forever.png` })

        // Shortcut is permanently disabled once Valid Forever is active!
        await page.keyboard.press(VALID_SHORTCUT)
        await expect(devDlg).toHaveCount(0)
        expect(errors).toEqual([])
      } finally {
        await app.close()
      }
    }

    // 7. Live open-session midnight rollover test: stay signed in on End Date (2027-01-28 23:59:57)
    // until midnight passes -> active Dashboard locks automatically without restarting!
    {
      const liveDir = mkdtempSync(join(tmpdir(), 'diamo-validity-live-'))
      try {
        // Activate 1 day on 2027-01-27 -> End Date = 2027-01-28
        const setupApp = await launchWithDate(liveDir, '2027-01-27T12:00:00')
        try {
          await setupApp.page.getByLabel('Validity days').fill('1')
          await setupApp.page.getByLabel('Developer password', { exact: true }).fill(DEV_PASS)
          await setupApp.page.getByRole('button', { name: 'Activate software', exact: true }).click()
          await expect(setupApp.page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
        } finally {
          await setupApp.app.close()
        }

        // Open on End Date at 23:59:56, sign in quickly, and keep window open across 00:00:00
        const { app, page, errors } = await launchWithDate(liveDir, '2027-01-28T23:59:56')
        try {
          await expect(page.locator('.login-card .banner.warning')).toContainText(
            'Your software will expire after today (28 Jan 2027)',
          )
          await page.getByLabel('Username').fill('admin@gmail.com')
          await page.getByLabel('Password', { exact: true }).fill('Admin@123')
          await page.getByRole('button', { name: 'Sign in', exact: true }).click()
          await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()

          // Without clicking anything or restarting, wait across midnight + 5s monitor tick
          await expect(
            page.getByRole('heading', { name: 'Software validity expired' }),
          ).toBeVisible({ timeout: 15000 })
          await expect(page.getByRole('heading', { name: 'Welcome back' })).toHaveCount(0)
          expect(errors).toEqual([])
        } finally {
          await app.close()
        }
      } finally {
        rmSync(liveDir, { recursive: true, force: true })
      }
    }

    // 8. Permanent survives far future date cleanly (+10 years) without warnings or lock
    {
      const { app, page, errors } = await launchWithDate(dir, '2036-12-31')
      try {
        await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible()
        await expect(page.locator('.banner.warning')).toHaveCount(0)
        expect(errors).toEqual([])
      } finally {
        await app.close()
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
