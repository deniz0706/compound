# COMPOUND — Roadmap


## Product simplification — current audit

**Principle:** Fewer user-facing concepts and fewer competing sources of truth. Moving features into fewer navigation sections or adding an aggregation layer does not count as product/data-model simplification.

### Confirmed findings
- [x] Navigation was consolidated, but this was information architecture only; it did not merge the underlying financial models.
- [x] Payments currently have five source representations: manual obligations (`obligation.ts`), debt/receivable contracts and repayment allocations (`debt.ts`), saved card statements (`card-statement-record.ts`), installment schedules embedded in transaction data (`installment-plan.ts` / transaction model), and recurring templates (`recurring-transaction.ts`). `payment-timeline.ts` is a read projection over these sources, not a canonical payment record. The previous roadmap overstated this as unified payments.
- [x] Planning currently separates category budgets, capital goals, allocation rules/execution, and hypothetical growth. These represent different concepts, but the UI and data flows still need a user-task audit to identify duplicate setup and overlapping projections.
- [x] Wallet & Assets currently keeps cash/bank accounts and investment holdings as separate records. That distinction is valid for ledger accounting, but the user-facing concept should be a single financial position view with explicit cash, liability, and investment classifications—not two disconnected inventories. XAU account/holding duplication remains a review case.
- [x] The local database has 16 object stores for accounts, transactions, budgets, categories, goals, allocation rules, recurring templates, obligations, debts, exchange rates, holdings, valuations, sync queues/conflicts, category rules, and card statements. Store count alone is not proof of bad design; the audit must establish which stores are independent aggregates and which duplicate the same financial event.
- [x] `allocation-execution.ts` separates rule definition from transfer execution. That may be a valid use-case boundary, but its separate file/model must not be mistaken for a new user-facing financial concept. Evaluate whether it can live with allocation rules without coupling unrelated logic.
- [x] `PaymentTimeline` and `AssetsPanel` are aggregation-heavy surfaces. Further extraction of UI files is not an acceptable substitute for reducing workflows, forms, and state transitions.
- [x] Completed the payment lifecycle write-path audit across local repositories, IndexedDB v15 migration tests, backup format v7 validation/restore, sync outbox and Supabase record-type constraints. Findings and the staged migration design are in `docs/payment-lifecycle-consolidation.md`.

### Required simplification work
- [ ] Payments: design one canonical scheduled-payment/commitment record for dated expected outflows, with typed origins and reconciliation links. Keep debt contracts and card statements only for contract/bank-specific facts that cannot be represented by the canonical payment record. Remove duplicate due-date/status/amount state where it can be derived safely. Recurring rules should generate canonical occurrences rather than create a second parallel forecast truth. Preserve card statement and debt history; do not flatten away accounting semantics.
- [x] Payments: add a backwards-compatible domain contract for typed origins, stable source identity, transaction-backed settlements, and explicit manual confirmation. Legacy `FinancialObligation` references remain supported; old manually-paid records retain a manual confirmation timestamp.
- [x] Payments: persist source identity in the existing obligations store with a unique IndexedDB index; migrate legacy records to manual origins, and upgrade IndexedDB to v16 / backup format v8 while retaining the existing sync record type.
- [x] Payments: inventory every write path, backup/import path, migration, sync contract, and calculation before migrating.
- [x] Payments: implement a pure, deterministic dry-run migration/reconciliation report for manual obligations, statements, installment occurrences, debts and recurring expenses. It reports missing references, legacy manual-paid records, duplicate keys and cross-domain transfer overlap without writing data.
- [x] Payments: run that report against a fully validated backup and show safe/review/excluded candidates before restore. Preview is read-only and limited to the next 90 days of recurring occurrences.
- [ ] Payments: review dry-run output against a real backup and resolve ambiguous statement/installment overlaps before any generated commitments are persisted.
- [x] Payments UI: remove the second copies of card-statement dues, recurring income/expense forecasts, and installment schedule rows from `ObligationsPanel`; the chronological payment view is their single display. Keep actual-transfer/installment reconciliation controls in the management area.
- [x] Payments UI: remove the independent manual installment paid/pending toggle. Installment settlement is now driven by matching real bank-to-card transfers; legacy records already marked paid remain excluded from upcoming chronology.
- [ ] Wallet: define one portfolio/financial-position query over account balances, card liabilities, investment holdings, and FX valuations. Distinguish cash accounts, liability accounts, and non-cash instruments as classifications. Do not merge cash and investment holdings into one mutable balance or count trade principal twice.
- [ ] Wallet: redesign account/holding links so a custody account is an explicit relationship with clear meaning, not an informational field that users must guess how to use. Reconcile XAU and FX cases with user-visible duplicate detection before any migration.
- [ ] Planning: map each user task to one primary workflow. Retain budgets (spending limits), goals (targets), allocation (distribution of received money), and growth simulation (hypothetical projection) only if each remains distinct in the UI. Remove duplicate summaries and redundant setup steps rather than merging unlike concepts into one overloaded model.
- [ ] UI: redesign Payments, Wallet & Assets, and Planning around the user's questions and next actions. Do not add another summary/timeline layer unless it is the only read projection over a canonical source.
- [ ] Audit and reduce `AssetsPanel.tsx` state/form complexity before extracting more files; target fewer independent workflows and less duplicated state, not a smaller component at any cost.
- [ ] Audit `global.css` for duplicated selectors/tokens and dead rules; consolidate or delete actual duplication instead of splitting the file mechanically.
- [ ] Inspect `compound-assets.zip` contents and repository references before deciding whether it is obsolete. Do not delete an opaque archive without checking whether it contains required source assets.
- [ ] Reassess the 15 IndexedDB stores against aggregate boundaries and sync/backup invariants. Do not merge stores solely to reduce a metric; merge only when they represent one lifecycle and can be migrated atomically.
- [ ] Reassess `allocation-execution.ts` and `payment-timeline.ts`: retain only if their boundaries reduce total conceptual complexity; otherwise fold the logic into the owning domain module and remove redundant abstractions.
- [ ] Only after product/data-model decisions, simplify repositories, audit/backup logic, App orchestration, and CSS. New files require a demonstrated reduction in coupling or duplication.

### Completed foundational work (not product simplification)
- [x] Remove the fragile paste-in bank SMS parser and its UI; retain explicit transaction entry and CSV import.
- [x] Consolidate primary navigation into Overview, Transactions, Wallet & Assets, Planning, Payments, and Analysis.
- [x] Group accounts/portfolio/FX, planning tools, and payment-related views into their respective navigation areas.
- [x] Support XAU-denominated bank gold accounts and manual XAU exchange-rate records; block invalid XAU custody links.
- [x] Extract the sidebar/navigation shell and several App workflows into focused hooks.
- [x] Add asset-trade ledger pairing validation, backup validation, and local audit warnings for possible duplicate XAU/24k gold records.

**Status:** Product/data-model simplification is not complete. The prior unified Payments timeline is a unified view only, not a unified source model.

## Phase 0 — Foundation
- [x] Confirm product naming and repository conventions.
- [x] Finalize requirements and financial definitions.
- [x] Validate shared React + TypeScript app, Capacitor Android packaging, and PWA on the target platforms (user confirmed Android and PWA testing).
- [x] Confirm iPhone PWA installation path and test on target device (user verified successful use on iPhone and tablet).
- [x] Finalize Android application ID as `com.deniz0706.compound` before the first distributed APK; keep it stable thereafter.
- [x] Define release signing/key backup plan and monotonically increasing Android versionCode.
- [x] Define local/cloud data model, sync contract, currency precision, and date/time conventions.
- [x] Establish Monarch-inspired (not copied) design tokens and responsive navigation.
- [ ] Start with free cloud/hosting tiers; verify current quotas, inactivity behavior, backups, and upgrade triggers.
- [x] Establish a small, useful test/build baseline.

## Phase 1 — MVP v1.0: reliable finance core

### Accounts and transactions
- [x] Create, edit, and archive accounts.
- [x] Support cash, bank, card, FX, and other account types.
- [x] Record income, expense, and transfer.
- [x] Manual entry, editing, categories, notes, dates, and filters.
- [x] Preserve original currency and historical exchange-rate snapshot.
- [x] Display both directions of every stored exchange-rate pair, including foreign-currency-to-TRY equivalents via a precise reciprocal calculation.
- [x] Add fixed-precision historical exchange-rate model, provenance, local persistence, and exact currency conversion helper.
- [x] Add FX account conversion and historical-rate consolidated TRY net-worth reporting with explicit missing-rate warnings.

### Cash-flow planning
- [x] Irregular-income support through manually dated one-off expected income entries (for example freelance payments, commissions, or seasonal work); these remain forecasts until explicitly recorded or opt-in auto-posted.
- [x] Monthly category budgets (current-month TRY implementation).
- [x] Manually recorded dated obligations and reserved amounts (TRY/USD/EUR).
- [x] Explainable spendable-money calculation by currency; pending obligations reduce spendable balance.
- [x] Saved percentage-based allocation rules for spending, emergency reserve, and investable capital; obligations due this month are reserved first (TRY planning preview only).

### Goals and liabilities
- [x] Dedicated emergency reserve account/pool with target and contribution history.
- [x] Emergency reserve and investable-capital goals with target amounts, optional target dates, dedicated linked accounts, live balance progress, and required monthly contribution estimates.
- [x] Derive monthly contribution, withdrawal, net movement, and balance history for capital goals from linked-account transactions.
- [x] User-confirmed allocation execution: create actual transfers into linked emergency/investment goal accounts; goal balances and history reconcile from those ledger transfers.
- [x] Credit-card accounts with liability-aware purchase, refund, and repayment balance calculations.
- [x] Credit-card statement closing day, payment due day, and configurable estimated minimum-payment percentage.
- [x] Statement-specific bank-reported actual minimum due and reconciliation against existing card repayment transfers.
- [x] Include other card-related debts in the statement liability model as itemized components within the bank-reported statement total.
- [x] Manual credit-card installment schedules with per-part due dates and paid status; purchase amount is booked once.
- [x] Recurring income/expense templates with weekly, monthly, and yearly schedules, user-confirmed occurrence generation, skip/pause controls, and duplicate-safe atomic advancement.
- [x] Show recurring expense projections in the payment calendar and recurring income/expense forecast; projections do not reserve money or mutate balances.
- [x] Automatic installment payment reconciliation against card repayment transfers.
- [x] Payment calendar and configurable reminders (configurable lead time and local time; Android/PWA testing completed).

### Cross-device and platform support
- [x] Local-first persistence and offline-capable core flows (IndexedDB-backed financial flows).
- [x] Align the Supabase sync schema and mutation RPC allowlist with every local outbox record type, including debts, asset holdings, asset valuations, and card statements; add pgTAP coverage.
- [ ] Account sign-in and secure per-user cloud data.
- [ ] Two-way sync between Android and iPhone, including durable offline queue, retry, deduplication, deletion propagation, and conflict handling.
- [x] Show the durable local sync queue, detected conflicts, and recorded per-operation errors in Settings; refresh status on focus and periodically.
- [ ] Show remote connection state, last successful sync, retry controls, and server-side failure details once the authenticated cloud transport is enabled.
- [x] Export and backup/restore independent of cloud sync.
- [x] Installable iPhone PWA (GitHub Pages deployment verified; user confirmed it works well on iPhone and tablet).
- [x] Signed Android APK with stable package ID and release signing key (user confirmed complete).
- [x] Make a signed APK a required artifact for every versioned app release (user confirmed complete).
- [x] Verify that each new APK updates the previous APK in place without losing local data (user confirmed complete).

### Reporting
- [x] Cash-flow and spending analytics.
- [x] Add a v1 compound-growth simulator with starting capital, monthly contributions, assumed annual return, duration, and an annual growth chart; label outputs as hypothetical and disclose excluded taxes, fees, and inflation.
- [x] Monthly savings rate on the overview dashboard; goal progress is tracked from linked account balances.
- [x] TRY consolidated reporting and native-currency account views.

**MVP exit criteria:** financial invariants pass automated tests; balances reconcile; card and transfer flows do not double-count; offline edits sync safely between two devices; backup restores successfully; iPhone PWA works on the target device; Android APK installs and upgrades over the previous signed release while preserving data. Android is the primary test target.

## Phase 1.1 — daily-use and complete personal-finance core

**Priority:** Implement before optional bank integrations and AI assistance.

### Fast expense capture
- [x] Add a home-screen quick-expense action that opens the existing transaction sheet in quick mode, defaults to the last-used active cash/bank account, and supports amount + optional category + save in 2–3 taps.
- [x] Use an amount-first flow, last-used/default account, optional category, and category-derived default title; retain full editor for custom details.
- [x] Keep the full editor available; quick entry creates the same canonical ledger record through the same repository and validation/invariants.
- [x] Extract and test last-used active cash/bank account defaults and custom/built-in category-derived titles; disable submission while saving to prevent duplicate taps.
- [x] Keep cancellation write-free and preserve offline persistence through the existing IndexedDB transaction repository.
- [ ] Verify the 2–3 tap experience and edge cases on Android and iPhone PWA.

### Loans, personal debts, and receivables
- [x] Add the validated general debt/receivable domain model, currency-safe principal balance, liability/receivable direction, repayment allocation invariants, and local IndexedDB v14 store.
- [x] Validate linked repayment transaction direction, exact transaction IDs, unique origination links, chronological dates, currency, amount, and aggregate allocations across debts in repository, backup restore, and data audit.
- [x] Add explicit ledger metadata for debt origination and repayment, keeping principal outside realized income/expense while recognizing interest and fees.
- [x] Apply recognized debt amounts to dashboard cash-flow metrics, statistics, category breakdowns, and budget consumption.
- [x] Include outstanding payables and receivables in consolidated net worth and historical net-worth calculations, with date-aware principal balances and FX completeness handling.
- [x] Add atomic repository operations for debt origination and repayment; prevent generic transaction edits/deletes from bypassing debt linkage integrity.
- [x] Add a user-facing debt workflow for borrowed/lent money, loans, principal/interest/fee repayments, account selection, and settlement history.
- [x] Estimate simple interest accrued on outstanding principal from opening/last repayment date through today or the due date; clearly label estimates and avoid treating them as contractual figures.
- [x] Add a configurable monthly amortization preview with payment-by-payment principal, interest, and remaining balance; exact lender compounding, taxes, insurance, and fees remain contract-specific.
- [x] Support counterparty, principal, currency, dates, optional interest/fees, partial repayments, and outstanding balance (scheduled repayments remain a separate open item above).
- [x] Distinguish liabilities from receivables and include both correctly in net worth without counting principal repayment as income/expense.
- [x] Link repayments to existing ledger records and prevent duplicates; interest and fees remain expenses.
- [x] Preserve history, settlement state, backup/restore, audit, and future sync compatibility.

### Gold and manually valued assets
- [x] Add manual gold, equity, fund, crypto, and custom-asset holdings with instrument identity, unit, and optional purity.
- [x] Add dated manual valuation snapshots containing quantity, unit price, price currency, source, and effective timestamp; preserve prior snapshots for historical reporting.
- [x] Provide presets for 24k/22k gram gold and quarter/half/full/Cumhuriyet coins while keeping incompatible instruments and purities separate.
- [x] Calculate value from quantity × matching unit price using fixed-precision integer arithmetic; gold remains an asset instrument, not an ISO currency.
- [x] Include valued holdings in current and six-month historical net worth, with FX conversion and stale-price/missing-price warnings.
- [x] Persist holdings and valuations offline in IndexedDB v15; include them in backup v7, data audit, and sync outbox contracts.
- [x] Simplify the portfolio UI around asset type, owned quantity, and unit price; calculate and display total current value automatically using exact quantity × unit-price arithmetic.
- [x] Add a searchable CoinGecko crypto catalogue with canonical provider ID, name, symbol, logo, live USD quote, and 24-hour percentage movement; selecting a result fills the identity and price automatically. Gold 24k gram selection also fetches its USD spot price automatically; a full metal catalogue remains open.
- [x] Store new crypto, 24k gram gold, and gram-silver spot unit prices in USD rather than forcing crypto into TRY. Portfolio-wide USD + TRY totals are now calculated from native USD/TRY holdings using the newest saved USD/TRY rate when available; without a saved rate, each total falls back to its native-currency subtotal. Dated FX provenance/freshness labels remain open.
- [x] Show 24-hour absolute/percentage movement and available recent market history (up to seven days) directly on saved portfolio holding cards; metal history reflects the provider's shorter available window.
- [x] Refresh supported market prices automatically on portfolio entry at most once per 24 hours, retain explicit manual refresh, use a one-hour retry backoff after provider failures, handle rate limits, and avoid duplicate valuation snapshots when the quote is unchanged.
- [ ] Select and contract separate reliable providers for crypto market discovery/history and physical gold/silver spot + historical prices; verify API terms, limits, timestamp semantics, and currency conversion before enabling each instrument. Do not use tokenized-gold prices as physical retail-gold quotes. Initial provider review: `docs/market-data-provider-review.md`.
- [x] Keep manual valuation as a fallback for instruments without a verified feed; distinguish global spot prices from local retail buy/sell prices and premiums.
- [x] Extend asset unit-price precision beyond the current two decimal places (backward-compatible model/backup support) so low-priced crypto tokens can be tracked without material rounding.
- [ ] Link asset purchases and sales to ledger cash movements without counting trade principal as ordinary income/expense; preserve the single-counted net-worth model. Current manual holdings remain standalone valuations and their account link is informational only.
  - [ ] Implement the accounting and integrity model in `docs/asset-trade-accounting-design.md` (dedicated trade metadata, fees, buy/sell quantity changes, closed positions, atomic persistence, idempotency, and compensating corrections).
    - [x] Inventory recognized income/expense calculations, account/net-worth consumers, transaction mutation paths, asset persistence, backup/audit, and sync integration points; findings are recorded in the design document.
    - [x] Add dedicated trade ledger metadata, per-row principal/fee role validation, recognized-amount behavior, and domain regression tests.
    - [x] Add cross-row principal/fee pairing invariants and atomic IndexedDB repository enforcement with idempotency and rollback regression tests.
  - [ ] Update every income/expense, budget, savings-rate, category, cash-flow, and historical net-worth calculation to use recognized amounts consistently.
  - [ ] Extend backup/restore, data audit, generic edit/delete/import/undo protections, sync outbox, Supabase constraints/RPC, and conflict handling for linked trades.
  - [ ] Add buy/sell UI with account, quantity, execution price, fees, timestamp, and an explicit settlement preview.
  - [ ] Verify domain/repository regression tests, rollback/idempotency, typecheck, full tests, production build, Supabase tests, PWA deployment, and signed APK; device interaction remains a separate verification item.
- [x] Add automatic market-price adapters for BTC/ETH/SOL and searchable CoinGecko assets (USD quotes), 24k gram gold (XAUS USD/gram), and gram silver (XAUS USD/oz converted to USD/gram); persist provider observations as dated valuations while retaining manual valuations.
- [ ] Expand automatic coverage to BIST equities and investment funds only after selecting a licensed/reliable provider; add automatic feeds for 22k/coin retail gold separately from spot pricing.
- [ ] Add scheduled/background refresh with explicit freshness status and retry; current first release refreshes on user action.

### Inflation-aware growth simulation
- [x] Add an optional annual inflation assumption, separate from nominal investment return.
- [x] Show nominal projected value and inflation-adjusted value in today's TRY side by side, including inflation-adjusted contributions and real gain.
- [x] Explain assumptions and uncertainty; do not imply a forecast is guaranteed.
- [x] Test zero inflation, zero return, equal return/inflation, and multi-year compounding.
- [x] Default the simulator to the published TCMB 2027–2029 forecast path and 5% medium-term target; allow an explicit constant-rate manual scenario.
- [x] Apply inflation year by year rather than repeating one rate across the full horizon, and disclose the report date, source, assumptions, and uncertainty.

## Phase 2 — v1.5: connected finance and assets
- [ ] Evaluate Turkish open-banking provider coverage, costs, consent, and API terms.
- [ ] Add read-only bank connection after provider and security review.
- [ ] Import and deduplicate transactions.
- [ ] Add supported FX and asset-price feeds.
- [ ] Track gold, equities, funds, crypto, and user-defined assets.
- [ ] Calculate net worth and historical changes.
- [ ] Add cash-flow forecasts and opportunity tracking.

Provider coverage and asset-price availability must be verified; do not promise universal support.

## Phase 3 — v2.0: intelligent assistance
- [ ] Optional AI transaction categorization with user confirmation.
- [ ] Explainable summaries and anomaly detection.
- [ ] Scenario simulations for savings rates, spending, and goals.
- [ ] Receipt/document OCR.
- [ ] Advanced analytics and configurable dashboards.

## Ongoing quality and security
- [ ] Threat modeling and privacy review before connected financial data.
- [x] Add scheduled dependency vulnerability reporting and repository-history secret scanning in GitHub Actions.
- [x] Database migrations tested against realistic data.
- [x] Financial calculation and sync regression tests.
- [ ] Data export and account deletion process.
- [ ] Performance, accessibility, and localization checks.
- [x] Improve Settings page hierarchy and responsive controls; prevent archived-account permanent-delete actions from wrapping into vertical characters.
- [x] Fix dashboard text collisions on narrow screens and replace the balance-card navigation shortcut with an account selector that switches the displayed balance in place.

## Deferred pending separate justification
Payment initiation, brokerage/exchange trading, custody of funds, social features, and monetization/public multi-user launch requirements.
