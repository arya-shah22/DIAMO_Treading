import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { addDays, days } from '../../shared/math'
import type { SoftwareValidityInfo, ValidityStateKind } from '../../shared/contracts'
import { verifySecret } from './crypto'
import { RecoveryService, type SafeStorageAdapter } from './recovery'

/**
 * Argon2id verifier for the master developer unlock password.
 * Never store the plaintext secret anywhere in source or application bundles.
 */
const DEVELOPER_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,t=3,p=1$7awFZqK9q4eIi21bVvHGUQ$vcRNnu2kg15GASvh1gMOBUzOAGTt++Et8+BMNCZv0+A'

const LICENSE_SECRET_SALT = 'DIAMO_TREADING_VALIDITY_HMAC_V1_9f2a7c4d'
const WARNING_WINDOW_DAYS = 5
const MAX_CLOCK_ROLLBACK_MS = 24 * 60 * 60 * 1000
const WATERMARK_PERSIST_INTERVAL_MS = 60 * 1000
const MAX_DEV_FAILURES = 5
const DEV_COOLDOWN_MS = 30 * 1000
const UNLOCK_TOKEN_TTL_MS = 5 * 60 * 1000

interface ValidityRecord {
  v: 1
  deviceId: string
  mode: 'trial' | 'permanent'
  startDate: string
  endDate: string | null
  lastSeenDate: string
  lastSeenMs: number
}

interface EncryptedEnvelope {
  v: 1
  enc: boolean
  payload: string
  hmac: string
}

interface GuardRecord {
  failures: number
  cooldownUntilMs: number
}

export interface ValidityOptions {
  dataPath: string
  safeStorage?: SafeStorageAdapter
  machineUuidProvider?: () => string | null
  nowProvider?: () => Date
}

function isIsoDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const parsed = new Date(`${value}T00:00:00Z`)
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value
}

export function formatLocalDate(now: Date): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function formatFriendlyDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d))
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(dt)
}

function sha256Hex(value: string): string {
  return createHmac('sha256', LICENSE_SECRET_SALT).update(value, 'utf8').digest('hex')
}

export class SoftwareValidityService {
  private recovery: RecoveryService
  private activeToken?: { token: string; expiresAtMs: number }

  constructor(private options: ValidityOptions) {
    this.recovery = new RecoveryService({
      dataPath: options.dataPath,
      safeStorage: options.safeStorage,
      machineUuidProvider: options.machineUuidProvider,
    })
  }

  get licensePath(): string {
    return join(this.options.dataPath, '.diamo-license')
  }

  get guardPath(): string {
    return join(this.options.dataPath, '.diamo-license-guard')
  }

  private now(): Date {
    const raw = this.options.nowProvider ? this.options.nowProvider() : new Date()
    return Number.isFinite(raw.getTime()) ? raw : new Date()
  }

  /**
   * Resolves hardware identity using the same OS UUID sources as RecoveryService,
   * falling back to an OS/platform identifier only when UUID tools are unavailable.
   */
  private getDeviceId(): string {
    const hw = this.recovery.getDeviceId()
    if (hw) return hw
    return sha256Hex(`fallback:${process.platform}:${process.arch}`)
  }

  private signEnvelope(deviceId: string, payload: string, enc: boolean): string {
    return createHmac('sha256', `${LICENSE_SECRET_SALT}:${deviceId}`)
      .update(`${enc ? '1' : '0'}:${payload}`, 'utf8')
      .digest('hex')
  }

  private verifyHmac(expectedHex: string, actualHex: string): boolean {
    const a = Buffer.from(expectedHex, 'utf8')
    const b = Buffer.from(actualHex, 'utf8')
    return a.length === b.length && timingSafeEqual(a, b)
  }

  private encodeRecord(deviceId: string, data: unknown): Buffer {
    const json = JSON.stringify(data)
    const canEncrypt = this.recovery.isEncryptionAvailable() && Boolean(this.options.safeStorage)
    const payload = canEncrypt
      ? this.options.safeStorage!.encryptString(json).toString('base64')
      : Buffer.from(json, 'utf8').toString('base64')
    const envelope: EncryptedEnvelope = {
      v: 1,
      enc: canEncrypt,
      payload,
      hmac: this.signEnvelope(deviceId, payload, canEncrypt),
    }
    return Buffer.from(JSON.stringify(envelope), 'utf8')
  }

  private decodeRecord<T>(
    filePath: string,
    expectedDeviceId: string,
  ): { state: 'missing' } | { state: 'corrupted' } | { state: 'ok'; data: T } {
    if (!existsSync(filePath)) return { state: 'missing' }
    try {
      const raw = readFileSync(filePath, 'utf8')
      const envelope = JSON.parse(raw) as Partial<EncryptedEnvelope>
      if (
        !envelope ||
        envelope.v !== 1 ||
        typeof envelope.enc !== 'boolean' ||
        typeof envelope.payload !== 'string' ||
        typeof envelope.hmac !== 'string'
      ) {
        return { state: 'corrupted' }
      }
      const expectedMac = this.signEnvelope(expectedDeviceId, envelope.payload, envelope.enc)
      if (!this.verifyHmac(expectedMac, envelope.hmac)) {
        return { state: 'corrupted' }
      }
      let jsonText: string
      if (envelope.enc) {
        if (!this.recovery.isEncryptionAvailable() || !this.options.safeStorage) {
          return { state: 'corrupted' }
        }
        jsonText = this.options.safeStorage.decryptString(Buffer.from(envelope.payload, 'base64'))
      } else {
        jsonText = Buffer.from(envelope.payload, 'base64').toString('utf8')
      }
      return { state: 'ok', data: JSON.parse(jsonText) as T }
    } catch {
      return { state: 'corrupted' }
    }
  }

  /**
   * Reads without strict current-device MAC first so copied-machine records can
   * distinguish between device mismatch and byte corruption.
   */
  private readLicenseRaw():
    | { state: 'missing' }
    | { state: 'corrupted' }
    | { state: 'device_mismatch' }
    | { state: 'ok'; record: ValidityRecord } {
    if (!existsSync(this.licensePath)) return { state: 'missing' }
    const deviceId = this.getDeviceId()
    const direct = this.decodeRecord<ValidityRecord>(this.licensePath, deviceId)
    if (direct.state === 'ok') {
      const r = direct.data
      if (
        !r ||
        r.v !== 1 ||
        typeof r.deviceId !== 'string' ||
        (r.mode !== 'trial' && r.mode !== 'permanent') ||
        !isIsoDate(r.startDate) ||
        (r.mode === 'trial' ? !isIsoDate(r.endDate) : r.endDate !== null) ||
        !isIsoDate(r.lastSeenDate) ||
        typeof r.lastSeenMs !== 'number' ||
        !Number.isFinite(r.lastSeenMs)
      ) {
        return { state: 'corrupted' }
      }
      if (r.deviceId !== deviceId) return { state: 'device_mismatch' }
      return { state: 'ok', record: r }
    }
    try {
      const env = JSON.parse(readFileSync(this.licensePath, 'utf8')) as Partial<EncryptedEnvelope>
      if (env && env.v === 1 && typeof env.payload === 'string' && typeof env.enc === 'boolean') {
        if (!env.enc) {
          const parsed = JSON.parse(
            Buffer.from(env.payload, 'base64').toString('utf8'),
          ) as Partial<ValidityRecord>
          if (parsed?.deviceId && typeof parsed.deviceId === 'string' && parsed.deviceId !== deviceId) {
            const altMac = this.signEnvelope(parsed.deviceId, env.payload, false)
            if (typeof env.hmac === 'string' && this.verifyHmac(altMac, env.hmac)) {
              return { state: 'device_mismatch' }
            }
          }
        } else if (this.recovery.isEncryptionAvailable() && this.options.safeStorage) {
          const decrypted = this.options.safeStorage.decryptString(
            Buffer.from(env.payload, 'base64'),
          )
          const parsed = JSON.parse(decrypted) as Partial<ValidityRecord>
          if (parsed?.deviceId && typeof parsed.deviceId === 'string' && parsed.deviceId !== deviceId) {
            const altMac = this.signEnvelope(parsed.deviceId, env.payload, true)
            if (typeof env.hmac === 'string' && this.verifyHmac(altMac, env.hmac)) {
              return { state: 'device_mismatch' }
            }
          }
        }
      }
    } catch {
      // Fall through to corrupted
    }
    return { state: 'corrupted' }
  }

  private writeLicense(record: ValidityRecord): void {
    this.recovery.writeHiddenAtomic(this.licensePath, this.encodeRecord(record.deviceId, record))
  }

  private readGuard(nowMs: number): { failures: number; cooldownUntilMs: number; cooldownSeconds: number } {
    const deviceId = this.getDeviceId()
    const res = this.decodeRecord<GuardRecord>(this.guardPath, deviceId)
    if (res.state !== 'ok') {
      return { failures: 0, cooldownUntilMs: 0, cooldownSeconds: 0 }
    }
    const failures = Number.isInteger(res.data.failures) ? Math.max(0, res.data.failures) : 0
    const cooldownUntilMs = Number.isFinite(res.data.cooldownUntilMs) ? res.data.cooldownUntilMs : 0
    const cooldownSeconds =
      cooldownUntilMs > nowMs ? Math.ceil((cooldownUntilMs - nowMs) / 1000) : 0
    return { failures, cooldownUntilMs, cooldownSeconds }
  }

  private writeGuard(record: GuardRecord): void {
    const deviceId = this.getDeviceId()
    this.recovery.writeHiddenAtomic(this.guardPath, this.encodeRecord(deviceId, record))
  }

  private clearGuard(): void {
    rmSync(this.guardPath, { force: true })
  }

  private makeInfo(
    status: ValidityStateKind,
    currentDate: string,
    fields: Omit<SoftwareValidityInfo, 'status' | 'platform' | 'currentDate'>,
  ): SoftwareValidityInfo {
    return {
      status,
      platform: process.platform,
      currentDate,
      ...fields,
    }
  }

  evaluate(persistWatermark = true): SoftwareValidityInfo {
    const now = this.now()
    const nowDate = formatLocalDate(now)
    const nowMs = now.getTime()
    const guard = this.readGuard(nowMs)
    const raw = this.readLicenseRaw()

    if (raw.state === 'missing') {
      return this.makeInfo('uninitialized', nowDate, {
        locked: true,
        permanent: false,
        startDate: null,
        endDate: null,
        daysRemaining: null,
        shortcutEnabled: false,
        lockReason: 'Software validity setup is required before using the application.',
        warningMessage: null,
        cooldownSeconds: guard.cooldownSeconds,
      })
    }

    if (raw.state === 'device_mismatch') {
      return this.makeInfo('device_mismatch', nowDate, {
        locked: true,
        permanent: false,
        startDate: null,
        endDate: null,
        daysRemaining: null,
        shortcutEnabled: true,
        lockReason:
          'This software license is not registered for this computer. Please contact your developer to activate access.',
        warningMessage: null,
        cooldownSeconds: guard.cooldownSeconds,
      })
    }

    if (raw.state === 'corrupted') {
      return this.makeInfo('corrupted', nowDate, {
        locked: true,
        permanent: false,
        startDate: null,
        endDate: null,
        daysRemaining: null,
        shortcutEnabled: true,
        lockReason:
          'Software validity information could not be verified. Please contact your developer to restore access.',
        warningMessage: null,
        cooldownSeconds: guard.cooldownSeconds,
      })
    }

    const record = raw.record
    if (record.mode === 'permanent') {
      return this.makeInfo('permanent', nowDate, {
        locked: false,
        permanent: true,
        startDate: record.startDate,
        endDate: null,
        daysRemaining: null,
        shortcutEnabled: false,
        lockReason: null,
        warningMessage: null,
        cooldownSeconds: 0,
      })
    }

    const endDate = record.endDate!
    const dateRollbackDays = days(nowDate, record.lastSeenDate)
    if (nowMs < record.lastSeenMs - MAX_CLOCK_ROLLBACK_MS || dateRollbackDays > 1) {
      return this.makeInfo('clock_tampered', nowDate, {
        locked: true,
        permanent: false,
        startDate: record.startDate,
        endDate,
        daysRemaining: days(nowDate, endDate),
        shortcutEnabled: true,
        lockReason:
          'System date appears to have been moved backward. Restore the accurate computer date or contact your developer to continue.',
        warningMessage: null,
        cooldownSeconds: guard.cooldownSeconds,
      })
    }

    if (
      persistWatermark &&
      (nowMs - record.lastSeenMs >= WATERMARK_PERSIST_INTERVAL_MS || nowDate > record.lastSeenDate)
    ) {
      const updated: ValidityRecord = {
        ...record,
        lastSeenMs: Math.max(record.lastSeenMs, nowMs),
        lastSeenDate: nowDate > record.lastSeenDate ? nowDate : record.lastSeenDate,
      }
      this.writeLicense(updated)
    }

    const remaining = days(nowDate, endDate)
    if (remaining < 0) {
      return this.makeInfo('expired', nowDate, {
        locked: true,
        permanent: false,
        startDate: record.startDate,
        endDate,
        daysRemaining: remaining,
        shortcutEnabled: true,
        lockReason:
          'Your software validity has expired. Please tell your developer to extend your software working.',
        warningMessage: null,
        cooldownSeconds: guard.cooldownSeconds,
      })
    }

    if (remaining <= WARNING_WINDOW_DAYS) {
      const friendlyEnd = formatFriendlyDate(endDate)
      const warningMessage =
        remaining === 0
          ? `Your software will expire after today (${friendlyEnd}). Please contact your developer to extend access.`
          : `Your software will expire on ${friendlyEnd} (${remaining} day${remaining === 1 ? '' : 's'} remaining). Please contact your developer to extend access.`
      return this.makeInfo('expiring_soon', nowDate, {
        locked: false,
        permanent: false,
        startDate: record.startDate,
        endDate,
        daysRemaining: remaining,
        shortcutEnabled: true,
        lockReason: null,
        warningMessage,
        cooldownSeconds: guard.cooldownSeconds,
      })
    }

    return this.makeInfo('active', nowDate, {
      locked: false,
      permanent: false,
      startDate: record.startDate,
      endDate,
      daysRemaining: remaining,
      shortcutEnabled: true,
      lockReason: null,
      warningMessage: null,
      cooldownSeconds: guard.cooldownSeconds,
    })
  }

  private async verifyDeveloperPassword(password: string): Promise<void> {
    const nowMs = this.now().getTime()
    const guard = this.readGuard(nowMs)
    if (guard.cooldownSeconds > 0) {
      throw Error(
        `Too many incorrect developer password attempts. Wait ${guard.cooldownSeconds}s and try again.`,
      )
    }
    const ok = await verifySecret(DEVELOPER_PASSWORD_HASH, password)
    if (!ok) {
      const nextFailures = guard.failures + 1
      if (nextFailures >= MAX_DEV_FAILURES) {
        this.writeGuard({ failures: 0, cooldownUntilMs: nowMs + DEV_COOLDOWN_MS })
        throw Error('Too many incorrect developer password attempts. Wait 30s and try again.')
      }
      this.writeGuard({ failures: nextFailures, cooldownUntilMs: 0 })
      const left = MAX_DEV_FAILURES - nextFailures
      throw Error(
        `Incorrect developer password (${left} attempt${left === 1 ? '' : 's'} remaining)`,
      )
    }
    this.clearGuard()
  }

  async activate(input: {
    password: string
    mode: 'trial' | 'permanent'
    days?: number
  }): Promise<SoftwareValidityInfo> {
    const current = this.evaluate(false)
    if (current.permanent) {
      throw Error('Software is already licensed permanently')
    }
    if (
      current.status !== 'uninitialized' &&
      current.status !== 'corrupted' &&
      current.status !== 'device_mismatch'
    ) {
      throw Error('Software validity is already active on this computer')
    }
    await this.verifyDeveloperPassword(input.password)
    if (input.mode === 'trial' && (!input.days || input.days < 1 || input.days > 3650)) {
      throw Error('Enter a valid number of days between 1 and 3650')
    }

    const now = this.now()
    const nowDate = formatLocalDate(now)
    const nowMs = now.getTime()
    const record: ValidityRecord = {
      v: 1,
      deviceId: this.getDeviceId(),
      mode: input.mode,
      startDate: nowDate,
      endDate: input.mode === 'permanent' ? null : addDays(nowDate, input.days!),
      lastSeenDate: nowDate,
      lastSeenMs: nowMs,
    }
    this.writeLicense(record)
    this.activeToken = undefined
    return this.evaluate(false)
  }

  async verifyDeveloper(password: string): Promise<{ unlockToken: string }> {
    const current = this.evaluate(false)
    if (current.permanent) {
      throw Error('Permanent license is already active')
    }
    if (current.status === 'uninitialized') {
      throw Error('Complete first-time validity setup first')
    }
    await this.verifyDeveloperPassword(password)
    const token = randomBytes(24).toString('hex')
    this.activeToken = {
      token,
      expiresAtMs: this.now().getTime() + UNLOCK_TOKEN_TTL_MS,
    }
    return { unlockToken: token }
  }

  extend(input: {
    unlockToken: string
    mode: 'trial' | 'permanent'
    days?: number
  }): SoftwareValidityInfo {
    const current = this.evaluate(false)
    if (current.permanent) {
      throw Error('Permanent license is already active')
    }
    if (current.status === 'uninitialized') {
      throw Error('Complete first-time validity setup first')
    }
    const now = this.now()
    const nowDate = formatLocalDate(now)
    const nowMs = now.getTime()

    const pending = this.activeToken
    if (!pending || pending.expiresAtMs < nowMs) {
      this.activeToken = undefined
      throw Error('Developer verification expired. Enter the developer password again.')
    }
    const a = Buffer.from(pending.token, 'utf8')
    const b = Buffer.from(input.unlockToken, 'utf8')
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      throw Error('Invalid developer verification session')
    }
    if (input.mode === 'trial' && (!input.days || input.days < 1 || input.days > 3650)) {
      throw Error('Enter a valid number of days between 1 and 3650')
    }
    this.activeToken = undefined

    const raw = this.readLicenseRaw()
    const existing = raw.state === 'ok' ? raw.record : null
    const canExtendAdditively =
      existing !== null &&
      existing.mode === 'trial' &&
      existing.endDate !== null &&
      existing.endDate >= nowDate &&
      current.status !== 'clock_tampered'

    const startDate =
      input.mode === 'permanent'
        ? (existing && current.status !== 'clock_tampered' ? existing.startDate : nowDate)
        : canExtendAdditively
          ? existing!.startDate
          : nowDate
    const endDate =
      input.mode === 'permanent'
        ? null
        : canExtendAdditively
          ? addDays(existing!.endDate!, input.days!)
          : addDays(nowDate, input.days!)

    const updated: ValidityRecord = {
      v: 1,
      deviceId: this.getDeviceId(),
      mode: input.mode,
      startDate,
      endDate,
      lastSeenDate: nowDate,
      lastSeenMs: nowMs,
    }
    this.writeLicense(updated)
    return this.evaluate(false)
  }
}
