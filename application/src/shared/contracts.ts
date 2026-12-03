import { z } from 'zod'
export const date = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((v) => {
    const d = new Date(v + 'T00:00:00Z')
    return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v
  }, 'Enter a valid calendar date')
export const decimal = z
  .string()
  .regex(/^\d+(\.\d{1,8})?$/, 'Use a nonnegative decimal, up to 8 decimal places')
  .refine((v) => Number(v) <= 1e10, 'Amount exceeds supported limit')
export const amount = z.number().int().min(0).max(1e13)
export const id = z.number().int().positive()
export const text = z.string().trim().min(1).max(250)
export const upperText = text.transform((v) => v.toUpperCase())
const optionalText = z.string().max(2000).default('')
const upperOptionalText = optionalText.transform((v) => v.toUpperCase())
const shortField = z.string().trim().max(120).default('')
const upperShortField = shortField.transform((v) => v.toUpperCase())
const optionalDecimal = z
  .string()
  .trim()
  .refine(
    (v) => v === '' || (/^\d+(\.\d{1,8})?$/.test(v) && Number(v) <= 1e10),
    'Use a nonnegative decimal, up to 8 decimal places',
  )
  .default('')
export const stoneSpecs = z.object({
  srNo: upperShortField,
  availability: z.enum(['available', 'hold']).default('available'),
  unbilled: z.boolean().default(false),
  shape: upperShortField,
  color: upperShortField,
  fancyColor: upperShortField,
  colorIntensity: upperShortField,
  colorOvertone: upperShortField,
  clarity: upperShortField,
  cut: upperShortField,
  polish: upperShortField,
  symmetry: upperShortField,
  ratio: optionalDecimal,
  lengthMm: optionalDecimal,
  widthMm: optionalDecimal,
  heightMm: optionalDecimal,
  depthPct: optionalDecimal,
  tablePct: optionalDecimal,
  fluorescence: upperShortField,
  lab: upperShortField,
  reportNumber: upperShortField,
  growth: z.enum(['', 'CVD', 'HPHT']).default(''),
  priceCurrency: z.enum(['INR', 'USD']).default('INR'),
  exchangeRate: optionalDecimal,
  rateUsd: optionalDecimal,
  totalUsd: optionalDecimal,
  rateInr: optionalDecimal,
  totalInr: optionalDecimal,
})
const line = z.object({
  qualityId: id,
  carats: amount.refine((v) => v > 0),
  rate: decimal,
  less: decimal.default('0').refine((v) => Number(v) <= 100),
  lots: z.array(z.object({ lotId: id, carats: amount.refine((v) => v > 0) })).default([]),
  priceCurrency: z.enum(['INR', 'USD']).optional(),
  exchangeRate: optionalDecimal,
  rateUsd: optionalDecimal,
  totalUsd: optionalDecimal,
  stone: stoneSpecs.optional(),
})
const brokerage = z.object({
  brokerId: id,
  itemIndex: z.number().int().min(0).nullable(),
  mode: z.enum(['fixed', 'percent']),
  value: decimal,
})
export const saleExpense = z
  .object({
    description: upperText,
    amount: amount.refine((v) => v > 0),
    clientEffect: z.enum(['add', 'reduce', 'none']),
    paidMode: z.enum(['none', 'separate']).default('none'),
    accountId: id.nullable().default(null),
  })
  .superRefine((v, ctx) => {
    if (v.clientEffect === 'none' && v.paidMode !== 'separate') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Seller-borne sale expenses must select a Cash or Bank account',
        path: ['paidMode'],
      })
    }
    if (v.clientEffect === 'reduce' && v.paidMode === 'separate') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Client-deducted expenses cannot also record a separate Cash/Bank payout',
        path: ['paidMode'],
      })
    }
    if (v.paidMode === 'separate' && !v.accountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Select a Cash or Bank account for separately paid sale expenses',
        path: ['accountId'],
      })
    }
  })
export const trade = z.object({
  date,
  partyId: id,
  dueDays: z.number().int().min(0).max(36500),
  slipNo: upperShortField,
  remarks: upperOptionalText,
  lines: z.array(line).min(1).max(200),
  expenses: z
    .array(
      z.object({
        description: upperText,
        amount: amount.refine((v) => v > 0),
        mode: z.enum(['supplier', 'separate']),
        accountId: id.nullable(),
      }),
    )
    .default([]),
  saleExpenses: z.array(saleExpense).default([]),
  brokerages: z.array(brokerage).default([]),
  adjustments: z
    .array(z.object({ description: upperText, amount: z.number().int().min(-1e13).max(1e13) }))
    .default([]),
  confirmNegative: z.boolean().default(false),
})
export const payment = z
  .object({
    date,
    partyId: id,
    direction: z.enum(['pay', 'receive']),
    accountId: id.nullable().optional(),
    amount,
    mode: z
      .string()
      .trim()
      .max(500)
      .transform((s) => (s ? s.toLocaleUpperCase('en-IN') : 'DISCOUNT ADJUSTMENT')),
    reference: upperOptionalText,
    remarks: upperOptionalText,
    automatic: z.boolean().default(true),
    allocations: z
      .array(
        z.object({
          itemId: id,
          amount,
          discount: amount.default(0),
        }),
      )
      .default([]),
    confirmNegative: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    const discountTotal = v.allocations.reduce((s, a) => s + (a.discount ?? 0), 0)
    if (v.amount <= 0 && discountTotal <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter a positive payment amount or discount',
        path: ['amount'],
      })
    }
    if (v.amount > 0 && !v.accountId) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Select a cash or bank account',
        path: ['accountId'],
      })
    }
    if (v.automatic && v.amount <= 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Automatic allocation requires a positive cash/bank amount',
        path: ['amount'],
      })
    }
    for (let i = 0; i < v.allocations.length; i++) {
      const a = v.allocations[i]
      if (a.amount <= 0 && (a.discount ?? 0) <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'Invoice allocation requires a paid amount or discount',
          path: ['allocations', i, 'amount'],
        })
      }
    }
  })
export const loan = z.object({
  date,
  partyId: id,
  kind: z.enum(['taken', 'given']),
  principal: amount.refine((v) => v > 0),
  rate: decimal,
  frequency: z.enum(['monthly', 'yearly']),
  returnDate: date.nullable(),
  accountId: id,
  remarks: upperOptionalText,
  confirmNegative: z.boolean().default(false),
})
export const journal = z.object({
  date,
  reference: upperOptionalText,
  narration: upperText,
  lines: z
    .array(z.object({ accountId: id, debit: amount, credit: amount }))
    .min(2)
    .max(200),
  confirmNegative: z.boolean().default(false),
})
export const validityActivate = z
  .object({
    password: z.string().min(1, 'Enter the developer password').max(200),
    mode: z.enum(['trial', 'permanent']),
    days: z.number().int().min(1, 'Enter at least 1 day').max(3650, 'Maximum 3650 days per entry').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'trial' && (typeof v.days !== 'number' || !Number.isInteger(v.days))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter number of days for trial validity',
        path: ['days'],
      })
    }
  })
export const validityVerifyDeveloper = z.object({
  password: z.string().min(1, 'Enter the developer password').max(200),
})
export const validityExtend = z
  .object({
    unlockToken: z.string().min(16).max(200),
    mode: z.enum(['trial', 'permanent']),
    days: z.number().int().min(1, 'Enter at least 1 day').max(3650, 'Maximum 3650 days per entry').optional(),
  })
  .superRefine((v, ctx) => {
    if (v.mode === 'trial' && (typeof v.days !== 'number' || !Number.isInteger(v.days))) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Enter number of days for trial extension',
        path: ['days'],
      })
    }
  })
export const commands = {
  'validity.status': z.object({}),
  'validity.activate': validityActivate,
  'validity.verifyDeveloper': validityVerifyDeveloper,
  'validity.extend': validityExtend,
  'auth.login': z.object({ email: text, password: z.string().min(1).max(200) }),
  'auth.logout': z.object({}),
  'auth.recoveryStatus': z.object({}),
  'auth.acknowledgeRecovery': z.object({}),
  'auth.rotateRecovery': z.object({ currentPassword: z.string().min(1).max(200) }),
  'auth.enrollPin': z.object({
    currentPassword: z.string().min(1).max(200),
    pin: z.string().regex(/^\d{6}$/, 'PIN must be exactly 6 digits'),
  }),
  'auth.removePin': z.object({ currentPassword: z.string().min(1).max(200) }),
  'auth.reset': z.object({
    username: text,
    recoveryKey: z.string().min(1).max(500),
    newPassword: z.string().min(6).max(200),
  }),
  'auth.resetPin': z.object({
    username: text,
    pin: z.string().regex(/^\d{6}$/, 'PIN must be exactly 6 digits'),
    newPassword: z.string().min(6).max(200),
  }),
  'auth.username': z.object({
    newUsername: text,
    currentPassword: z.string().min(1).max(200),
  }),
  'auth.password': z.object({ oldPassword: z.string(), newPassword: z.string().min(6).max(200) }),
  'companies.create': z.object({
    name: upperText,
    date,
    address: upperOptionalText,
    contact: upperOptionalText,
  }),
  'companies.select': z.object({ id: z.string().uuid() }),
  'companies.setDefault': z.object({ id: z.string().uuid().nullable() }),
  'party.save': z.object({
    id: id.optional(),
    name: upperText,
    roles: z.array(z.enum(['supplier', 'customer', 'broker', 'other'])).min(1),
    contactPerson: upperOptionalText,
    phone: upperOptionalText,
    email: optionalText,
    address: upperOptionalText,
    pan: upperOptionalText,
    gstin: upperOptionalText,
    creditDays: z.number().int().min(0).max(36500),
    remarks: upperOptionalText,
    active: z.boolean(),
  }),
  'quality.save': z.object({
    id: id.optional(),
    name: upperText,
    description: upperOptionalText,
    hike: decimal.nullable(),
    inventoryMode: z.enum(['bulk', 'individual']).default('bulk'),
    active: z.boolean(),
  }),
  'stone.setStatus': z.object({
    id,
    availability: z.enum(['available', 'hold']),
    unbilled: z.boolean().optional(),
  }),
  'bank.save': z.object({
    id: id.optional(),
    name: upperText,
    holder: upperOptionalText,
    number: upperOptionalText,
    ifsc: upperOptionalText,
    active: z.boolean(),
  }),
  'account.save': z.object({
    name: upperText,
    kind: z.enum(['asset', 'liability', 'equity', 'income', 'expense']),
  }),
  'purchase.post': trade,
  'sale.post': trade,
  'purchase.preview': trade,
  'sale.preview': trade,
  'payment.post': payment,
  'advance.apply': z.object({
    advanceId: id,
    itemId: id,
    amount: amount.refine((v) => v > 0),
    date,
  }),
  'loan.post': loan,
  'loan.settle': z.object({
    id,
    date,
    accountId: id,
    interest: amount,
    close: z.boolean(),
    confirmNegative: z.boolean().default(false),
  }),
  'journal.post': journal,
  'transfer.post': z.object({
    date,
    source: id,
    destination: id,
    amount: amount.refine((v) => v > 0),
    confirmNegative: z.boolean().default(false),
  }),
  'document.previewEdit': z.object({
    kind: z.enum(['purchase', 'sale', 'payment', 'loan', 'journal', 'transfer']),
    id,
    reason: upperText,
    input: z.unknown(),
  }),
  'document.edit': z.object({
    kind: z.enum(['purchase', 'sale', 'payment', 'loan', 'journal', 'transfer']),
    id,
    reason: upperText,
    input: z.unknown(),
  }),
  'advance.reverse': z.object({ id, reason: upperText }),
  'loan.reverseSettlement': z.object({ id, reason: upperText }),
  'document.cancel': z.object({
    kind: z.enum(['purchase', 'sale', 'payment', 'loan', 'journal', 'transfer']),
    id,
    reason: upperText,
  }),
  'settings.numbering': z.object({
    kind: z.enum(['PUR', 'SAL', 'PAY', 'REC', 'LT', 'LG', 'JV', 'TRF']),
    year: z.string().regex(/^\d{4}-\d{2}$/),
    nextNumber: z.number().int().min(1).max(999999999),
  }),
  'settings.save': z.object({
    name: upperText,
    address: upperOptionalText,
    contact: upperOptionalText,
    hike: decimal,
    creditDays: z.number().int().min(0).max(36500),
    invoiceTerms: optionalText,
  }),
  'opening.post': z.object({
    date,
    lines: z.array(z.object({ accountId: id, debit: amount, credit: amount })).min(1),
    lots: z.array(
      z.object({ qualityId: id, date, carats: amount.refine((v) => v > 0), cost: amount }),
    ),
    bills: z.array(
      z.object({
        partyId: id,
        direction: z.enum(['pay', 'receive']),
        amount: amount.refine((v) => v > 0),
        reference: upperText,
        date,
        dueDate: date,
      }),
    ),
    advances: z.array(
      z.object({
        partyId: id,
        direction: z.enum(['paid', 'received']),
        amount: amount.refine((v) => v > 0),
      }),
    ),
    loans: z.array(
      z.object({
        partyId: id,
        kind: z.enum(['taken', 'given']),
        principal: amount.refine((v) => v > 0),
        rate: decimal,
        frequency: z.enum(['monthly', 'yearly']),
        date,
        paidInterest: amount,
        accruedInterest: amount,
      }),
    ),
  }),
} as const
export type Command = keyof typeof commands
export type Input<C extends Command> = z.input<(typeof commands)[C]>
export type SaleExpense = z.infer<typeof saleExpense>
export type Trade = z.infer<typeof trade>
export type Payment = z.infer<typeof payment>
export type Loan = z.infer<typeof loan>
export type Journal = z.infer<typeof journal>
export type Row = Record<string, any>
export type Result<T> = { ok: true; data: T } | { ok: false; error: string; code?: string }
export type Query = { from: string; to: string; partyId?: number }
export type ValidityStateKind =
  | 'uninitialized'
  | 'active'
  | 'expiring_soon'
  | 'expired'
  | 'clock_tampered'
  | 'device_mismatch'
  | 'corrupted'
  | 'permanent'
export interface SoftwareValidityInfo {
  status: ValidityStateKind
  locked: boolean
  permanent: boolean
  currentDate: string
  startDate: string | null
  endDate: string | null
  daysRemaining: number | null
  shortcutEnabled: boolean
  lockReason: string | null
  warningMessage: string | null
  cooldownSeconds: number
  platform: string
}
export interface SystemInfo {
  version: string
  platform: string
  arch: string
  isPackaged: boolean
  repo: string
  dataPath: string
}
export type UpdateInfo =
  | {
      status: 'success'
      currentVersion: string
      latestVersion: string
      updateAvailable: boolean
      releaseName: string
      releaseNotes: string
      publishedAt: string
      downloadUrl: string
      releaseUrl: string
    }
  | {
      status: 'unavailable' | 'offline'
      currentVersion: string
      updateAvailable: false
      message: string
      releaseUrl: string
    }
export const invoicePrintPayload = z.object({
  billTitle: z.string().min(1).max(120),
  statusLabel: z.string().max(60).default('POSTED'),
  companyName: z.string().max(250).default('DIAMO'),
  companyAddress: z.string().max(1000).default(''),
  companyContact: z.string().max(500).default(''),
  companyLogoDataUrl: z
    .string()
    .max(3000000)
    .refine(
      (s) => s === '' || /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(s),
      'Invalid logo data URL',
    )
    .default(''),
  partyHeading: z.string().max(60).default('Party'),
  partyName: z.string().max(250).default('—'),
  partyDetails: z.array(z.string().max(300)).max(12).default([]),
  metaRows: z
    .array(z.object({ label: z.string().max(80), value: z.string().max(200) }))
    .max(16),
  columns: z
    .array(
      z.object({
        label: z.string().max(80),
        align: z.enum(['left', 'right']).default('left'),
      }),
    )
    .min(1)
    .max(10),
  lineRows: z
    .array(
      z.array(
        z.object({
          main: z.string().max(300),
          sub: z.string().max(200).optional(),
        }),
      ),
    )
    .max(500),
  summaryRows: z
    .array(
      z.object({
        label: z.string().max(160),
        main: z.string().max(200),
        sub: z.string().max(200).optional(),
        emphasis: z.boolean().optional(),
      }),
    )
    .max(20),
  amountInWords: z.string().max(500).default(''),
  remarks: z.string().max(1000).default(''),
  bankLine: z.string().max(500).default(''),
  termsText: z.string().max(3000).default(''),
})
export type InvoicePrintPayload = z.infer<typeof invoicePrintPayload>
export const shareWhatsAppPayload = z.object({
  companyId: z.string().uuid().optional(),
  title: z.string().min(1).max(250),
  phoneDigits: z
    .string()
    .regex(/^\d{7,15}$/, 'Enter a valid WhatsApp phone number with country code'),
  message: z.string().min(1).max(3500),
  payload: invoicePrintPayload,
})
export type ShareWhatsAppPayload = z.infer<typeof shareWhatsAppPayload>
export interface ShareWhatsAppResult {
  pdfPath: string
  channel: 'desktop' | 'web' | 'test'
}
export interface Api {
  command<C extends Command>(
    name: C,
    input: Input<C>,
    companyId?: string,
    operationKey?: string,
  ): Promise<Result<any>>
  state(companyId?: string, query?: Query): Promise<Result<any>>
  export(
    format: 'csv' | 'xlsx' | 'pdf' | 'print',
    title: string,
    rows: Row[],
  ): Promise<Result<string>>
  exportInvoice(mode: 'print' | 'pdf', title: string, payload: InvoicePrintPayload): Promise<Result<string>>
  shareInvoiceWhatsApp(input: ShareWhatsAppPayload): Promise<Result<ShareWhatsAppResult>>
  logo(companyId: string): Promise<Result<string>>
  saveRecoveryPdf(): Promise<Result<string>>
  systemInfo(): Promise<Result<SystemInfo>>
  checkUpdate(): Promise<Result<UpdateInfo>>
  openExternal(url: string): Promise<Result<boolean>>
  backup(
    action: 'create' | 'restore' | 'configure' | 'history',
    options?: {
      intervalHours: number
      retention: number
      onExit: boolean
      scope: 'full' | 'company'
    },
  ): Promise<Result<any>>
}
declare global {
  interface Window {
    diamo: Api
  }
}
