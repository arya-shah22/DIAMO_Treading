import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { ApplicationService } from '../src/main/services/application'
import type { SafeStorageAdapter } from '../src/main/services/recovery'

const DEV_PASS = 'Admin@AryaShah'

const mockSafeStorage: SafeStorageAdapter = {
  isEncryptionAvailable: () => true,
  encryptString: (plain) => Buffer.from('ENC:' + Buffer.from(plain, 'utf8').toString('base64')),
  decryptString: (buf) => {
    const s = buf.toString('utf8')
    if (!s.startsWith('ENC:')) throw Error('Decrypt failed')
    return Buffer.from(s.slice(4), 'base64').toString('utf8')
  },
}

describe('Software validity, trial locking, clock tamper guard, and permanent licensing', () => {
  let dir: string

  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), 'diamo-validity-test-'))
  })

  afterEach(() => {
    rmSync(dir, { recursive: true, force: true })
  })

  it('locks uninitialized apps across state(), auth, company commands, and backups until activated', async () => {
    let clock = new Date('2026-12-03T10:00:00')
    const app = new ApplicationService(dir, {
      safeStorage: mockSafeStorage,
      machineUuidProvider: () => 'PC-UUID-001',
      nowProvider: () => clock,
    })

    const initialState = app.state() as any
    expect(initialState.authenticated).toBe(false)
    expect(initialState.recoveryStatus).toBeUndefined()
    expect(initialState.validity).toMatchObject({
      status: 'uninitialized',
      locked: true,
      permanent: false,
      currentDate: '2026-12-03',
      startDate: null,
      endDate: null,
      daysRemaining: null,
      shortcutEnabled: false,
    })

    await expect(
      app.execute('auth.login', { email: 'admin@gmail.com', password: 'Admin@123' }),
    ).rejects.toThrow('Software validity setup is required')
    await expect(app.execute('auth.recoveryStatus', {})).rejects.toThrow(
      'Software validity setup is required',
    )
    await expect(
      app.execute('companies.create', { name: 'Co', date: '2026-04-01' }),
    ).rejects.toThrow('Software validity setup is required')
    await expect(app.backup(join(dir, 'bk'))).rejects.toThrow('Software validity setup is required')

    // Rejects invalid days inputs and wrong password
    await expect(
      app.execute('validity.activate', { password: DEV_PASS, mode: 'trial', days: 0 }),
    ).rejects.toThrow()
    await expect(
      app.execute('validity.activate', { password: DEV_PASS, mode: 'trial', days: 3651 }),
    ).rejects.toThrow()
    await expect(
      app.execute('validity.activate', { password: DEV_PASS, mode: 'trial' }),
    ).rejects.toThrow()
    await expect(
      app.execute('validity.activate', { password: 'WrongPassword', mode: 'trial', days: 30 }),
    ).rejects.toThrow('Incorrect developer password (4 attempts remaining)')

    // Successful 30-day activation stores encrypted record with zero plaintext password
    const active = (await app.execute('validity.activate', {
      password: DEV_PASS,
      mode: 'trial',
      days: 30,
    })) as any
    expect(active).toMatchObject({
      status: 'active',
      locked: false,
      permanent: false,
      startDate: '2026-12-03',
      endDate: '2027-01-02',
      daysRemaining: 30,
      shortcutEnabled: true,
      warningMessage: null,
    })

    const licenseRaw = readFileSync(join(dir, '.diamo-license'), 'utf8')
    expect(licenseRaw).not.toContain(DEV_PASS)
    expect(licenseRaw).not.toContain('2027-01-02') // safeStorage encrypted payload

    // Cannot call initial activate again once active
    await expect(
      app.execute('validity.activate', { password: DEV_PASS, mode: 'trial', days: 10 }),
    ).rejects.toThrow('already active')

    // Login works immediately after activation
    await app.execute('auth.login', { email: 'admin@gmail.com', password: 'Admin@123' })
    expect((app.state() as any).authenticated).toBe(true)
    clock = new Date('2026-12-03T10:05:00')
    expect(((app.state() as any).validity as any).status).toBe('active')
    app.close()
  })

  it('enforces exact 5-day reminder boundary, inclusive endDate, midnight expiry session drop, and cooldown', async () => {
    let clock = new Date('2026-12-03T11:00:00')
    const makeApp = () =>
      new ApplicationService(dir, {
        safeStorage: mockSafeStorage,
        machineUuidProvider: () => 'PC-UUID-002',
        nowProvider: () => clock,
      })

    let app = makeApp()

    // 5 wrong attempts trigger persistent 30s cooldown across restarts
    for (let i = 1; i <= 4; i++) {
      await expect(
        app.execute('validity.activate', { password: 'bad', mode: 'trial', days: 30 }),
      ).rejects.toThrow(`${5 - i} attempt`)
    }
    await expect(
      app.execute('validity.activate', { password: 'bad', mode: 'trial', days: 30 }),
    ).rejects.toThrow('Wait 30s')
    app.close()

    // Even after restart and with the correct password, cooldown still applies
    clock = new Date('2026-12-03T11:00:10')
    app = makeApp()
    await expect(
      app.execute('validity.activate', { password: DEV_PASS, mode: 'trial', days: 30 }),
    ).rejects.toThrow('Wait 20s')

    // Advance past 30s cooldown -> succeeds
    clock = new Date('2026-12-03T11:00:31')
    await app.execute('validity.activate', { password: DEV_PASS, mode: 'trial', days: 30 })
    await app.execute('auth.login', { email: 'admin@gmail.com', password: 'Admin@123' })

    // 6 days before endDate (2026-12-27) -> active with NO warning
    clock = new Date('2026-12-27T09:00:00')
    let st = app.state() as any
    expect(st.validity).toMatchObject({
      status: 'active',
      daysRemaining: 6,
      warningMessage: null,
      locked: false,
    })

    // 5 days before endDate (2026-12-28) -> expiring_soon warning starts
    clock = new Date('2026-12-28T09:00:00')
    st = app.state() as any
    expect(st.validity).toMatchObject({
      status: 'expiring_soon',
      daysRemaining: 5,
      locked: false,
    })
    expect(st.validity.warningMessage).toContain('02 Jan 2027')
    expect(st.validity.warningMessage).toContain('5 days remaining')

    // On inclusive last day (2027-01-02) -> still works!
    clock = new Date('2027-01-02T23:55:00')
    st = app.state() as any
    expect(st.validity).toMatchObject({
      status: 'expiring_soon',
      daysRemaining: 0,
      locked: false,
    })
    expect(st.validity.warningMessage).toContain('after today')

    // Cross midnight into 2027-01-03 -> locked & open session forcibly dropped
    clock = new Date('2027-01-03T00:01:00')
    await expect(
      app.execute('companies.create', { name: 'Blocked Co', date: '2026-04-01' }),
    ).rejects.toThrow('expired')
    expect(app.authenticated).toBe(false)

    st = app.state() as any
    expect(st).toMatchObject({
      authenticated: false,
      validity: {
        status: 'expired',
        locked: true,
        shortcutEnabled: true,
        daysRemaining: -1,
      },
    })
    app.close()
  })

  it('supports single-use unlock tokens, additive vs expired extensions, and permanent lock-in', async () => {
    let clock = new Date('2026-12-03T12:00:00')
    const app = new ApplicationService(dir, {
      machineUuidProvider: () => 'PC-UUID-003', // exercises HMAC-only storage without safeStorage too
      nowProvider: () => clock,
    })

    // First-time 1-day activation: immediately shows expiring_soon (1 <= 5)
    const init = (await app.execute('validity.activate', {
      password: DEV_PASS,
      mode: 'trial',
      days: 1,
    })) as any
    expect(init).toMatchObject({
      status: 'expiring_soon',
      endDate: '2026-12-04',
      daysRemaining: 1,
    })

    // Early extend while active (on 2026-12-04): adds +10 days onto existing endDate (2026-12-04 -> 2026-12-14)
    clock = new Date('2026-12-04T15:00:00')
    await expect(
      app.execute('validity.extend', { unlockToken: 'forged-token-1234567890', mode: 'trial', days: 10 }),
    ).rejects.toThrow()

    const { unlockToken: tok1 } = (await app.execute('validity.verifyDeveloper', {
      password: DEV_PASS,
    })) as any
    const extActive = (await app.execute('validity.extend', {
      unlockToken: tok1,
      mode: 'trial',
      days: 10,
    })) as any
    expect(extActive).toMatchObject({
      status: 'active',
      startDate: '2026-12-03',
      endDate: '2026-12-14',
      daysRemaining: 10,
    })
    // Token is strictly single-use
    await expect(
      app.execute('validity.extend', { unlockToken: tok1, mode: 'trial', days: 5 }),
    ).rejects.toThrow('verification expired')

    // Jump past expiry (2026-12-20): expired extension counts from today (2026-12-20 + 7 = 2026-12-27)
    clock = new Date('2026-12-20T10:00:00')
    expect((app.state() as any).validity.locked).toBe(true)
    const { unlockToken: tok2 } = (await app.execute('validity.verifyDeveloper', {
      password: DEV_PASS,
    })) as any
    const extExpired = (await app.execute('validity.extend', {
      unlockToken: tok2,
      mode: 'trial',
      days: 7,
    })) as any
    expect(extExpired).toMatchObject({
      status: 'active',
      startDate: '2026-12-20',
      endDate: '2026-12-27',
      daysRemaining: 7,
    })

    // Token expires after 5 minutes if unused
    const { unlockToken: tokExpired } = (await app.execute('validity.verifyDeveloper', {
      password: DEV_PASS,
    })) as any
    clock = new Date('2026-12-20T10:06:00')
    await expect(
      app.execute('validity.extend', { unlockToken: tokExpired, mode: 'trial', days: 5 }),
    ).rejects.toThrow('expired')

    // Upgrade to Permanent -> valid forever, shortcut disabled, survives +10 years & rejects future verify/extend
    const { unlockToken: tokPerm } = (await app.execute('validity.verifyDeveloper', {
      password: DEV_PASS,
    })) as any
    const perm = (await app.execute('validity.extend', {
      unlockToken: tokPerm,
      mode: 'permanent',
    })) as any
    expect(perm).toMatchObject({
      status: 'permanent',
      locked: false,
      permanent: true,
      endDate: null,
      daysRemaining: null,
      shortcutEnabled: false,
      warningMessage: null,
    })

    clock = new Date('2036-12-31T23:59:00')
    expect((app.state() as any).validity.status).toBe('permanent')
    await expect(
      app.execute('validity.verifyDeveloper', { password: DEV_PASS }),
    ).rejects.toThrow('Permanent license is already active')
    await expect(
      app.execute('validity.activate', { password: DEV_PASS, mode: 'trial', days: 30 }),
    ).rejects.toThrow('already licensed permanently')
    app.close()
  })

  it('defends against clock rollback, file corruption, hardware moves, and .diamo backup rollbacks', async () => {
    let clock = new Date('2026-12-03T10:00:00')
    let hwId = 'PC-HW-A'
    const app = new ApplicationService(dir, {
      safeStorage: mockSafeStorage,
      machineUuidProvider: () => hwId,
      nowProvider: () => clock,
    })

    await app.execute('validity.activate', { password: DEV_PASS, mode: 'trial', days: 10 })
    await app.execute('auth.login', { email: 'admin@gmail.com', password: 'Admin@123' })
    await app.execute('companies.create', { name: 'Safe Co', date: '2026-04-01' })
    const earlyBackup = await app.backup(join(dir, 'backups'))

    // Advance clock to Day 6 (2026-12-09) so watermark updates
    clock = new Date('2026-12-09T14:00:00')
    expect((app.state() as any).validity.status).toBe('expiring_soon')

    // Minor <24h timezone adjustment is allowed cleanly
    clock = new Date('2026-12-09T02:00:00')
    expect((app.state() as any).validity.locked).toBe(false)

    // Rollback >24 hours (back to 2026-12-05) -> clock_tampered locks session immediately
    clock = new Date('2026-12-05T10:00:00')
    const tamperedState = app.state() as any
    expect(tamperedState.authenticated).toBe(false)
    expect(tamperedState.validity).toMatchObject({
      status: 'clock_tampered',
      locked: true,
      shortcutEnabled: true,
    })

    // Restoring the accurate clock heals cleanly if still within validity
    clock = new Date('2026-12-09T15:00:00')
    expect((app.state() as any).validity.locked).toBe(false)

    // Advance past expiry (2026-12-15) -> restoring Day 1 .diamo backup cannot run while locked
    clock = new Date('2026-12-15T10:00:00')
    expect((app.state() as any).validity.status).toBe('expired')
    await expect(app.restore(earlyBackup)).rejects.toThrow('expired')

    // Developer upgrades to Permanent -> full .diamo restore still preserves Permanent license!
    const { unlockToken } = (await app.execute('validity.verifyDeveloper', {
      password: DEV_PASS,
    })) as any
    await app.execute('validity.extend', { unlockToken, mode: 'permanent' })
    await app.execute('auth.login', { email: 'admin@gmail.com', password: 'Admin@123' })
    await app.restore(earlyBackup)
    expect((app.state() as any).validity).toMatchObject({
      status: 'permanent',
      locked: false,
      permanent: true,
    })

    // Copying files to another PC UUID locks cleanly until developer activates that PC
    hwId = 'PC-HW-B'
    expect((app.state() as any).validity).toMatchObject({
      status: 'device_mismatch',
      locked: true,
      shortcutEnabled: true,
    })
    await app.execute('validity.activate', { password: DEV_PASS, mode: 'trial', days: 5 })
    expect((app.state() as any).validity.status).toBe('expiring_soon')

    // Corrupting .diamo-license triggers corrupted lock -> recoverable by developer
    writeFileSync(join(dir, '.diamo-license'), '{"v":1,"enc":false,"payload":"tamper","hmac":"bad"}')
    expect((app.state() as any).validity).toMatchObject({
      status: 'corrupted',
      locked: true,
      shortcutEnabled: true,
    })
    await app.execute('validity.activate', { password: DEV_PASS, mode: 'permanent' })
    expect((app.state() as any).validity.status).toBe('permanent')
    app.close()
  })
})
