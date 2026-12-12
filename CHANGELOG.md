## Backup-based payment migration preview — 2026-12-12

- Added `buildBackupPaymentMigrationPreview` in the backup infrastructure. It validates the complete backup, then passes its account, obligation, statement, debt, transaction/installment and recurring-template records into the pure migration planner.
- Selecting a backup in Settings now produces a read-only preview for today through the next 90 days. The preview summarizes safe, review-required and already-existing candidates; it also surfaces duplicate source identities, missing account/transaction links, repeated transfer references and overallocated transfer evidence.
- The first 12 candidate rows show due date, amount, origin, decision and review reasons. The preview appears before the merge/replace actions and explicitly states that no migration or data mutation occurs.
- Added tests proving the preview uses validated backup content, generates expected recurring candidates and does not mutate the input backup; invalid backup content is rejected before preview.
- The actual restore behavior remains unchanged. This is not a live migration and does not yet change any canonical read path or payment source record.
- Verification: code commit `11e5ef72768bbb872e2c3b3b5819a063ecbf42dd` passed 59 test files / 398 tests and the production build in [run 48940207990](https://github.com/deniz0706/compound/actions/runs/48940207990). The final documentation commit also passed verification in [run 48940261821](https://github.com/deniz0706/compound/actions/runs/48940261821) and the security scan, including repository-history secret scanning, in [run 48940261775](https://github.com/deniz0706/compound/actions/runs/48940261775). PWA deployment for that documentation commit was still running at this update.

## Payment commitment migration dry-run — 2026-12-11

- Added `buildPaymentCommitmentMigrationReport`, a pure planner over account, obligation, statement, debt, transaction/installment and recurring-template snapshots. It does not write to IndexedDB or mutate source records.
- The report summarizes source rows, candidate decisions, duplicate identities, unresolved account/transaction links, legacy manual confirmations, and transfers shared across statement/installment matching.
- Statement candidates use the bank-reported minimum due as the commitment target. Existing statement transfers are mapped only up to that target. The planner now checks repeated references across multiple statements and installment occurrences, and flags aggregate allocations above the real transfer amount; affected candidates are held for review rather than counted as separate cash payments.
- Installment candidates preserve partial transfer allocations and legacy manually-paid status. Recurring expenses can be proposed by template + due date; matching manual obligations by title/date/amount are only flagged for review, never auto-merged. Debt due-date candidates remain review-only because one optional maturity date is not a verified amortization schedule.
- Updated legacy normalization so a paid manual obligation acquires a manual confirmation timestamp based on its existing update timestamp, without fabricating a ledger transaction.
- Added regression tests for shared-transfer overlap, missing transfer/account references, recurring/manual ambiguity, deterministic existing-key exclusion, debt review-only behavior and legacy manual-paid counts.
- No generated commitments were persisted; no source contract, backup format or sync record type was changed in this checkpoint. The next gate is reviewing the report against a real backup before any write-through migration.
- Verification: final code commit `931df7cb97c2734fb53fa39a164878bf7521e518` passed 59 test files / 396 tests and TypeScript + production build in [run 48852024687](https://github.com/deniz0706/compound/actions/runs/48852024687). Security scan, including repository-history secret scanning, passed for the final documentation/code state in [run 48852062669](https://github.com/deniz0706/compound/actions/runs/48852062669). The final PWA deployment was still running at this changelog update.

## Payment commitment identity migration — 2026-12-11

- Upgraded IndexedDB from v15 to v16 and added a unique `by-source-key` index to the existing `obligations` store; no new object store was introduced.
- Legacy obligation rows are normalized during the versionchange transaction to `origin: { kind: 'manual' }` and `sourceKey: manual:<record-id>`. Existing IDs, amounts, dates, statuses, timestamps and tombstones are preserved.
- Obligation repository writes now normalize source identity before persistence. The unique index prevents two records from representing the same originating occurrence; failed IndexedDB writes are handled without leaving unhandled transaction rejections.
- Bumped backup format to v8 / database version 16. v1–v7 backups are normalized before validation and restore; validation now rejects missing or duplicate commitment source identities.
- Kept the existing `obligations` sync record type and Supabase allowlist unchanged. The `FinancialObligation` TypeScript alias remains for compatibility.
- Added migration, duplicate-source, and v7-backup regression coverage. This migration only establishes identity for existing manual obligations; it does not yet materialize card statement, installment, debt or recurring occurrences as canonical commitments.
- Verification: final code commit `1ffc42477f919bb6d3ad5a197c4c09db8e15de3e` passed GitHub Actions run [48850054453](https://github.com/deniz0706/compound/actions/runs/48850054453): 58 test files / 385 tests passed and TypeScript + production build passed. The signed-APK job was skipped by workflow conditions. The final documentation commit has a fresh verification run in progress; security scan passed and PWA deployment is still running.

## Payment commitment domain contract — 2026-12-11

- Introduced the `PaymentCommitment` domain name in the existing obligation module, retaining `FinancialObligation` as a compatibility alias so existing screens, repositories, backups and sync payloads continue to compile unchanged.
- Added typed origins for manual commitments, card statements, installment occurrences, debts and recurring occurrences, plus a stable source-key function. Legacy records without origin resolve to a manual source key.
- Added a settlement-evidence shape linked to real transaction IDs and kept manual confirmation as a separate timestamp; no fake ledger movement is created for manually confirmed legacy payments.
- Added validation for origin identity, recurring occurrence dates, duplicate transaction references, currency consistency, partial/full settlement totals and cancelled/paid state consistency.
- Added domain regression tests for legacy normalization semantics, all five origin keys, partial/full settlement, duplicate/over-allocation rejection and manual confirmation.
- This is Phase A domain groundwork only. No IndexedDB schema, backup version, sync payload, repository write path or user-facing behavior has changed yet; the persistence migration remains open.
- Verification: GitHub Actions test/build/security/PWA workflows were triggered for the domain and test commits; results pending at checkpoint time.

## Payment lifecycle source audit and migration design — 2026-12-11

- Audited every current payment source: manual obligations, debt contracts/repayment allocations, saved card statements, transaction-embedded installment plans, and recurring templates.
- Traced local write paths, IndexedDB v15 schema/migration coverage, backup format v7 validation/export/restore, sync outbox record types, and the Supabase record-type allowlist.
- Confirmed that statement and installment reconciliation can reference the same real bank-to-card transfer as overlapping evidence; a future shared model must not add these references as two cash payments.
- Recorded risks around statement minimum vs full balance, recurring occurrence idempotence, legacy manually-paid installments, manual confirmation vs ledger evidence, and record-level (non-atomic) cloud sync.
- Chosen direction: generalize the existing `obligations` store and sync record type into the canonical dated payment-commitment lifecycle. Do not add another IndexedDB store or Supabase record type. Keep debt/statement/installment/recurring contracts for their unique domain facts during a compatibility period.
- Added `docs/payment-lifecycle-consolidation.md` with migration phases, backup/sync compatibility requirements, and the regression test matrix. No payment records were migrated and no payment schema/runtime behavior changed in this checkpoint.
- Corrected the roadmap's IndexedDB store count to 16 and separated the completed source audit from the still-open migration implementation.
- Verification of preceding application code commit `d3ef5076fe47a4a898dd6525c12f6e3c266f9b2f`: 380 tests passed, TypeScript + production build + signed Android APK workflow passed, security scan passed, and PWA deployment passed in [workflow run 48848435225](https://github.com/deniz0706/compound/actions/runs/48848435225), [security run 48848434850](https://github.com/deniz0706/compound/actions/runs/48848434850), and [deployment run 48848434935](https://github.com/deniz0706/compound/actions/runs/48848434935).

## Asset trade atomic repository checkpoint — 2026-12-11

- Added cross-row principal/fee pair validation: exactly one fee row is required for non-zero fees; linked rows must match trade/holding IDs, direction, quantity, gross and fee amounts, account, currency, and timestamp, and use distinct transaction IDs.
- Added `IndexedDbAssetRepository.saveTrade`, committing principal and optional fee ledger rows, holding account association, post-trade quantity valuation, and all sync-outbox entries in one IndexedDB read-write transaction.
- Added duplicate trade/record protection, active non-credit account and currency checks, holding-account checks, valuation chronology and execution-price checks, and oversell protection.
- Hardened generic transaction save/edit, bulk edit/import, import rollback, and soft-delete paths so linked trade rows cannot be independently mutated or have their metadata stripped.
- Added domain and IndexedDB repository tests for pair validation, duplicate retries, mismatched fee rejection, oversell rejection without partial writes, account cash movement, principal exclusion from recognized income/expense, and fee recognition.
- Updated the design document and marked the cross-row pairing/atomic repository roadmap subtask complete. The parent accounting model remains open: the Assets UI is not wired, zero-quantity closed positions and backdated trades are unsupported, and backup/restore plus server sync validation remain outstanding.
- Verification: GitHub Actions checks have been triggered by the code commits; results are pending. No local test/build command was run.

## Asset trade ledger domain contract — 2026-12-11

- Added `assetTradeAllocation` metadata to financial ledger transactions, distinguishing principal and fee rows while retaining a stable trade ID, holding ID, direction, quantity, gross amount, and fee amount.
- Buy principal is represented as an expense-kind cash movement and sell principal as income-kind; both remain in full account cash movements but are excluded from recognized income/expense. A separate non-zero fee row remains an ordinary recognized expense.
- Added transaction validation and regression tests for principal exclusion, fee recognition, direction/amount/category rules, prohibited category splits, and import restrictions.
- Protected generic transaction save, bulk save/import, and soft-delete paths from independently mutating trade-linked rows until an atomic trade repository exists.
- Updated `docs/asset-trade-accounting-design.md` and split the roadmap into completed domain metadata/per-row validation and still-open cross-row pairing/atomic repository enforcement.
- Verification: GitHub Actions signed-APK workflow started for commit `0cbe6c8a4257ba37f6a458931b25ed20f9ab72c3`; result was still in progress when recorded. No local test/build command was run.

## Asset trade integration inventory — 2026-12-11

- Completed the first source-level inventory gate from the asset-trade roadmap: recognized income/expense consumers, account/net-worth consumers, generic transaction mutation paths, asset persistence, backup/restore, data audit, and sync outbox/Supabase integration points.
- Recorded the findings in `docs/asset-trade-accounting-design.md`. The existing recognized-amount helper already supports debt principal/interest separation; trade metadata must extend it while preserving principal cash-balance effects and recognizing fee expenses.
- Identified generic save, bulk save/import, import undo, and soft-delete as paths that must reject independently mutating linked trade rows.
- Marked only the source-inventory subtask complete in `ROADMAP.md`; domain metadata, paired-row invariants, repository integration, and UI remain open.
- No application runtime behavior changed; trade accounting remains unimplemented.
- Verification: source inspection and documentation update only; automated tests/build not run for this documentation checkpoint.

## Roadmap and changelog separation — 2026-12-11

- Removed duplicated dated implementation/checkpoint sections from `ROADMAP.md`; the roadmap now contains current scope and checkbox status only.
- Kept implementation details and verification history in `CHANGELOG.md`, where they belong.
- No application code or runtime behavior changed.

## Market refresh cadence and retry backoff — 2026-12-11

- Automatic spot-price refresh now runs on asset-page entry when the last successful refresh is at least 24 hours old.
- A failed automatic request is retried no more frequently than once per hour, avoiding a five-minute retry loop while a provider is unavailable or rate-limiting requests.
- Manual refresh remains available and unchanged.
- Existing quote timestamp checks and unit-price equality checks continue to prevent stale or unchanged quotes from creating duplicate valuation snapshots.
- Verification: GitHub Actions typecheck, unit tests, production build, and PWA deployment pending.

## Local sync status visibility — 2026-12-11

- Added a Settings panel for the durable IndexedDB sync outbox and unresolved conflict count.
- Shows individual queued operation failures and recent conflict identities without exposing financial payloads.
- Refreshes on page focus and every 15 seconds; errors reading the local queue are surfaced rather than silently hidden.
- Explicitly tells users that the local queue is not evidence of cloud delivery; authenticated cloud transport is still pending.
- Verification: GitHub Actions typecheck, unit tests, production build, and PWA deployment pending.

## Debt interest estimates — 2026-12-11

- Added a deterministic simple-interest estimator based on outstanding principal, annual basis-point rate, elapsed calendar days, and the opening/latest repayment date.
- Debt cards now show estimated accrued interest through today and, when applicable, an estimate through the due date.
- Calculations use integer-safe BigInt arithmetic and round to the currency's minor unit.
- Estimates are explicitly distinguished from contractual amortization, compounding, lender fees, and payment schedules; no automatic interest is posted to the ledger.
- Added regression tests for elapsed-day calculations, resetting the accrual period after repayment, zero-rate/unknown-rate debts, and invalid dates.
- Verification: GitHub Actions typecheck, unit tests, production build, and APK workflow pending.

## Saved holding market history — 2026-12-11

- Added a per-holding market-price history chart to saved asset cards, using the provider's available recent history (up to seven days for crypto; the metal provider currently supplies a shorter window).
- Added an approximate 24-hour absolute and percentage movement derived from timestamped provider history. If the provider does not supply a sufficiently close baseline, the movement is omitted rather than guessed.
- Kept the portfolio-wide range selector and per-holding valuation-history list intact.
- History requests share the existing 15-minute in-memory cache and use the same market provider functions as the instrument picker.
- Verification: TypeScript, unit tests, production build, PWA deployment, and signed APK workflow pending.

## Automated security scanning — 2026-12-11

- Added a weekly, push, pull-request, and manual GitHub Actions security workflow.
- Runs `npm audit` against the locked dependency tree, publishes a severity summary, and uploads the full JSON report.
- Scans repository history for accidentally committed secrets with Gitleaks.
- Verification: first security workflow run pending.

## Asset precision and manual fallback audit — 2026-12-11

- Confirmed asset unit prices support up to eight extra decimal digits beyond currency precision; legacy valuations without the optional precision field remain valid.
- CoinGecko low-priced tokens are retained rather than filtered for sub-cent prices; asset valuation math uses the stored extra precision.
- Manual valuations remain available for holdings without a verified automatic feed. Automatic-feed assets require a fresh provider quote instead of silently falling back to a manually typed stale price.
- The assets screen explains that derived 22k/coin values use 24k spot prices and exclude dealer spread/workmanship; local retail buy/sell prices are not represented as guaranteed quotes.
- Existing domain and provider tests cover sub-cent prices, extra precision, and conversion arithmetic.

## Sync schema coverage — 2026-12-11

- Added an additive Supabase migration to allow all record types already emitted by the IndexedDB sync outbox: debts, asset holdings, asset valuations, and card statements.
- Updated both database table constraints and the authenticated mutation RPC allowlist; existing owner isolation, idempotency, optimistic concurrency, and tombstone behavior are preserved.
- Added pgTAP coverage for debt, asset holding, and asset valuation mutations.
- Verification: Supabase database migration + pgTAP passed in [run 48814661486](https://github.com/deniz0706/compound/actions/runs/48814661486). TypeScript, full unit suite, and production build passed in [run 48814700875](https://github.com/deniz0706/compound/actions/runs/48814700875).

## Asset market experience rewrite — 2026-12-11

- Imported the supplied asset domain, portfolio, provider, and assets UI implementation from compound-assets.zip.
- Added/updated tests for asset domain, portfolio calculations, and market-price provider.
- Moved transactionMap creation immediately after transaction validation and before debt validation, fixing backup restore TDZ failure.
- Verification: `npm run typecheck` passed; `npm test` passed with 55 test files / 338 tests. The final source commit was `8864c43`.

## Implementation checkpoint — searchable USD crypto and metal market data — 2026-12-11

- [x] Replace free-text crypto code entry with a CoinGecko catalogue search. Search results include canonical CoinGecko ID, name, symbol, logo, current USD price, market cap, and rolling 24-hour percentage change. The selected provider ID is stored in the existing instrumentCode field, so multiple assets with similar symbols remain distinct.
- [x] Selecting a crypto result fills its USD unit price automatically; no separate “fetch price” button is shown for crypto.
- [x] Fetch and display a seven-day CoinGecko USD price sparkline in the selection flow.
- [x] Change supported crypto unit quotes from TRY to USD. XAUS spot quotes for 24k gram gold and gram silver are also requested in USD; silver USD/oz is converted to USD/gram.
- [x] Selecting 24k gram gold automatically fetches its USD spot quote and a five-trading-day XAUS history chart. Updating an existing 24k gram gold holding also fetches the current quote automatically.
- [x] Add regression tests for crypto search, USD quotes, seven-day crypto history, and gold history conversion.
- [ ] Saved portfolio cards do not yet show 24-hour change or history charts; current chart is shown in the add flow. Silver historical chart and a guided silver instrument selector remain open.
- [ ] Portfolio totals now display both USD and TRY, converting between them with the newest saved USD/TRY exchange-rate record when available; otherwise the labels disclose that only native-currency subtotals are included.
- [ ] A once-per-24-hour refresh now runs on asset-page entry and rechecks hourly while the page remains open. Unchanged prices do not create duplicate valuation snapshots, and HTTP 429 receives a user-readable retry message. True background refresh, provider-response cache, per-holding stale-state display, and provider key/security review remain open.
- [ ] CoinGecko free Demo usage may require a Demo API key for stable access; never embed a private key in the app bundle. A secure proxy/configuration decision is still required before production-scale usage.
- - Verification (commit `12bb7a1`): GitHub Actions passed **54 test files / 317 tests**, TypeScript, and production Vite build. The optional `android-apk` job was skipped; no new APK artifact is claimed. PWA build and GitHub Pages deployment also passed (run `48748294326`). Android/iPhone device interaction remains untested for these changes.

## Asset market experience redesign — 2026-12-11

- Searchable crypto catalog with provider ID, symbol, image, USD quote, 24-hour change, and a seven-day chart is now implemented in the add flow.
- Selecting 24k gram gold fetches its USD spot price and a five-trading-day chart automatically; existing 24k gram gold holdings fetch a fresh quote when opened for update.
- Crypto, 24k gram gold, and gram silver spot prices are now stored in USD. Silver spot USD/oz is converted to USD/gram.
- Manual crypto symbol entry and the misplaced crypto price button are removed from the add flow. Coins whose USD price cannot be represented within the current two-decimal asset-money precision are intentionally excluded from the picker rather than silently rounded; extending asset unit-price precision is a follow-up.
- Tests added for catalogue search, USD quotes, crypto history, and gold history. GitHub Actions verification pending.
- Remaining: saved holding cards need persistent daily change/charts; silver needs a guided picker/history; portfolio totals need USD and TRY conversions; daily refresh/caching/deduplication and secure provider access need implementation. Android/PWA device testing is still pending.

## Implementation checkpoint — searchable USD crypto and metal market data — 2026-12-11

- [x] Replace free-text crypto code entry with a CoinGecko catalogue search. Search results include canonical CoinGecko ID, name, symbol, logo, current USD price, market cap, and rolling 24-hour percentage change. The selected provider ID is stored in the existing instrumentCode field, so multiple assets with similar symbols remain distinct.
- [x] Selecting a crypto result fills its USD unit price automatically; no separate “fetch price” button is shown for crypto.
- [x] Fetch and display a seven-day CoinGecko USD price sparkline in the selection flow.
- [x] Change supported crypto unit quotes from TRY to USD. XAUS spot quotes for 24k gram gold and gram silver are also requested in USD; silver USD/oz is converted to USD/gram.
- [x] Selecting 24k gram gold automatically fetches its USD spot quote and a five-trading-day XAUS history chart. Updating an existing 24k gram gold holding also fetches the current quote automatically.
- [x] Add regression tests for crypto search, USD quotes, seven-day crypto history, and gold history conversion.
- [ ] Saved portfolio cards do not yet show 24-hour change or history charts; current chart is shown in the add flow. Silver historical chart and a guided silver instrument selector remain open.
- [ ] Portfolio-wide totals in both USD and TRY with dated FX conversion remain open; individual native USD prices are now stored and displayed.
- [ ] Daily refresh cadence, market-data caching/deduplication, stale-state display, and provider key/security review remain open.
- [ ] CoinGecko free Demo usage may require a Demo API key for stable access; never embed a private key in the app bundle. A secure proxy/configuration decision is still required before production-scale usage.
- Verification pending GitHub Actions. FX conversion uses the newest applicable saved rate; no live FX feed is introduced by this UI change. No Android/PWA device interaction test has been performed for this checkpoint.




## Asset screen usability follow-up — 2026-12-11

- Automatic-price assets can no longer be saved with a manually entered fallback price when the live quote fails; the market quote is read-only in the add flow.
- Added native currency plus TRY equivalent display for non-TRY asset values, and USD equivalent for TRY-valued holdings when a saved FX quote is available.
- Refined asset cards, market picker surfaces, portfolio summary spacing, and mobile layout.
- Existing supported-market holdings now fetch a fresh quote when the update form opens; their unit-price field is read-only and saving stays disabled if the quote fails.
- Added the selected instrument's native USD quote and an approximate TRY equivalent where an applicable saved FX rate exists.
- Verification pending GitHub Actions.


## Asset portfolio redesign and selectable display currency — 2026-12-11

- Added a persisted display-currency selector for TRY, USD, EUR, GBP, CHF, and JPY. This changes presentation only; each holding keeps its native valuation currency and historical records.
- Portfolio total, asset cards, category subtotals, and chart presentation follow the selected currency when an applicable saved FX rate exists. Missing conversions are disclosed and excluded rather than estimated without a rate.
- Kept the TRY and USD portfolio subtotals visible as secondary reference totals.
- Reworked the overview into a clear portfolio-value hero, currency control, compact reference totals, and responsive two-column holding cards that collapse to one column on smaller screens.
- Preserved existing add/search, automatic pricing, refresh, filters, account linking, per-holding changes, edit, archive, history, and chart range flows.
- Added domain tests for direct/inverse conversions, missing rates, chart conversion, and currency-safe aggregation.
- Verification completed successfully in GitHub Actions: `npm install`, `npm test`, and `npm run build` all passed. GitHub Pages deployment succeeded at https://deniz0706.github.io/compound/. Android APK job was skipped because this push did not meet its manual-dispatch/tag trigger; no device-test result is claimed.


## Asset screen accessibility polish — 2026-12-11

- Replaced default browser select styling across the assets screen with dark themed, high-contrast controls, consistent sizing, and visible focus states. This covers the portfolio currency selector, account filter, and per-holding account selectors.
- Improved chart tooltip contrast and hierarchy, increased chart display height, and made minimum/maximum labels and explanatory copy more readable and responsive.
- Existing account linking, currency selection, chart interactions, and portfolio calculations remain unchanged.
- Verification: source and documentation updated; automated checks and Android/iPhone visual verification are pending.


## Quick transaction flow — 2026-12-11

- Quick mode now retains the expense/income switch; transfers stay in the full form because they require explicit source and destination accounts.
- Added one-tap shortcuts for the six most-used categories of the selected kind, ranked by historical use and recency; the full category picker remains available for everything else.
- Quick mode now identifies the preselected account, uses a clearer quick-save action, and keeps repeat-last as a prefill rather than silently saving a duplicate.
- The full form remains available for detailed title, account/date, tags, category splits, installments, and transfer destination workflows.
- Verification: source and documentation updated; typecheck, tests, production build, and device interaction remain pending.


## Configurable debt repayment forecast — 2026-12-11

- Added a monthly fixed-payment amortization preview configurable from 1 to 600 installments.
- Showed installment date, payment, principal, estimated interest, and remaining principal for each period.
- Rounded each installment to the currency's stored minor unit and adjusted the final installment to close the remaining principal exactly.
- Kept the projection separate from ledger transactions; it does not post payments or claim to reproduce lender-specific taxes, insurance, compounding, or fees.
- Added coverage for zero-interest schedules, month-end date clamping, exact principal closure, and invalid inputs.
- Automated verification is pending.


## Market-data provider review — 2026-12-11

- Added `docs/market-data-provider-review.md` covering CoinGecko crypto licensing/limits, Metals-API spot/history pricing, Mehis Turkish retail-gold coverage, Shentaweb's documented metals endpoints, and Borsa İstanbul's licensed vendor model.
- Decision: keep current adapters unchanged; no new provider is enabled. CoinGecko Demo is suitable for development/testing but does not grant commercial-use rights; public commercial display requires an eligible paid plan and attribution. Physical-metal candidates need contract/source/timestamp/retail-vs-spot validation. BIST data must be obtained through a licensed vendor.
- Roadmap provider-selection item remains open pending a provider account/contract and verification of usage rights, price semantics, history, timestamps, costs, and key handling.
- Sources and current published plan details are linked in the review document. Automated checks not applicable to this documentation-only change.

## Asset trade accounting design — 2026-12-11

- Added `docs/asset-trade-accounting-design.md` defining how purchases and sales should change cash and holding quantity exactly once without treating trade principal as ordinary income or expense.
- Specified atomic IndexedDB persistence, stable trade linkage, idempotency, compensating corrections, fee recognition, zero-quantity closed positions, historical net-worth behavior, and backward-compatible sync/backup requirements.
- Expanded the asset-trade roadmap item into implementation gates covering every analytics calculation, mutation path, backup/audit, and Supabase sync contract.
- No trade UI or ledger behavior has been changed yet. This is an architecture/design checkpoint only; implementation remains open.
- Verification: documentation-only change; automated checks not run.

## Asset trade implementation checkpoint — 2026-12-11

- Re-read the current `ROADMAP.md`; asset purchase/sale integration remains the first open implementation priority in Phase 1.1.
- Revisited the accounting design against the existing single-kind transaction ledger. A single sale-income row cannot correctly recognize its fee as an expense, so the design now requires a principal row plus a separate optional fee-expense row, both tied to one stable trade ID and persisted atomically with the holding quantity snapshot.
- This is a design correction only. No trade UI, ledger mutation, or balance behavior has been enabled yet. Implementation remains open in the roadmap.
- No tests were run for this documentation-only checkpoint.

## Asset trade domain foundation — 2026-12-11

- Added a pure asset-trade settlement domain that calculates gross principal, fees, and net cash settlement separately using the existing fixed-precision asset valuation arithmetic.
- Purchase settlement is gross principal plus fees; sale settlement is gross proceeds less fees. A sale whose fees consume all proceeds is rejected.
- Added regression cases for buy/sell settlement, fractional quantities, high-precision token prices, invalid currencies/fees, and invalid timestamps.
- The ledger/repository/UI integration is still open; this domain foundation alone does not change account balances or portfolio holdings.
- GitHub Actions verification pending.


## Product simplification — 2026-12-11

- Removed the paste-in bank SMS parser and its UI. It was a brittle, bank-message-format-dependent convenience rather than a dependable core finance workflow; users can still enter or import transactions explicitly.
- Kept CSV statement import, recurring-transaction support, account reconciliation, and card-payment helpers for now; their product value and complexity need a separate review before removal.
- Work is isolated on `refactor/product-simplification`; `main` remains unchanged. This is the first verified scope cut, not a claim that the full product audit is complete.
- Verification: source-level reference review only; automated tests/build have not yet been run for this branch.


## Product-area consolidation — 2026-12-11

- Replaced the 13-item primary navigation with six product areas: Overview, Transactions, Wallet & Assets, Planning, Payments, and Analysis. Existing account, asset, exchange-rate, budget, allocation, goal, growth, obligation, debt, recurring, and statistics capabilities remain reachable within their relevant area rather than being deleted.
- Grouped account, asset and exchange-rate screens into Wallet & Assets; budgets, allocation and capital goals into Planning; obligations, debts and recurring schedules into Payments.
- Made the growth simulator a collapsed optional section within Planning instead of a top-level destination.
- Extracted the sidebar/navigation shell and route grouping into `src/app/AppSidebar.tsx`. `App.tsx` remains large and still owns business workflows; further extraction is explicitly unfinished.
- Important limitation: grouping the screens does not yet unify the underlying account/asset ledger. `AssetHolding.accountId` remains informational and consolidated net worth still aggregates account balances and holdings independently. No data-model change is claimed in this checkpoint.
- Verification: source edits and route-reference inspection only. Automated typecheck, tests, production build, and device verification have not yet been run.


## Product simplification — wallet, payments and app decomposition — 2026-12-11

- Added XAU as a supported account currency so a bank gram-gold account can be recorded as an account balance rather than duplicated as a separate asset holding. Added XAU to the manual exchange-rate editor so the balance can be converted for TRY net-worth reporting when a rate is recorded.
- Added an explicit Assets-page note distinguishing bank-held currency/gold accounts from separately held physical gold, crypto, equities and funds.
- Collapsed manual exchange-rate maintenance, recurring payment templates, and income-allocation rules into optional sections within their respective product areas to reduce first-screen clutter.
- Extracted backup export/restore and local data-audit state/actions into `src/app/useBackupManager.ts`; extracted sidebar navigation into `src/app/AppSidebar.tsx`.
- Payment and wallet capabilities are now grouped in the same product destinations, but their domain records are not yet unified. In particular, `AssetHolding.accountId` remains informational; the net-worth calculation still treats holdings and account balances as independent contributions. This is explicitly open work, not a completed accounting fix.
- Verification: source-level inspection only. Automated typecheck, tests, production build, and device checks have not been run in this environment.


## XAU account / custody guard — 2026-12-11

- Clarified `AssetHolding.accountId` as a custody-account reference: the linked account represents available cash, while the holding represents a separately valued instrument.
- Excluded XAU-denominated balance accounts from the custody-account picker for standalone holdings. Bank gram-gold accounts are recorded directly as XAU account balances; physical gold and other standalone instruments remain holdings.
- Added a consolidated-net-worth regression test proving an XAU bank account converts to TRY through a recorded XAU/TRY rate.
- Verification: GitHub Actions succeeded on commit `2c56782f49830b16a5e122fefeec44208441aa10`: `npm install`, `npm test` (56 files / 362 tests), and `npm run build`. No device check has been performed.


## Transaction-tool separation — 2026-12-11

- Split CSV statement import and recurring/subscription detection into two independent, collapsed tools instead of presenting them as one combined utilities drawer.
- Moved category creation, editing, merging and archiving from the transaction history tools into Settings. Transaction history retains only transaction-specific bulk categorization and retroactive-rule actions.
- This keeps category taxonomy management in one predictable settings location while preserving quick categorization where it is needed during transaction review.
- Verification: GitHub Actions passed on the implementation commit: `npm install`, `npm test`, and `npm run build`. No device verification has been performed.


## Product simplification and ledger integration — 2026-12-11

- Added a single chronological Payments timeline covering manual obligations, saved card statement dues, estimated card dues, installment due portions, debt maturities and repayments, and recurring expense forecasts. Detailed statement/installment reconciliation remains available in a collapsed secondary section.
- Added duplicate-forecast suppression when a recurring occurrence is already represented by either a pending or paid manual obligation.
- Enforced custody-account rules for portfolio holdings: custody accounts must be active and non-credit; XAU balance accounts cannot be linked as custody accounts. Added repository validation, backup-restore validation, data-audit detection, and regression tests.
- Connected the existing atomic asset-trade repository to the Wallet & Assets UI. Users can record buys/sells, execution quantity/price, cash account, date, and separate fees. Principal changes account cash but remains excluded from realized income/expense; fee rows remain recognized expenses.
- Added full-sale closure: a zero-quantity closing valuation is persisted and the holding is soft-deleted at the trade's effective date, preserving historical net-worth treatment. Manual valuations and initial holdings still require positive quantities.
- Allowed a trade valuation to use the selected settlement account's currency even when the previous market valuation used another currency; the execution price is entered manually in the settlement currency.
- Centralized income-triggered and manual allocation transfer creation in one domain service. Planning responsibilities were audited: budgets, capital goals, allocation, and hypothetical growth simulation are distinct workflows; no safe feature deletion was identified.
- Extracted transaction entry/edit, payment, account, category, budget, and capital-goal workflows from `App.tsx) into focused action hooks. Earlier navigation and backup/audit extraction remains in place. The main component is smaller but still contains exchange-rate, debt, asset coordination, and other orchestration logic.
- Updated ROADMAP and this changelog; the roadmap contains current checkbox state only.

### Verification

- GitHub Actions on code commit `2a3c9a7fd86540305389ff1ee946b0b3b62d0f2e`: **58 test files passed, 375 tests passed; production TypeScript/Vite build passed.**
- Dependency vulnerability audit and repository-history secret scan passed.
- Merged into `main` via squash commit `aff2b9b5c60025d5a6bbade037b9387a65eed9c4`. The GitHub Pages PWA deployment completed successfully. Manual browser/device verification is still pending.


## Financial integrity guards and App decomposition — 2026-12-11

- Added dataset-level asset-trade validation: each active trade must have exactly one principal row and, when its metadata declares a fee, exactly one matching fee row. Orphan fee rows, missing fee rows, duplicate partners, and mismatched pairs are rejected.
- Backup validation now rejects incomplete trade pairs and trade rows referring to a missing holding. The read-only local data audit reports the same integrity failures instead of silently accepting a partial trade.
- Added a review warning when a positive XAU bank balance and a separate, unlinked 24k gram-gold holding coexist. The warning explicitly asks the user to compare quantities; it does not merge or delete records automatically.
- Extracted exchange-rate workflows, allocation-rule/manual-and-income-triggered execution, and transaction categorization/retroactive/bulk actions from `App.tsx` into focused hooks under `src/features/`. Linked debt and asset-trade ledger rows are excluded from ordinary category batch actions because their ledger invariants prohibit generic edits.
- Removed obsolete market-provider callback props that `AssetsPanel` no longer consumed; market discovery/history/refresh remain owned by the portfolio feature instead of being redundantly wired through `App.tsx`.
- Reduced `App.tsx` from 64,583 to 56,122 characters and from 1,114 to 954 lines while retaining it as the application composition root.
- Updated `ROADMAP.md` and `docs/asset-trade-accounting-design.md` to distinguish completed local protections from remaining remote-sync and accounting work.

### Verification

- GitHub Actions on code commit `30e2c272fb0ecea1043d15af9d602d48269e7635`: **58 test files passed, 379 tests passed, production TypeScript/Vite build passed.**
- Dependency vulnerability audit and repository-history secret scan passed.
- No manual PWA/browser or device verification has been performed for this increment.


## Product-model simplification audit — 2026-12-11

- Corrected the roadmap's previous claim that Payments was unified: the chronological timeline is a read projection, while obligations, debt contracts/repayments, card statements, transaction-embedded installments, and recurring templates remain separate source records.
- Recorded the distinction between valid accounting boundaries and duplicated product concepts. Account balances, card liabilities, and investment positions should share one financial-position view without being collapsed into one mutable balance.
- Added explicit audit work for payment source-of-truth consolidation, migration/reconciliation, portfolio model and custody relationships, planning workflow overlap, AssetsPanel complexity, CSS duplication, IndexedDB aggregate boundaries, and the opaque `compound-assets.zip` archive.
- No financial records, source models, or user data were migrated or deleted in this audit increment. The archive is intentionally not deleted until its contents and references can be inspected.
- This is a correction of scope and a decision checkpoint, not a claim that the product has already been simplified.


## Payment surface deduplication — 2026-12-11

- Removed 6.7 KB of repeated payment presentation from `ObligationsPanel`: card-statement due rows, recurring income/expense forecast rows, and a second installment calendar are no longer rendered there because the chronological payment view already presents them.
- Kept the underlying card statement and recurring schedule records intact, as well as the installment transfer-reconciliation and unreconciliation actions.
- Removed the separate manual installment paid/pending mutation path. Installment settlement is now controlled through actual bank-to-card transfer reconciliation, avoiding a second editable payment-status path that could disagree with the ledger.
- Kept legacy installments already marked paid out of the upcoming chronology, with a regression test.
- Removed now-unused panel props and App wiring. No payment, statement, recurring-template, or installment records were deleted or migrated.
- Verification: GitHub Actions validation, build, security scan, and PWA deployment were triggered for the code commits; results pending at checkpoint time.
