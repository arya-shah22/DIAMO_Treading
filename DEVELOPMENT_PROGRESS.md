# DIAMO_TREADING — development progress

Updated: 26 November 2026 (Asia/Kolkata)
Current stage: analysis and planning. No application code, dependency installation, runtime database or installer has been created.
Plan: application/docs/IMPLEMENTATION_PLAN.md

## Completed analysis

- [x] Inspected main workspace: development kit existed; application and root governance/progress files were absent initially.
- [x] Read all supplied textual kit documentation, SQL, verification script, fixture and logo notes.
- [x] Visually reviewed both screenshots and the supplied icon.png.
- [x] Executed database/verify.py against temporary in-memory databases: app and company passed.
- [x] Independently checked schema integrity and foreign keys: app 6 tables; company 34; integrity ok; no FK violations.
- [x] Probed lifecycle gaps: posted-to-draft journal transition permits subsequent deletion; duplicate journal number and invalid date accepted by baseline.
- [x] Independently verified sample expense allocation, FIFO remaining cost, sale profit and 81-day loan settlement arithmetic. These are analysis checks, not application tests.
- [x] Reviewed T01–T35 and mapped them into the phase plan.
- [x] Inspected available connected project chat; incomplete historical content disclosed.
- [x] User confirmed accrual basis and icon.png as final logo.
- [x] Prepared implementation plan, incorporated root instructions and source SHA-256 inventory.

## Phase status

| Phase | Status | Exit evidence |
|---|---|---|
| 0 Requirements/analysis | Supplied kit reviewed; historical chat coverage and correction-date policy remain open | Schema smoke and analysis checks below; plan written |
| 1 Desktop foundation | Not started | Pending |
| 2 Authentication/companies | Not started | Pending |
| 3 Accounting/opening engine | Not started | Pending |
| 4 Masters/opening wizard | Not started | Pending |
| 5 Purchases/inventory | Not started | Pending |
| 6 Sales/brokerage | Not started | Pending |
| 7 Payments/advances | Not started | Pending |
| 8 Loans/funds | Not started | Pending |
| 9 JV/reports/dashboard | Not started | Pending |
| 10 Exports/settings/backup | Not started | Pending |
| 11 Release/installer qualification | Not started | Pending |

## Acceptance scenario tracker

Each scenario remains unimplemented until application-specific evidence is linked here. Analysis arithmetic does not mark a scenario complete. Full expected results remain in the preserved kit TEST_CASES.md.

| ID | Requirement/scenario | Implementation/test status |
|---|---|---|
| T01 | First launch, restart, change password | Not implemented / not run |
| T02 | Two companies same party and invoice number | Not implemented / not run |
| T03 | ROUND 50+100, FENCY 200; sell ROUND40 and FENCY50 | Not implemented / not run |
| T04 | ROUND 50@4000 +100@5000, sell40 FIFO | Not implemented / not run |
| T05 | Same but manual second lot | Not implemented / not run |
| T06 | Sell beyond stock or backdate before acquisition | Not implemented / not run |
| T07 | Net lines190000/294000, expense5000 | Not implemented / not run |
| T08 | Purchase100000 expense2000 separately | Not implemented / not run |
| T09 | Same expense supplier billed | Not implemented / not run |
| T10 | Sale100000 less5%, +1000, brokerage2%, COGS80000 | Not implemented / not run |
| T11 | Fixed brokerage and negative adjustment; per-line vs invoice | Not implemented / not run |
| T12 | Bills50000/100000/75000, pay125000 | Not implemented / not run |
| T13 | Pay250000 against same bills | Not implemented / not run |
| T14 | Manual partial allocation, cancel payment | Not implemented / not run |
| T15 | 500000 loan 1% monthly 81 days, paid5000 interest | Not implemented / not run |
| T16 | 365-day yearly 12% on500000 | Not implemented / not run |
| T17 | Interest-only payment, partial principal attempt | Not implemented / not run |
| T18 | Negative funds | Not implemented / not run |
| T19 | Cash deposit/withdrawal/bank transfer | Not implemented / not run |
| T20 | JV debit50000 credit50000 capital | Not implemented / not run |
| T21 | Opening balances with stock and bills | Not implemented / not run |
| T22 | Hike5% on500000, override8% on300000 | Not implemented / not run |
| T23 | Edit/cancel sale | Not implemented / not run |
| T24 | Reduce purchase below consumed quantity | Not implemented / not run |
| T25 | FY rollover | Not implemented / not run |
| T26 | Trial balance and balance sheet | Not implemented / not run |
| T27 | Filter/export each page | Not implemented / not run |
| T28 | Manual/automatic/exit backup, unavailable path | Not implemented / not run |
| T29 | Restore full/individual, corrupt archive | Not implemented / not run |
| T30 | Offline launch and all workflows | Not implemented / not run |
| T31 | Upgrade with existing DB | Not implemented / not run |
| T32 | Fault injection mid-post | Not implemented / not run |
| T33 | Rounding 3-way expense and final lot depletion | Not implemented / not run |
| T34 | UI login and every action | Not implemented / not run |
| T35 | Windows/macOS install/uninstall/reinstall | Not implemented / not run |

## Evidence — analysis only

Command: `python3 DIAMO_Treading_Development_Kit/database/verify.py`
Result: `app schema smoke test passed`; `company schema smoke test passed`.
No production database created; both use SQLite :memory:.

Additional read-only schema probes instantiated the unchanged SQL in :memory: and confirmed the documented lifecycle/number/date gaps. All probes were isolated from project data.
Arithmetic checks: expense allocations ₹1,962.81 / ₹3,037.19; FIFO remaining cost ₹5,40,000; sale profit ₹14,100; 81 elapsed days and loan settlement ₹5,08,500.
Kit preservation inventory: application/docs/analysis/kit-sha256.json.

## Decisions and outstanding items

- Confirmed: installation folder DIAMO_TREADING; accrual basis; icon.png final logo.
- Include all 18 destinations; numerical count in kit is inconsistent.
- Decide effective-date policy for corrections and cancellations before implementing historical accounting lifecycle.
- Full original chat content was not recoverable from available read_thread output. Reconcile any requirements missing from the kit before claiming historical parity.
- Native Windows/macOS release testing and signing/notarization arrangements remain pending.
- First-login forced password change, separate company DBs, daily+exit backups retaining 30 and oldest-first allocations follow kit defaults.

## Maintenance rule

For each implementation phase, add changed features, requirement links, test commands/results, database integrity results and unresolved issues. Mark blocked/partial work honestly. Do not mark the application or installer complete based on a build alone.

## Feature log — 3 December 2026 (Sale Extra Expenses, schema v11)

- **Changed features**:
  - Database schema `v11` (`application/src/main/database/index.ts`): Added `sale_expenses` table with integrity `CHECK` constraints (`client_effect`, `paid_mode`, `fund_account_id`) and seeded protected `SALE_EXP` (`Sale Expenses`, expense, `control=1`) ledger account.
  - Shared contracts (`application/src/shared/contracts.ts`): Added `saleExpense` validation schema (`add`, `reduce`, `none`) enforcing required Cash/Bank accounts for seller-borne costs and preventing dual client-deduction + Cash/Bank double-deductions.
  - Accounting engine (`application/src/main/services/company.ts`): Implemented Sale extra expense handling in `tradePreview`, `sale`, and `snapshot` using gross accrual accounting (`AR`, `SALES`, `SALE_EXP`, Cash/Bank), `fundsCheck(confirmNegative)`, `previewMode` guard during `sale.preview` / `document.previewEdit`, and P&L-aligned per-sale `profit`.
  - UI & Invoice Print (`application/src/renderer/src/App.tsx`, `application/src/renderer/src/components/InvoicePrintModal.tsx`): Added `Sale expenses` editor in the Sale drawer alongside `Invoice adjustments`, hydrated on `Edit`, added breakdown rows in `Review calculated totals` (fixing Sale `Invoice total` to display `invoice` instead of `supplier`), added `Sale expenses` table & export rows in `View` details, and printed only `add` / `reduce` items on customer invoices/PDFs/WhatsApp while keeping `none` (seller-borne) internal.
- **Verification run (macOS)**:
  - `npm --prefix application run typecheck` — exited 0.
  - `npm --prefix application test` — 3 test files, 58/58 tests passed (including `v10 -> v11` migration, all 4 expense patterns combined with adjustments/brokerage/Cash+Bank/mixed bulk+individual lines, `openItems`/`partyLedger`/Day Book/`Cash & Bank` ledger checks, `invoice === 0` & zero-rate boundary cases, payment/advance dependency guards, multi-revision edits + negative-funds edit guard + FY guard + `sale_expenses` fault injection rollback, USD FX conversion, print HTML/WhatsApp exclusion, CSV/XLSX/PDF export, multi-company isolation, and `.diamo` backup/restore).
  - `npm --prefix application run build` — `electron-vite build` succeeded (main, preload, renderer).
  - `npm --prefix application run test:ui` (unsandboxed for Electron debugger WebSocket launch) — 3/3 Playwright desktop E2E tests passed (`58.4s`), verifying every UI screen (`Review calculated totals`, `Sale` metrics & register, `View` drawer, `Print` preview, `Dashboard`, `Party Ledger`, `Cash & Bank` + account ledger, `Profit & Loss`, `Day Book`, `Payments` dependency guard, negative-funds `ConfirmDialog` on `document.edit`, and final `Delete` reversal).
  - Native Windows installer/UI verification remains untested on this macOS host.

## Feature log — 3 December 2026 (Software Validity, Trial Lock & Permanent Licensing)

- **Changed features**:
  - Offline validity & anti-tamper engine (`application/src/main/services/validity.ts`): Added `SoftwareValidityService` storing `.diamo-license` and `.diamo-license-guard` in `dataPath` independently of `app.sqlite` using Electron `safeStorage` encryption (when available) + hardware UUID binding (`IOPlatformUUID` / `MachineGuid`) + HMAC-SHA256 authentication + monotonic `lastSeenMs`/`lastSeenDate` rollback detection (>24h clock reversal triggers `clock_tampered`). Verifies `Admin@AryaShah` against a salted Argon2id hash (never stored plaintext in source or bundle) with a persistent 30-second cooldown after 5 wrong attempts and single-use in-memory unlock tokens.
  - Shared contracts & main-process enforcement (`application/src/shared/contracts.ts`, `application/src/main/services/application.ts`, `application/src/main/index.ts`): Added `validity.status`, `validity.activate`, `validity.verifyDeveloper`, and `validity.extend` commands; blocked `auth.*`, `companies.*`, trading/accounting commands, exports, and scheduled/exit backups in the main process whenever validity is uninitialized, expired, clock-tampered, device-mismatched, or corrupted; added unpackaged `DIAMO_TEST_NOW` clock simulation hook (`!app.isPackaged`).
  - Validity UI, shortcut & Settings tab (`application/src/renderer/src/components/ValidityUI.tsx`, `application/src/renderer/src/App.tsx`, `application/src/renderer/src/style.css`): Added Pre-Login **Developer Validity Setup** screen, full-screen **Software Validity Locked** screen (zero shortcut hints), 5-day expiry reminder banner on both **Login** and **Dashboard** (both pre-company and active-company Dashboard views), accessible `DeveloperPasswordModal`, 5-second active-session expiry monitor (clearing open modals/drawers on lock), read-only **Settings → Software validity** tab (preserving 18 sidebar destinations), inline post-auth Manual Days / Permanent (`Valid forever`) controls, and OS-specific shortcut listener (`Cmd+Option+Shift+D` on macOS, `Ctrl+Alt+Shift+D` on Windows/Linux using `e.code === 'KeyD'`) active only on the Lock screen and non-permanent **Settings → Software validity** tab.
  - Strictly zero unrelated business/accounting files modified; existing test fixtures ([accounting.test.ts](file:///Users/aryashah/Documents/Code/Software/DIAMO_Treading/application/tests/accounting.test.ts), [desktop.spec.ts](file:///Users/aryashah/Documents/Code/Software/DIAMO_Treading/application/tests/e2e/desktop.spec.ts), [updater.spec.ts](file:///Users/aryashah/Documents/Code/Software/DIAMO_Treading/application/tests/e2e/updater.spec.ts)) run the genuine `validity.activate` flow at startup without any test-only bypass.
- **Verification run (macOS)**:
  - `npm --prefix application run typecheck` — exited 0.
  - `npm --prefix application run build` — `electron-vite build` succeeded (main, preload, renderer).
  - `npm --prefix application test` — 4 test files, **62/62 passed** (`31.54s`; `validity.test.ts`: 4 comprehensive integration/security tests covering uninitialized lock, 5-attempt cooldown persistence, 5-day warning boundary & inclusive `endDate`, midnight live session drop, additive early extend vs expired reset, single-use unlock tokens, Permanent immunity across +10 years, >24h clock rollback self-healing/unlock, `.diamo` full backup restore isolation, hardware mismatch, and `.diamo-license` corruption; plus all 58 existing tests).
  - `npm --prefix application run test:ui` (unsandboxed for Electron debugger WebSocket launch) — **4/4 Playwright specs passed** (`1.9m`), including live open-window midnight rollover test at `23:59:56 → 00:00:00+` without restart (`tests/e2e/validity.spec.ts`) and visual review of 11 screenshots (`application/test-results/screenshots/validity/01-*.png`..`11-*.png`).
  - Native Windows `Ctrl+Alt+Shift+D` shortcut and native Windows runtime/packaging remain untested on this macOS host.
