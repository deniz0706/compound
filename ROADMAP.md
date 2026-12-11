# COMPOUND — Roadmap


## Product simplification
- [x] Remove the fragile paste-in bank SMS parser and its UI; retain explicit transaction entry and CSV import.
- [ ] Audit every remaining feature for user value, duplication, data-model complexity, and maintenance cost before deciding whether to keep, merge, redesign, or remove it.
- [x] Consolidate primary navigation into Overview, Transactions, Wallet & Assets, Planning, Payments, and Analysis; keep existing capabilities accessible inside their relevant product area.
- [x] Group accounts, portfolio and exchange-rate management in Wallet & Assets; group budgets, allocation, goals and optional growth simulation in Planning; group obligations, debt and recurring schedules in Payments.
- [x] Support XAU-denominated bank gold accounts and manual XAU exchange-rate records; prevent standalone holdings from being linked to an XAU balance account.
- [x] Extract the sidebar/navigation shell from the main App component.
- [x] Separate CSV statement import and subscription detection into distinct optional transaction tools; move category creation/merge/archive to Settings.
- [ ] Continue decomposing App.tsx business state and workflows into focused hooks/controllers; sidebar/navigation, backup/audit, transaction entry/edit, payment, account, category, budget, capital-goal, and exchange-rate workflows have been extracted into focused hooks/services; the main orchestrator still owns debt, asset coordination, and cross-feature orchestration logic.
- [ ] Rework the account/asset/transaction model so balances and portfolio values are represented once. XAU accounts are treated as balances; XAU custody links are blocked in repositories, backup restore, and data audit. Atomic buy/sell ledger operations are wired into Wallet & Assets; backup restore and local audit now validate complete principal/fee trade groups; local audit also warns about a possible duplicate unlinked 24k gram-gold holding beside a positive XAU bank balance without deleting either record. Still open: remote/server-side whole-trade atomicity, backdated trade replay, explicit FX settlement, realized gain/loss cost basis, and user-confirmed review of unlinked manual holdings that may duplicate account balances.
- [x] Unify payment obligations, saved and estimated card dues, installment portions, debt maturities/repayments, and recurring expense forecasts in one date-sorted Payments timeline while retaining their distinct source records and reconciliation tools.
- [x] Audit planning responsibilities: budgets track realized category spending, capital goals track balances/targets, allocation distributes money, and growth simulation is hypothetical. Income-triggered and manual allocation remain distinct entry contexts but now share one transfer-execution service; no separate goal/budget workflow was found safe to remove.

**Status:** Initial plan; scope may change after technical validation.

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
