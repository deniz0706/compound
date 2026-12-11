## Asset market experience redesign — 2026-12-11

- The previous “type a symbol, then press a price-fetch button” flow is being retired as the primary asset-entry experience. It asks the user to know provider-specific codes and puts the market action in the wrong place.
- Target flow: choose an asset class, search/select a real market instrument from a provider-backed catalogue, then enter owned quantity. The app fills the instrument identity, native quote currency, current unit price, 24-hour movement, and seven-day chart where supported.
- Crypto and internationally quoted metals should use USD as their native quote currency; portfolio reporting should show both USD and TRY equivalents using a dated FX observation.
- Gold and silver require a physical spot feed and historical series. A tokenized-gold crypto quote is not a substitute for gram gold or retail coin prices. Retail premiums/spreads must be disclosed separately.
- Market data should refresh on entry and on a daily cadence with caching, freshness labels, rate-limit handling, and deduplicated valuation snapshots. Manual refresh and manual valuation remain fallbacks.
- Provider research: CoinGecko documents market discovery/search, USD market quotes, 24-hour percentage changes, and historical market-chart endpoints; the free Demo tier currently documents 100 requests/minute and 10,000 requests/month. Historical granularity and exact access remain plan-dependent. Bullion API documents daily gold/silver spot history, but is an authenticated API and explicitly says values are estimates, not executable quotes. These facts are not sufficient to enable a provider until access, terms, and app-side behavior are validated.
- No UI/provider implementation is claimed complete in this checkpoint; the current code still uses manual instrument entry and a user-triggered price button. Next implementation checkpoint must build the selector and history view, then validate real API responses and tests.

## Asset entry correction — unit price and calculated total — 2026-12-11

- Replaced the misleading total-value input with a unit-price input for both new holdings and valuation updates.
- Calculate the total portfolio value live from quantity × unit price, using the shared fixed-precision integer calculation used by saved valuations.
- Added a one-tap current unit-price lookup in create and update flows for BTC/ETH/SOL, 24k gram gold, and gram silver. The price source is retained with the dated valuation.
- Keep manual unit-price entry for BIST shares, funds, coin/22k gold, and other instruments without a validated live feed.
- Added regression coverage for direct quantity × unit-price calculation.
- Verification: GitHub Actions check pending; live provider and Android/PWA interaction still require device validation.

**Behavior boundary:** Total value is no longer an input the user must calculate. The user supplies quantity and unit price; the app calculates the total. Current-price lookup is available only for the explicitly supported instruments, not every asset.

## Implementation checkpoint — first automatic market-price refresh — 2026-12-11

- [x] Add CoinGecko TRY spot-price adapter for Bitcoin, Ethereum, and Solana.
- [x] Add XAUS TRY-per-gram spot pricing for 24k gram gold; derive gram silver from XAUS silver USD/troy-ounce spot × response USD/TRY rate ÷ 31.1034768, rejecting stale metal data and stale FX.
- [x] Use XAUS compact responses to avoid downloading the unused full FX table.
- [x] Add a one-tap “Fiyatları güncelle” action and automatically refresh supported assets when the portfolio screen opens; append dated valuation snapshots using the latest known quantity.
- [x] Preserve old valuation snapshots and label the source on each new snapshot.
- [x] Reject invalid/non-positive prices and reject metal responses explicitly marked stale.
- [x] Check the XAUS response contract against its published API documentation; correct silver pricing to convert USD/troy-ounce × USD/TRY ÷ 31.1034768 into TRY/gram, and reject stale FX.
- [x] GitHub Actions verification: 54 test files / 313 tests passed; TypeScript and production Vite build passed (commit `148a7935`).
- [ ] Confirm the live XAUS response in the app and test the updated portfolio flow on Android and iPhone PWA.
- [ ] Add BIST/fund and retail/coin gold price sources after licensing, accuracy, and terms review.

**Coverage boundary:** Automatic pricing currently supports BTC/ETH/SOL, 24k gram gold spot, and gram silver spot. Coin/22k retail gold, BIST equities, funds, and other assets remain manual. Spot prices are indicative and exclude dealer spreads/premiums. Refresh is user-triggered; no background schedule is implemented.

# COMPOUND — Changelog
## Implementation checkpoint — simplified assets and portfolio valuation UX — 2026-12-11

- [x] Rename the section's user-facing framing from “Altın ve varlıklar” to “Varlıklarım”; gold is one asset type rather than the organizing concept.
- [x] Make equity the default asset type and present equities, funds, crypto, gold, and other assets in one consistent flow.
- [x] Replace confusing unit-price entry with the user's intuitive inputs: quantity and total current value. The app derives the stored unit price internally for historical quantity × unit-price valuation.
- [x] Hide technical unit labels, purity fields, and instrument metadata from non-gold users; infer common quantity units from asset type.
- [x] Keep gold presets available only after the user selects gold.
- [x] Make valuation source and notes optional advanced details rather than required-looking form fields.
- [x] Change valuation updates to ask for the new total value, preserving the prior dated valuation snapshot.
- [x] Explain the key accounting boundary in plain language: this is a portfolio valuation view, not a bank/investment account; do not record the same money in both places.
- [ ] Verify TypeScript, full tests, production build, and PWA deployment in GitHub Actions.
- [ ] Review the new add/update flow on Android and iPhone PWA.

**Behavior boundary:** The storage model remains quantity × unit price with dated snapshots; only the user-facing workflow changes. Purchases/sales are still not linked to ledger cash movements, and automatic market prices are not provided.

\n## Implementation checkpoint — automatic inflation assumptions in growth simulator — 2026-12-11

- [x] Replace the zero-inflation default with a prefilled TCMB-based scenario; users no longer need to know an annual inflation rate to get a real-value estimate.
- [x] Add a clear source/method label and link to the TCMB Inflation Report 2026-IV (published 12 November 2026).
- [x] Apply the published path year by year: 2027 21%, 2028 13.5%, 2029 9%, then 5% medium-term target carried forward.
- [x] Preserve an explicit manual mode for users who want a constant custom annual inflation assumption.
- [x] Extend the compound-growth domain calculation to support a year-by-year inflation path and carry the final assumption forward.
- [x] Add regression tests for annual rate changes, carry-forward behavior, and invalid inflation paths.
- [ ] Verify strict TypeScript, all Vitest tests, production build, and PWA deployment in GitHub Actions.
- [ ] Check the source-label layout and scenario controls on Android and iPhone PWA.

**Behavior boundary:** The default is a dated snapshot of TCMB's published forecast/target path, not a live data feed and not a guarantee. The first three annual assumptions reflect TCMB year-end estimates for 2027–2029; the 5% medium-term target is used for later years. Manual mode applies one user-entered annual rate throughout the scenario. Offline use works because the assumptions are bundled with the app.


## Implementation checkpoint — inflation-aware growth simulator — 2026-12-11

- [x] Add an optional annual inflation assumption independently from nominal annual return.
- [x] Calculate nominal balances with monthly effective return and end-of-month contributions.
- [x] Deflate each future balance by the cumulative monthly inflation index to show purchasing power in today's TRY.
- [x] Deflate monthly contributions at their respective contribution dates and show real contributions and real gain separately.
- [x] Display nominal projected value, today's-TRY real value, nominal contributions/return, and inflation-adjusted contributions/real gain.
- [x] Add regression coverage for zero inflation, zero return, equal return and inflation, multi-year purchasing power, and invalid inflation assumptions.
- [x] Included in the passing GitHub Actions run: 53 test files / 305 tests and production build.
- [ ] Validate the simulator's usability and labels on Android and iPhone PWA.

**Behavior boundary:** Inflation is a user-entered scenario assumption, not a live inflation forecast. A zero default means no inflation adjustment until the user supplies an assumption. Results remain hypothetical and do not write to accounts or goals.

## Implementation checkpoint — manual gold and investment holdings — 2026-12-11

- [x] Add separate asset-instrument and dated valuation models; quantity is fixed to six decimal places and value is calculated with integer arithmetic.
- [x] Add presets for 24k/22k gram gold and quarter, half, full, and Cumhuriyet coins. Different purities and instruments have distinct identities and units.
- [x] Add manual holdings for equities, funds, crypto assets, and custom assets with user-defined instrument codes and units.
- [x] Add a dedicated “Altın & Varlıklar” screen to create holdings and append new quantity/price snapshots with currency, source, and effective timestamp.
- [x] Preserve valuation history and use the latest snapshot effective at each reporting date in current and six-month historical net worth.
- [x] Convert non-TRY valuation currencies using the applicable dated FX rate; report missing FX and missing asset prices separately, and flag stale FX rates and manual asset prices independently.
- [x] Keep archived holdings' valuation history valid in data audit while excluding them from current net worth.
- [x] Add IndexedDB v15 stores, local repository operations, sync outbox records, backup format v7 compatibility, and data-audit checks.
- [x] Add regression tests for exact quantity × price arithmetic, atomic persistence, stale-price warnings, and historical valuation snapshots.
- [ ] Link purchases and sales to cash/investment ledger movements. Until then, manually tracked holdings are standalone valuations and must not also be included in account balances.
- [ ] Add automatic market-price feeds; manual valuation remains the offline baseline.
- [ ] Verify the new screen and net-worth totals on Android and iPhone PWA after CI/build.

**Behavior boundary:** This is manual portfolio valuation, not brokerage/trading integration. It does not create buy/sell ledger transactions or automatically reconcile investment account cash. A holding's dated snapshot contains both quantity and unit price so changes to quantity do not rewrite earlier net-worth history.


## Implementation checkpoint — personal debts and receivables workflow — 2026-12-11

- [x] Add a dedicated “Borçlar & Alacaklar” navigation section separate from card statement obligations and payment reminders.
- [x] Add creation for money borrowed and money lent, including counterparty, principal, account/currency, opening date, optional due date, optional annual interest assumption, and notes.
- [x] Create the debt record and its principal-only cash movement atomically; borrowed principal enters the selected account without being counted as income, while lent principal leaves the account without being counted as expense.
- [x] Add partial repayment and collection forms with explicit principal, interest, and fee allocation, account/date selection, and category selection for recognized interest/fees.
- [x] Update the debt record and repayment ledger movement atomically; automatically mark the debt settled when principal reaches zero.
- [x] Show outstanding principal, counterparty, due date, interest assumption, and repayment history.
- [x] Keep debt records and linked ledger movements non-deletable through generic transaction paths so account balances, statistics, backup, and net-worth history cannot silently diverge.
- [ ] Add repayment schedule generation, due-date reminders specific to each debt, and automatic interest accrual/forecasting.
- [ ] Verify the full workflow in Android and iPhone PWA after CI/build passes.

**Behavior boundary:** The user-facing workflow now exists, but interest accrual and installment schedules are not automated. The annual rate is informational. All principal movements remain balance-sheet movements; only repayment interest and fees are recognized as income/expense.


## Implementation checkpoint — debt accounting and net-worth integration — 2026-12-11

- [x] Add transaction-level debt allocation metadata that distinguishes origination from repayment and splits principal, interest, and fees.
- [x] Treat borrowed principal and lent principal as balance-sheet movements, not realized income or expense.
- [x] Recognize only interest and fees from repayments in monthly dashboard cash flow, statistics, category breakdowns, and category budgets; full cash amounts still change account balances.
- [x] Include outstanding payables as liabilities and receivables as assets in consolidated net worth and six-month historical net-worth calculations, using each period's principal repayments and applicable FX rates.
- [x] Add atomic IndexedDB operations for creating a debt with its origination movement and posting a repayment with the updated debt record.
- [x] Require exact transaction ID, direction, amount, currency, and allocation-component matches; protect debt-linked ledger movements from generic save, bulk import, and deletion paths.
- [x] Validate origination and repayment links in backup restore and the read-only data audit.
- [x] Reject duplicate debt origination links and repayment dates earlier than the debt opening date.
- [x] Add regression tests for principal recognition, budget treatment, net-worth treatment, and atomic repository posting.
- [ ] Add the user-facing debt and receivable screens and repayment workflow.
- [ ] Add dated repayment schedules and interest accrual/forecasting. Interest-rate metadata is stored but does not accrue automatically.

**Behavior boundary:** This checkpoint implements the accounting and data layer, not a usable user-facing debt feature. Principal movements remain visible in account balances and net worth but do not inflate income or expense totals. Only repayment interest and fees affect realized income/expense statistics. Debt-linked transactions must be created/updated through the debt repository so ledger and debt records remain atomic.


## General debt and receivable foundation — 2026-12-11

- Added a separate debt domain model for payables (money owed) and receivables (money lent), distinct from credit-card liabilities and scheduled bill obligations.
- Captures counterparty, principal and currency, opening/due dates, optional annual interest assumption, fees, repayment allocations, outstanding principal, and settlement state.
- Enforces safe integer arithmetic, currency consistency, unique linked ledger transaction IDs, repayment component totals, and exact reconciliation between principal, repayments, and remaining principal.
- Added an IndexedDB v14 debts store, local repository with atomic origination/repayment writes and sync outbox entries, and added debts to the syncable record contract. Debt records cannot be deleted independently of their linked cash movements.
- Bumped backup format/database versions to 6/14 while retaining import compatibility for format 5 and earlier supported backups; validates debt records and their linked ledger transaction references.
- A user-facing debt and receivable workflow is now implemented. Repayment schedules and interest accrual/forecasting remain open; annual interest is stored as an assumption only and is not automatically accrued.
- Verification: automated CI/build pending.


## Quick expense capture — first usable home-screen flow — 2026-12-11

- Added a dedicated “Hızlı harcama” action to the dashboard.
- It opens the existing transaction sheet in quick mode, preselecting the most recently used active cash/bank account (or the first active cash/bank account).
- Quick mode asks for the amount, allows an optional category, and omits the required title field; the saved title is derived from the chosen category or defaults to “Harcama”.
- It writes through the existing canonical transaction repository and validation path; no parallel ledger or new persistence model was introduced. The full editor remains available.
- Extracted and tested last-used active cash/bank account selection and custom/built-in category-derived titles. Quick mode hides secondary tags/split fields, keeps the category optional, and disables the save button while the transaction is being persisted to prevent duplicate taps.
- Closing the entry sheet without submitting writes nothing; successful quick entries use the same IndexedDB transaction repository and offline path as full entries.
- Quick entry defaults to expense and today's date. Credit-card accounts are not selected as the default cash account.
- Verification: GitHub Actions passed 53 test files / 305 tests and the production TypeScript/Vite build. Physical 2–3 tap usability verification on Android and iPhone PWA remains pending.

## Product scope checkpoint — daily-use finance priorities — 2026-12-11

The roadmap and PRD now explicitly prioritize four missing product capabilities before optional connected-finance and AI work:

1. **Quick expense capture:** home-screen amount-first flow targeting 2–3 taps, using canonical ledger validation and offline persistence.
2. **General debts and receivables:** loans, money borrowed/lent, partial repayments, schedules, interest/fees, and correct net-worth treatment beyond card liabilities.
3. **Gold and asset holdings:** manual quantity and unit-price valuation with purity/instrument-aware units, provenance, and timestamps. Gold is an asset instrument, not an ISO currency; manual prices are the offline-first baseline.
4. **Inflation-aware simulator:** nominal projection beside inflation-adjusted purchasing power in today's TRY.

This is a planning/documentation update only; none of these four capabilities is marked implemented. Detailed implementation remains unchecked in ROADMAP until code and tests exist.

## Dashboard behavior update — selectable balance account — 2026-12-11

- Replaced the balance card's “Tüm hesaplar” navigation action with an inline account selector.
- The selector offers all accounts (consolidated TRY net worth) or one active account; selecting an account updates only the balance card without navigating away or filtering other dashboard metrics.
- Individual balances use the account's own currency. Credit-card accounts are explicitly labelled as card debt, following the domain's positive-liability balance convention.
- Archived accounts are excluded from the selector; if a selected account is archived/deleted, the display safely falls back to all accounts.
- Verification: source and documentation commits created; automated CI/build and device visual verification pending.

## UI checkpoint — dashboard responsive layout and account shortcut — 2026-12-11

- Improved dashboard balance card, section headings, statistic cards, spendable balance strip, lower panels, and net-worth history text wrapping on narrow screens.
- Made the “Tüm hesaplar” balance-card control a real button and wired it to the Accounts tab.
- Added visible keyboard focus treatment and responsive spacing without changing financial calculations or account data.
- Verification: source and documentation commits created; automated CI/build and target-device visual verification pending.

## UI checkpoint — show reciprocal exchange-rate direction — 2026-12-11

- Updated exchange-rate history to show both the stored quote and its inverse for every currency pair.
- A TRY-based rate now also shows the foreign currency's TRY equivalent; the reverse direction is shown when the stored pair is foreign-to-TRY.
- Reciprocal values are calculated from the stored fixed-precision rate using integer arithmetic. No duplicate rate records are created and the original historical snapshot remains unchanged.
- Verification: source and documentation commits created; CI/build verification pending.

## UI checkpoint — Settings and archive responsive polish — 2026-12-11

- Reworked the reminder settings card with a clearer heading, status treatment, readable explanatory copy, and vertically stacked controls on narrow screens.
- Applied consistent spacing and content hierarchy to the local backup, integrity audit, and restore cards.
- Replaced the archive's narrow icon-sized delete button styling with a dedicated text action that keeps “Kalıcı sil” on one line and uses a two-column action layout on small screens.
- No financial data model or deletion semantics changed; permanent deletion still requires explicit confirmation.
- Verification: source changes committed; automated CI/build and target-device visual verification are pending.

Bu dosya, tamamlanan uygulama kontrol noktalarını ve doğrulama kayıtlarını kronolojik olarak tutar. Gelecek işler ve MVP kapsamı `ROADMAP.md` içindedir.

## Implementation checkpoint — 2026-12-09

- [x] Record local-only v1 boundary and sync-ready record contract (UUID, timestamps, soft-delete tombstone, future owner ID).
- [x] Define currency minor-unit storage and RLS requirement before any cloud data is introduced.
- [x] Commit React + TypeScript + Vite application scaffold and responsive COMPOUND dashboard shell.
- [x] Add Capacitor configuration with finalized Android application ID `com.deniz0706.compound`.
- [x] Add PWA manifest/service-worker setup for browser and iPhone Home Screen installation.
- [x] Add integer-minor-unit money primitives and initial unit tests.
- [x] Add IndexedDB schema and transaction repository with soft-delete support.
- [x] Install dependencies and run typecheck, tests, and production build (latest GitHub Actions verification passed).
- [ ] Generate the Android project, build and install a debug APK on the target device.
- [x] Implement actual account and transaction screens/forms backed by IndexedDB.
- [ ] Generate and securely back up the private release keystore before the first signed release APK.

The source scaffold and local finance flows are committed. The latest GitHub Actions verification on commit `214a96e9743bbb9524c6734094ef990e408ca776` passed tests and the production build, and the PWA deployment succeeded. The Android APK job was skipped because this was not a version-tagged release or manual release build. Physical-device validation and the signed-APK in-place upgrade test remain open.


## Implementation checkpoint — local finance flows

- [x] Add account domain model and versioned IndexedDB accounts store (database v2 migration preserves v1 transactions).
- [x] Add account repository with soft deletion.
- [x] Add account creation form with opening balance and TRY/USD/EUR selection.
- [x] Add income/expense entry form backed by IndexedDB.
- [x] Show persisted account balances, monthly income/expense, and recent transaction history.
- [x] Prevent deleting an account that still has linked transactions.
- [x] Add a single GitHub Actions verification workflow for tests and production build.
- [x] Confirm CI results; GitHub Actions test and production-build workflow is verified.
- [ ] Run the app on a physical Android device and validate browser/PWA persistence.


## Implementation checkpoint — transaction workflows

- [x] Add same-currency account transfers; source decreases and destination increases without changing total assets.
- [x] Prevent self-transfers and require a distinct destination account.
- [x] Add initial income and expense category choices.
- [x] Add transaction editing while preserving the original record ID and creation timestamp.
- [x] Derive currency fraction digits from the runtime's ISO currency metadata instead of hardcoding TRY/USD/EUR/JPY/KWD.
- [x] Add tests for currency precision and transfer validation.
- [x] Confirm GitHub Actions test/build result and resolve any failures.
- [x] Add transaction search by title/category/account and filters by type/account.
- [x] Add monthly category-budget domain model, validation, IndexedDB v3 migration, and repository.
- [x] Build monthly TRY budget creation, editing, deletion, and actual-vs-limit UI.
- [x] Add custom income/expense category management with duplicate validation and protected historical references.


## Implementation checkpoint — first-use and amount-entry polish

- [x] Parse Turkish and international decimal input into integer minor units without floating-point arithmetic.
- [x] Respect each ISO currency's supported decimal precision during amount entry.
- [x] Guide users to create their first account before opening a transaction form when no account exists.
- [x] Verify the latest parser and onboarding changes through GitHub Actions.


## Implementation checkpoint — obligations and spendable balance

- [x] Add validated obligation records with due date, amount/currency, optional account association, and pending/paid/cancelled status.
- [x] Add IndexedDB v5 migration and repository with soft deletion; prior stores remain intact.
- [x] Add obligation creation, paid/pending status changes, and deletion UI.
- [x] Calculate reserved and spendable balances independently for each currency, without implicit FX conversion.
- [x] Surface the TRY spendable estimate on the overview dashboard.
- [x] Confirm GitHub Actions test/build on this checkpoint.
- [ ] Validate obligations and balance figures on the Android target device.

**Important behavior:** marking an obligation paid releases its reservation. The user must also record the actual outgoing transaction; the app does not silently change an account balance.


## Implementation checkpoint — credit-card liabilities

- [x] Expose credit-card account type in account creation.
- [x] Treat card purchases as increases in outstanding debt and refunds as decreases.
- [x] Treat transfers into a card account as repayments that reduce debt.
- [x] Exclude credit-card balances from assets and spendable cash; subtract card debt when displaying TRY net worth.
- [x] Add unit tests for purchases, repayments, refunds, soft-deleted movements, and currency isolation.
- [x] Verify this checkpoint in CI; [ ] physical Android device validation remains open.
- [x] Add configurable card statement closing/due days and estimated minimum payment settings.
- [ ] Generate statement-period obligations from actual card movements and support installment schedules.


## Implementation checkpoint — 2026-12-10

- [x] Publish the PWA through GitHub Pages; user verified it on iPhone and tablet.
- [x] Add responsive navigation behavior: phone and portrait tablet use a hamburger drawer; landscape tablet and desktop keep the sidebar visible.
- [x] Keep the landscape tablet sidebar independent from main-page scrolling (CSS sticky sidebar with its own overflow).
- [x] Add recurring expense projections to the payment calendar using the existing 90-day forecast engine. Forecast rows are explicitly informational and do not create obligations, reserve funds, or change balances.
- [x] Correct the obligation overflow regression test so it actually exercises aggregate reserved-amount overflow.
- [x] Verify the latest test/build workflow after the regression-test correction and payment-calendar projection change.
- [ ] Confirm the landscape tablet sidebar remains stationary on a long page after the latest PWA deployment.
- [x] Implement allocation execution and reconciliation against real account transfers, without silently moving money.

- [x] Add a tested monthly savings-rate calculation; display the result on the overview dashboard, including negative rates when expenses exceed income and a null state when no income is recorded.

- [x] Add tested monthly savings-rate calculation and show it on the overview dashboard.
- [x] Add a six-month TRY net-worth history reconstructed from account opening balances and dated movements; current month is measured through today, and foreign-currency conversion is intentionally excluded.

- [x] Add an explicit allocation execution form: user enters the distributable amount, selects a source account and goal accounts, previews the split, and confirms before transfer records are created.
- [x] Validate both destination goals and available source balance; persist grouped transfers atomically so partial allocation cannot be recorded.
- [x] Verify allocation execution and atomic rollback on the latest CI run; [ ] test it with real account data on Android/iPhone.
- [x] Show a recent history of user-confirmed allocation transfers with source and destination accounts, amounts, and dates.

## Implementation checkpoint — historical multi-currency net worth

- [x] Extend six-month net-worth history to include every active account regardless of native currency.
- [x] Convert each historical balance using the latest saved rate effective at that month's cutoff; future rates are never applied retroactively.
- [x] Support direct and inverse rate pairs through the shared fixed-precision conversion function.
- [x] Flag missing historical currencies per month and suppress misleading totals in the chart.
- [x] Confirm the latest app verification and PWA deployment workflows complete successfully; [ ] physical Android validation remains open.
- [x] Add automatic rate-provider integration with source timestamps and explicit stale-rate handling.

## Implementation checkpoint — automatic reference FX import

- [x] Add a no-key Frankfurter adapter pinned to the ECB reference-rate series.
- [x] Fetch a TRY-based snapshot for supported currencies on explicit user request; no background polling or hidden network activity.
- [x] Preserve the provider's observation date separately from the import timestamp and store the source attribution.
- [x] Upsert the same provider pair/date rather than creating duplicate daily rows; manual rates remain separate and take precedence on matching dates.
- [x] Add validation, HTTP-error, persistence, idempotency, and manual-override tests.
- [x] Verify the latest CI and PWA deployment workflows.
- [x] Warn on consolidated net worth when an applicable FX observation is more than five calendar days old; retain the calculated total while clearly flagging stale currencies.


## Implementation checkpoint — portable local backup and restore

- [x] Export every IndexedDB store, including soft-deleted records and sync metadata, into a versioned JSON backup.
- [x] Validate backup format, record metadata, financial amounts, domain rules, and account references before restore.
- [x] Add atomic restore in replace mode and collision-safe merge mode; merge refuses duplicate IDs without overwriting existing records.
- [x] Add Settings UI for export, file validation, merge, and explicitly confirmed replace.
- [x] Verify backup tests, Android verification workflow, and PWA deployment in CI.
- [ ] Test export/import round-trip on Android and iPhone, including a backup moved between devices.


## Implementation checkpoint — repository-level financial integrity

- [x] Validate transaction source/destination accounts exist, are active, and use the transaction currency inside the repository write transaction.
- [x] Validate linked payment obligations against an active account and matching currency.
- [x] Prevent account deletion while active transactions, obligations, capital goals, or recurring templates reference it.
- [x] Add repository tests for missing accounts, currency mismatches, and deletion protection.
- [x] Verify all tests/builds in CI; [ ] exercise backup round-trip on Android and iPhone.
- [x] Extend integrity checks to custom category and budget references and provide a read-only local data audit.


## Implementation checkpoint — local data integrity audit

- [x] Add a read-only, consistent IndexedDB snapshot audit covering account references, currency matches, categories, capital-goal links, recurring templates/occurrences, and duplicate FX snapshots.
- [x] Surface audit totals and individual findings in Settings without automatically modifying any financial record.
- [x] Add tests for clean data, missing accounts, archived-account references, currency mismatches, duplicate recurring occurrences, and duplicate exchange-rate snapshots.
- [x] Verify CI; [ ] run the audit against real device data before planning guided repair actions.


## Implementation checkpoint — local data audit hardening — 2026-12-10

- [x] Read all nine IndexedDB stores through one consistent read-only transaction.
- [x] Validate stored records with their domain validators without mutating data.
- [x] Detect missing, archived, currency-mismatched, and unsupported account references.
- [x] Detect missing custom categories and duplicate active custom categories.
- [x] Detect duplicate active capital-goal account assignments.
- [x] Detect duplicate recurring occurrences and inconsistent recurring-template references.
- [x] Detect duplicate exchange-rate snapshots for the same pair and effective timestamp.
- [x] Detect duplicate active monthly budgets for the same category and calendar month.
- [x] Add a regression test for duplicate monthly budgets.
- [ ] Test the audit and backup/restore flows on physical Android and iPhone devices.
- [ ] Add safe, user-confirmed repair suggestions; never auto-repair financial records.


## Implementation checkpoint — conflict-safe sync policy prototype — 2026-12-10

- [x] Define pending mutation envelope with stable operation ID, record identity, base version timestamp, and local snapshot.
- [x] Permit push only when the remote version still matches the local edit's base version.
- [x] Treat a matching remote local-version timestamp as an idempotently applied mutation.
- [x] Preserve local and remote snapshots as an explicit conflict when both sides changed.
- [x] Treat a missing remote record after an existing base version as a conflict, not an implicit recreate.
- [x] Add pure domain tests for create, safe update, already-applied retry, concurrent edit, missing remote record, and invalid envelope.
- [x] Build durable IndexedDB outbox and conflict store with atomic local writes.
- [x] Design Supabase schema, RPC/edge validation, RLS policies, and two-user authorization tests.
- [ ] Connect authentication and cloud transport only after a Supabase project is configured.
- [ ] Test offline edits, retries, conflict review, and Android/iPhone convergence.


## Implementation checkpoint — durable local sync storage — 2026-12-10

- [x] Upgrade IndexedDB schema to v10 without clearing existing stores (migration creates both new stores and indexes).
- [x] Add durable `syncOutbox` and `syncConflicts` stores with query indexes.
- [x] Add an atomic persistence primitive that writes a financial record and its outbox operation in one IndexedDB transaction.
- [x] Capture the exact previous `updated_at` as the mutation base version; new records use a null base.
- [x] Add outbox retry metadata, acknowledgement removal, and explicit conflict persistence/list/removal.
- [x] Include pending mutations and unresolved conflicts in portable backup/restore, with backup format v2.
- [x] Add tests for create/edit base versions, retry attempts, acknowledgements, and conflict retention.
- [x] Migrate financial repository writes and soft-deletes to the atomic persistence primitive, including grouped transfer batches and provider imports.
- [x] Add a dedicated v9-to-v10 migration regression test proving existing account data survives and both sync stores are created.
- [x] Run CI and verify the migration test on the latest commit.
- [ ] Add authenticated server transport, idempotent server mutation endpoint, pull cursor, and explicit conflict review UI.


## Implementation checkpoint — repository outbox coverage — 2026-12-10

- [x] Queue account, budget, category, capital goal, allocation rule, obligation, recurring template, exchange-rate and transaction mutations.
- [x] Queue soft deletions as tombstone snapshots rather than physically removing records.
- [x] Keep account/obligation validation and their outbox writes in the same IndexedDB transaction.
- [x] Keep transaction edits, recurring occurrence creation + template advancement, and goal-allocation transfer batches atomic with their outbox envelopes.
- [x] Queue ECB provider-rate imports as an atomic snapshot batch.
- [x] Require the exact operation ID, not only a matching timestamp, to recognize an acknowledged remote retry.
- [x] Add transaction repository regression checks for queued creates and deletions.
- [x] Add repository-level regression checks for account, transaction, obligation and recurring-operation outbox writes.
- [x] Order queued mutations by per-record version dependencies, including equal creation timestamps.
- [x] Verify the full CI build on the latest commit.
- [ ] Add server-side idempotency ledger, authenticated push/pull API, cursor checkpoints, and conflict resolution UI.


## Implementation checkpoint — Supabase server foundation — 2026-12-10

- [x] Add an owner-scoped generic record table with per-record revisions and a monotonic pull sequence.
- [x] Enable RLS and restrict authenticated clients to reading only their own records and operation receipts.
- [x] Revoke direct client mutation privileges; route writes through an authenticated security-definer RPC.
- [x] Add per-owner transaction serialization plus per-record locking and optimistic base-version checks; owner serialization keeps paginated pull cursors commit-ordered.
- [x] Add an idempotency receipt ledger; exact retries return the original accepted revision and altered reuse is rejected.
- [x] Preserve soft-delete tombstones on the server.
- [x] Document project setup and the required two-user isolation / conflict / retry verification matrix in `SUPABASE-SETUP.md`.
- [x] Add pgTAP database tests for owner isolation, same-UUID separation, exact retry/idempotency, and direct-write denial.
- [x] Reject null record types and null mutation timestamps at the server RPC boundary.
- [x] Run `supabase test db` against a local Supabase stack and fix SQL/test failures (local Supabase DB workflow passed).
- [ ] Apply and test the SQL migration in a real Supabase project with two separate users.
- [ ] Implement the Supabase client adapter, auth flow, pull pagination/checkpoint, and safe retry worker.
- [ ] Build the conflict review UI and perform Android ↔ iPhone end-to-end tests.

Latest complete app verification before the SQL-only migration/docs changes: GitHub Actions verify passed (tests and production build) on commit `3cb0c3e`. APK production was skipped as expected because this was not a versioned release.


## Implementation checkpoint — FX freshness guard — 2026-12-10

- [x] Flag currencies whose selected direct or inverse FX snapshot is more than five calendar days older than the reporting instant.
- [x] Keep the consolidated total visible but disclose stale currencies; missing-rate completeness remains a separate condition.
- [x] Add regression tests for stale rates and the five-day freshness boundary.
- [x] Verify TypeScript, tests, and production build through GitHub Actions.
- [x] Verify the PWA deployment workflow completes for the same commit.


## Implementation checkpoint — Supabase DB CI and card statement foundation — 2026-12-10

- [x] Add a GitHub Actions workflow that boots an isolated local Supabase stack and runs `supabase test db` on Supabase changes and pull requests.
- [x] Extend the pgTAP suite to assert anonymous callers cannot execute the mutation RPC.
- [x] Fix the pgTAP dollar-quote delimiter and verify the full local Supabase database workflow passes (13 checks).
- [x] Add pure card-statement period calculation for configured closing and due days.
- [x] Calculate statement liability at the closing date using opening balance and posted movements up to that date; ignore future and soft-deleted movements.
- [x] Show the latest calculated statement date, balance, and due date in the account list.
- [x] Add regression tests for close-day boundaries, due dates, refunds, repayments, future purchases, deleted movements, and minimum-payment estimate.
- [x] Verify the latest app tests, TypeScript check, and production build in GitHub Actions.
- [x] Add explicit statement payment reconciliation and statement-level actual minimum due entry.
- [x] Add statement history and support multiple statement cycles without double-counting repayments.


## Implementation checkpoint — Phase 0: stable categories, Istanbul dates, and feature boundaries — 2026-12-10

- [x] Replace category labels in transaction, budget, and recurring records with stable category IDs.
- [x] Seed the 13 built-in categories with fixed IDs and metadata; preserve custom categories and create fallback entities for legacy labels.
- [x] Add parent/child hierarchy, color, icon, order, archive state, and system-category metadata.
- [x] Add category rename, archive, and merge operations; merge updates transaction, budget, and recurring references atomically.
- [x] Block category merges that would create duplicate monthly budgets instead of silently producing ambiguous limits.
- [x] Include descendant spending in a budget when the user enables that option.
- [x] Upgrade IndexedDB to v11 with an atomic legacy name-to-ID migration; migrate pending outbox and conflict snapshots too.
- [x] Upgrade portable backup format to v3 and convert v1/v2 category names during import.
- [x] Add migration regression coverage for successful conversion and complete rollback on a forced failure.
- [x] Add Europe/Istanbul calendar-day/month helpers and stable date-only timestamp conversion; replace production UTC-slice date extraction in the inspected domain, dashboard, backup, and app paths.
- [x] Extract category management, category picker, transaction row/filtering, and local financial-data loading into feature components/hooks; keep transaction filtering pure in the domain layer.
- [x] Add Vitest coverage for category IDs, descendant budgets, transaction filters, Istanbul day/month boundaries, legacy backup conversion, and migration rollback.
- [x] Verify strict TypeScript/production build and test suite in GitHub Actions: 32 test files, 162 tests passed on commit 0b1199bf1097c140b10c2a59c52409eeec2357f0.
- [ ] Continue decomposing remaining page-level JSX out of App.tsx before adding automation flows.
- [ ] Device-check migration from an actual pre-v11 install and test export/restore on Android and iPhone PWA.

## Implementation checkpoint — growth simulator extraction — 2026-12-10

- [x] Extract the growth simulator page UI into `src/features/growth/GrowthSimulatorPanel.tsx`.
- [x] Keep its input state in the app shell so switching tabs does not reset the user's simulation values.
- [x] Verify the change through GitHub Actions: tests and production build passed on commit `5ff3d5b57c4552532b68adacffa9a0d6bcb226b7`.
- [ ] Continue extracting remaining page-level JSX from `src/app/App.tsx`; this is one completed slice, not completion of the modularization task.


## Implementation checkpoint — exchange rates panel extraction — 2026-12-10

- [x] Extract the Döviz & Kurlar page UI into `src/features/exchange/ExchangeRatesPanel.tsx`; keep exchange-rate persistence, validation, provider synchronization, and deletion logic in the app shell.
- [x] Preserve the existing form fields, currency choices, history display, source disclosure, and user actions without changing financial behavior.
- [x] Verify GitHub Actions tests and production build on commit `984a5d6820b5485a541a2409991ef0a9f1c10421`.
- [x] Confirm the PWA deployment workflow completes on commit `a4a3ec20015522c2bd3617ad3741b6e28761b023` (PWA build/deploy succeeded).
- [ ] Test manual rate creation, provider-rate import, and rate deletion on Android/iPhone.
- [ ] Continue extracting remaining page-level JSX from `src/app/App.tsx`; modularization is still in progress.


## Implementation checkpoint — recurring transactions panel extraction — 2026-12-10

- [x] Extract the recurring income/expense page UI into `src/features/recurring/RecurringTransactionsPanel.tsx`.
- [x] Keep recurring-form state, persistence, occurrence generation, auto-post processing, and user actions in the app shell; the extracted panel receives state and callbacks.
- [x] Preserve the existing recurring form fields, account/category filtering, due-item actions, 90-day forecast, and recurring-template controls without changing ledger behavior.
- [x] Verify tests and production build through the PWA build/deploy workflow on commit `a4a3ec20015522c2bd3617ad3741b6e28761b023`.
- [ ] Test recurring template creation/editing, pause/resume, skip, manual posting, and auto-post behavior on Android/iPhone.
- [ ] Continue extracting remaining page-level JSX from `src/app/App.tsx`; modularization is still in progress.


## Implementation checkpoint — multi-page feature extraction batch — 2026-12-10

- [x] Extract the capital goals page into `src/features/goals/CapitalGoalsPanel.tsx`; preserve live account-derived progress, six-month history, monthly contribution estimates, and recurring transfer-template creation.
- [x] Keep capital-goal form state and persistence in the app shell; move presentation and read-only goal calculations into the feature panel.
- [x] Extract the monthly budget page into `src/features/budgets/BudgetPanel.tsx`; preserve TRY monthly limits, descendant-category spending, history-based suggestions, trend warnings, and edit/delete actions.
- [x] Keep budget persistence and suggestion application in the app shell; the panel receives explicit callbacks.
- [x] Extract data/security settings into `src/features/settings/SettingsPanel.tsx`; preserve reminder controls, local backup export, read-only audit results, backup validation, merge, and replace flows.
- [x] Remove page-only imports from `App.tsx` after moving their presentation logic.
- [x] Verify strict TypeScript, all Vitest tests, and production build in GitHub Actions on commit `0057e46aa27863ab8cf0ad0fac00f10265dd55a1`; all 43 test files / 229 tests passed.
- [x] Confirm the PWA build and GitHub Pages deployment succeeded for the same commit.
- [ ] Test goal creation/contribution-template creation, budget suggestions/editing, and backup/audit flows on Android/iPhone.
- [ ] Continue extracting the remaining page-level JSX from `src/app/App.tsx`; modularization is not complete.


### Additional extraction in the same modularization batch

- [x] Extract the obligations/payment calendar page into `src/features/obligations/ObligationsPanel.tsx`; preserve manual obligations, payment-state toggles, installment status, recurring projections, and card-payment maintenance tools.
- [x] Keep obligation and installment persistence in the app shell; the panel receives data and callbacks.
- [x] Extract the income allocation page into `src/features/allocation/AllocationPanel.tsx`; preserve monthly reservation preview, percentage rules, explicit transfer preview, target selection, and executed-transfer history.
- [x] Keep allocation validation, atomic transfer execution, and persistence in the app shell.
- [x] Verify the complete extraction batch in GitHub Actions after the latest code commit (`0057e46aa27863ab8cf0ad0fac00f10265dd55a1`); tests and production build passed.
- [ ] Test payment, installment, and allocation execution flows on Android/iPhone.


## Implementation checkpoint — transaction/account UI extraction and card statement history — 2026-12-10

- [x] Extract the account page UI into `src/features/accounts/AccountsPanel.tsx`; keep account creation, archive/restore, permanent deletion, and persistence callbacks in the app shell.
- [x] Extract the transaction entry sheet into `src/features/transactions/TransactionEntrySheet.tsx`; preserve edit, split categories, tags, installment settings, category suggestions, and quick-repeat behavior.
- [x] Extract transaction search, filters, pagination, and row rendering into `src/features/transactions/TransactionListPanel.tsx`.
- [x] Extract statement import, SMS/subscription tools, uncategorized bulk assignment, retroactive category rules, and category management into `src/features/transactions/TransactionToolsPanel.tsx`.
- [x] Keep financial writes, import/undo operations, recurring-template creation, and category mutations in the app shell through explicit callbacks.
- [x] Add ledger-derived six-cycle credit-card statement history; each period is calculated at its own closing date, so repayments affect only the periods after they occur.
- [x] Show each calculated statement cycle, payment due date, and percentage-based minimum-payment estimate in the account panel. These are COMPOUND ledger calculations, not imported bank-issued statements or actual minimum dues.
- [x] Add regression tests for multi-cycle dates, repayments between cycles, account creation date boundaries, and invalid history counts.
- [x] Verify strict TypeScript, all Vitest tests, and production build in GitHub Actions on commit `0ebc4be615ff81433fcc9fa12b9b046cf5335a57` (46 test files, 249 tests passed).
- [x] Confirm PWA build and GitHub Pages deployment for commit `0ebc4be615ff81433fcc9fa12b9b046cf5335a57`.
- [ ] Test account creation/archive/restore, transaction entry/edit/split, import/undo, and card statement history on Android and iPhone.
- [x] Extract the overview dashboard and income-allocation prompt from `src/app/App.tsx`; keep metrics, persistent state, and ledger actions in the app shell.
- [x] Persist bank-reported actual minimum payment per statement and add explicit statement-payment reconciliation/history without double-counting card repayments.


**Verification note:** The combined account/transaction UI extraction, overview extraction, and card statement implementation are included in commit `0ebc4be615ff81433fcc9fa12b9b046cf5335a57`. GitHub Actions passed all 46 test files / 249 tests, strict TypeScript, production build, and GitHub Pages deployment. The Android APK job was skipped because this was not a version-tagged release or manual release build; no new APK was produced.


## Implementation checkpoint — remaining app-shell UI extraction — 2026-12-10

- [x] Extract the overview dashboard page into `src/features/dashboard/OverviewPanel.tsx`; keep dashboard metrics and ledger actions in the app shell.
- [x] Extract the income-allocation suggestion dialog into `src/features/allocation/IncomeAllocationPrompt.tsx`; preserve obligation-first allocation preview and user-confirmed execution.
- [x] Remove dashboard-only imports and the obsolete app-shell empty-state helper after extraction.
- [x] Keep route composition, navigation, persistent form state, repositories, and financial actions in `App.tsx`.
- [x] Resolve the overview metrics prop mismatch and remove obsolete imports/helpers reported by the first strict TypeScript build.
- [x] Verify the latest combined extraction and type-fix commit through GitHub Actions on `0ebc4be615ff81433fcc9fa12b9b046cf5335a57`; all 249 tests and the strict production build passed.
- [x] Verify the latest PWA deployment after CI passes (`0ebc4be615ff81433fcc9fa12b9b046cf5335a57`).
- [x] Add bank-confirmed statement balance and actual minimum-payment entry, plus explicit repayment reconciliation against existing ledger transfers.
- [x] Ensure reconciliation does not create or duplicate a ledger movement; add a safe unmatch action.
- [x] Keep estimated ledger-derived statement history visibly distinct from bank-confirmed statement records.


## Implementation checkpoint — bank-confirmed card statements — 2026-12-10

- [x] Add a validated card-statement record containing the bank-reported statement balance, actual minimum due, closing date, due date, and reconciled repayment references.
- [x] Upgrade IndexedDB to v13 with indexed `cardStatements` storage without clearing existing financial stores.
- [x] Add repository-level validation for active credit-card accounts, currency, unique account/closing-date records, and ledger-backed repayment transfers.
- [x] Reconcile existing card repayment transfers against a statement without creating another transaction or reducing the card balance twice.
- [x] Prevent aggregate allocations from exceeding either the source repayment transfer or each statement balance.
- [x] Allow users to undo a statement match without deleting or changing the underlying ledger transfer.
- [x] Protect statement history during account deletion; permanent account deletion tombstones linked statement records.
- [x] Include statement records and their sync mutations in backup format v5, restore validation, and the read-only local data audit.
- [x] Add card statements to the local sync outbox contract and add the Supabase allowlist migration plus pgTAP coverage (14 database assertions passed on the migration test run).
- [x] Add domain, repository, migration, backup, account-deletion, and audit regression tests.
- [x] Verify the latest full Vitest suite, strict TypeScript check, and production build after migration-test updates and repository hardening: 46 test files / 249 tests passed on `0ebc4be615ff81433fcc9fa12b9b046cf5335a57`.
- [x] Verify the latest PWA deployment on `0ebc4be615ff81433fcc9fa12b9b046cf5335a57`.
- [ ] Test real bank statement entry, repayment reconciliation/unmatching, and backup restore on Android and iPhone.
- [x] Allow one repayment transfer to be allocated across multiple statement balances, including repeated partial allocations, while enforcing the aggregate transfer limit.
- [x] Show remaining bank-confirmed minimum dues in the payment calendar as informational rows; matched repayments reduce the displayed due amount without creating a reservation.
- [x] Compare each bank-reported statement balance with COMPOUND's ledger-derived balance and show the difference.
- [x] Include other card-related debts in the statement liability model.
- [x] Add automatic installment-payment reconciliation against card repayment transfers, including partial matching and safe unmatching.

**Behavior boundary:** Statement balances and actual minimum dues are user-entered bank-reported values. They do not alter the account ledger. Reconciliation only allocates an already-recorded transfer to statement balances; it never creates another ledger movement. One transfer may be split across statements, but aggregate allocations cannot exceed the original transfer or any statement balance. Calendar rows are informational and do not create obligations or reserve funds. The Supabase migration and 14 pgTAP assertions passed locally in GitHub Actions; no hosted Supabase project has been configured or modified. Physical Android/iPhone verification remains pending.


## Implementation checkpoint — card installment reconciliation and itemized statement debts — 2026-12-10

- [x] Extend installment parts with references to existing card repayment transfers; preserve compatibility with older installment records.
- [x] Automatically match a user-selected real bank-to-card repayment transfer to the oldest installments already due on that transfer date.
- [x] Support partial installment matches and distribute one transfer across multiple due installment parts without exceeding the source transfer amount.
- [x] Make repeated reconciliation idempotent and merge repeated partial references instead of duplicating a transfer reference.
- [x] Add a safe unmatch action that removes installment evidence while preserving the original ledger transfer.
- [x] Keep statement-level reconciliation and installment-level matching as overlapping views of the same payment evidence; neither creates a ledger movement or changes the card balance.
- [x] Prevent a partially matched installment from being marked fully paid manually.
- [x] Add validation for installment payment references, duplicate transfer IDs, partial/full status consistency, and per-installment over-allocation.
- [x] Extend portable backup validation to verify installment repayment references against real card transfers and source accounts.
- [x] Extend the read-only local data audit to detect invalid installment repayment references and transfer over-allocation.
- [x] Add bank-statement itemization for other card-related debt components (installments, cash advance, fees, interest, other).
- [x] Keep itemized other debts inside the bank-reported statement balance; they are a breakdown, not an additional liability added on top of the statement total.
- [x] Preserve itemized debt components through the existing statement record, backup, and sync record contract without a destructive database migration.
- [x] Verify strict TypeScript, all 47 Vitest files / 259 tests, and production build through GitHub Actions on commit `5938fb08ed3b391639595743a080e2d40c17c47b`.
- [x] Verify the PWA build and GitHub Pages deployment for commit `5938fb08ed3b391639595743a080e2d40c17c47b`.
- [ ] Test installment auto-match/unmatch and other-debt itemization with real card data on Android and iPhone.

**Behavior boundary:** An installment match is evidence that a part of a card purchase was paid by an existing transfer. Statement reconciliation is another view of that same transfer; the two views overlap and must not be summed as separate cash payments. Installment matches across parts are capped by the source transfer amount. Other-debt line items are included within, never added to, the bank-reported statement total.

## Implementation checkpoint — recurring workflow extraction and one-off income planning — 2026-12-10

- [x] Move recurring form state, validation, save/edit, manual record, skip, pause/resume, delete, and capped auto-post orchestration out of `src/app/App.tsx` into `src/features/recurring/useRecurringTransactions.ts`.
- [x] Reduce `src/app/App.tsx` from 1,499 to 1,409 lines; this is one modularization slice, not completion of App.tsx decomposition.
- [x] Add one-time dated income/expense schedules alongside weekly, monthly, and yearly schedules.
- [x] Include one-off expected income in the existing 90-day forecast and cash-flow projection without changing actual balances before posting.
- [x] Keep one-off auto-post disabled by default; manual confirmation remains available, with automatic posting only when explicitly enabled by the user.
- [x] Complete one-off schedules after their single occurrence and preserve duplicate-safe repository posting.
- [x] Add domain and IndexedDB repository regression tests for one-off income forecasting, completion, and single-use posting.
- [x] Verify strict TypeScript, all 48 Vitest files / 264 tests, and production build through GitHub Actions on commit `16da9959bcc0a46a3b7cff0f014de2fe63be2a15`.
- [x] Verify the PWA build and GitHub Pages deployment for the same commit.
- [ ] Test one-off income planning, manual posting, and optional auto-post on physical Android and iPhone devices.

**Behavior boundary:** A planned one-off income is an estimate, not money already received. It appears in forecasts but does not increase account balances or monthly realized income until a transaction is posted. If the amount differs from the estimate, the resulting transaction can be edited.


## Implementation checkpoint — irregular-income cash-flow integration — 2026-12-10

- [x] Preserve the schedule frequency on forecast occurrences so downstream views can distinguish one-time expectations from recurring income/expenses.
- [x] Identify one-time planned movements separately in the daily cash-flow event model.
- [x] Show one-time and recurring expected expenses in the payment calendar with clear forecast labels.
- [x] Add a separate expected-income section to the payment calendar, including one-off freelance/commission/seasonal income and recurring income.
- [x] Feed the next known TRY income date (including one-off expected income) into the daily-spendable horizon and display the expected amount/date to explain the calculation.
- [x] Keep expected income separate from actual account balances and realized monthly income until a transaction is explicitly posted.
- [x] Add regression tests proving one-off income enters the cash-flow scenario and informs the daily-spendable horizon without being counted as received at the forecast start.
- [x] Verify strict TypeScript, production build, and 48 test files / 266 tests through GitHub Actions on commit `12b93d6884dee6548b7ebe3e84ca88ce5e7bc809`.
- [x] Verify the PWA build and GitHub Pages deployment for the same commit.
- [ ] Test expected-income display, next-income daily-spendable calculation, and manual posting on physical Android and iPhone devices.

**Behavior boundary:** Expected income is a planning assumption, not an asset or realized income. It affects forecast scenarios and the date used to calculate a daily allowance, but it is not added to current spendable money or account balances before posting.


## Implementation checkpoint — actual amount confirmation and forecast-to-ledger handoff — 2026-12-10

- [x] When converting a due plan into a transaction manually, show an explicit confirmation field prefilled with the expected amount.
- [x] Allow the user to enter the amount actually received/paid when it differs from the estimate, while keeping the schedule's future planned amount unchanged.
- [x] Validate the actual amount as positive and in the same currency as the planned account movement.
- [x] Preserve the occurrence identity and atomically create the actual ledger transaction while advancing/completing the schedule.
- [x] Keep bulk approval and explicitly enabled auto-post behavior on the planned amount; only manual confirmation asks for a variable actual amount.
- [x] Add repository regression coverage for a one-off income whose actual received amount differs from the estimate.
- [x] Add cash-flow regression coverage proving a posted one-off is removed from forecast events and its actual amount is counted in the opening ledger balance exactly once; also verify the next recurring occurrence remains forecast.
- [x] Verify strict TypeScript, production build, and 48 test files / 269 tests through GitHub Actions on commit `0b49a3d13537b56e71c95ff1a6f2f86febff72f2`.
- [x] Verify PWA build and GitHub Pages deployment for the same code commit.
- [ ] Test variable actual amount confirmation, posting, and resulting balance/forecast behavior on physical Android and iPhone devices.

**Behavior boundary:** The planned amount remains the template's future estimate. The posted transaction stores the actual amount entered at confirmation. A posted occurrence is not forecast again: the transaction contributes to the ledger balance and the schedule advances (or completes) atomically. Bulk approval and opt-in auto-post continue to use the planned amount.



## Implementation checkpoint — actual posting date override — 2026-12-10

- [x] Add an actual realization-date field to the manual recurring/one-off posting confirmation, prefilled with the planned due date.
- [x] Allow the user to record a payment or income on the date it actually happened, independently of the schedule's due date.
- [x] Keep `recurringOccurrenceDate` tied to the original planned due date for stable occurrence identity and duplicate prevention; store the selected actual date in `occurredAt`.
- [x] Validate the selected date as a real calendar date in strict `YYYY-MM-DD` form before creating the ledger transaction.
- [x] Preserve schedule advancement/completion and future planned amount behavior.
- [x] Add IndexedDB regression coverage for a late posting whose actual date differs from its due date, while preserving the original occurrence identity and blocking duplicate posting.
- [x] Add cash-flow regression coverage proving a posted one-off uses the actual ledger date and is not forecast again on its planned date.
- [x] Verify 48 test files / 271 tests, strict TypeScript, and production build on commit `027b784b7e270ed6fef5d34ebba0b0e284b604bb`.
- [x] Verify PWA build and GitHub Pages deployment for the same commit.
- [ ] Test manual actual-date correction, late posting, resulting balances, and forecast behavior on physical Android and iPhone devices.

**Behavior boundary:** The actual transaction date is the date money moved. The recurring occurrence date remains the scheduled due date, so late posting cannot create a second occurrence or shift the future schedule anchor. Bulk approval and opt-in auto-post continue to use the planned amount and due date.


## Platform validation update — 2026-12-11

- [x] Record the user's confirmation that the Android app and PWA have both been tested.
- [x] Update the foundation validation and reminder platform-testing status in `ROADMAP.md`.

**Scope note:** This records the user's general confirmation of Android and PWA testing. Signed release-APK generation, in-place upgrade/data-preservation validation, and Android ↔ iPhone cloud synchronization remain separate requirements and are not marked complete by this update.


## Android release and upgrade validation — 2026-12-11

- [x] Record user confirmation that signed Android APK generation with the stable package ID and release signing key is complete.
- [x] Record user confirmation that signed APKs are produced as required release artifacts.
- [x] Record user confirmation that a new APK updates the previous installation in place without losing local data.
- [ ] Android ↔ iPhone authenticated cloud synchronization remains incomplete.


## Implementation checkpoint — general debt repayment integrity hardening — 2026-12-11

- [x] Tighten debt repayment links so payable repayments reference expense transactions and receivable collections reference income transactions.
- [x] Require each linked ledger transaction to be active, currency-matched, and large enough for its allocation.
- [x] Enforce aggregate allocations across active debts so one ledger transaction cannot be allocated beyond its amount.
- [x] Apply the same invariants in the IndexedDB debt repository, portable backup validation, and read-only data audit.
- [x] Add domain regression coverage for direction and insufficient transaction amount.
- [ ] Verify the latest full Vitest suite, strict TypeScript, production build, and PWA deployment in GitHub Actions.
- [ ] Add explicit ledger metadata for debt-originated movements and integrate principal exclusions into income/expense analytics before exposing debt workflows.

**Behavior boundary:** This is integrity hardening for the debt foundation only. It does not yet create, post, or edit debt repayments from the UI, and it does not yet change monthly income/expense analytics. Principal must remain excluded from realized income/expense totals when the posting workflow is implemented.


## Build repair — simplified asset valuation screen — 2026-12-11

- [x] Inspect the red GitHub Actions run for commit `77b73a6dcc831f67743ef06109321a8547cfff9b`: all 53 test files / 307 tests passed; strict TypeScript compilation failed in `AssetsPanel.tsx:107`.
- [x] Identify the cause: the selected gold preset lookup can be undefined, but the conditional expression called `.slice()` on its possibly undefined result.
- [x] Add a safe fallback to the selected preset code before slicing; no financial calculation or persistence behavior changed.
- [x] Commit the correction as `b3bba17b52415ed55be50348770eb877f8c61db5`.
- [ ] Verify the corrected commit with a fresh GitHub Actions run: tests, strict TypeScript, production build, Android artifact workflow, and PWA deployment.

**Verification boundary:** The failing run completed all tests successfully (53 files / 307 tests); only `npm run build` failed at TypeScript compilation. The source fix is committed, but it is not considered green until the new Actions run completes successfully.
