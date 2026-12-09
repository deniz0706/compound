# COMPOUND — Roadmap

**Status:** Initial plan; scope may change after technical validation.

## Phase 0 — Foundation
- [ ] Confirm product naming and repository conventions.
- [ ] Finalize requirements and financial definitions.
- [ ] Validate shared React + TypeScript app and Capacitor Android packaging.
- [ ] Confirm iPhone PWA installation path and test on target device.
- [ ] Define stable Android application ID, release signing/key backup plan, and versioning before first distributed APK.
- [ ] Define local/cloud data model, sync contract, currency precision, and date/time conventions.
- [ ] Establish Monarch-inspired (not copied) design tokens and responsive navigation.
- [ ] Start with free cloud/hosting tiers; verify current quotas, inactivity behavior, backups, and upgrade triggers.
- [ ] Establish a small, useful test/build baseline.

## Phase 1 — MVP v1.0: reliable finance core

### Accounts and transactions
- [ ] Create, edit, and archive accounts.
- [ ] Support cash, bank, card, FX, and other account types.
- [ ] Record income, expense, and transfer.
- [ ] Manual entry, editing, categories, notes, dates, and filters.
- [ ] Preserve original currency and historical exchange-rate snapshot.

### Cash-flow planning
- [ ] Irregular-income support.
- [ ] Category budgets and budget periods.
- [ ] Upcoming obligations and reserved amounts.
- [ ] Explainable spendable-money calculation.
- [ ] Percentage-based allocation rules.

### Goals and liabilities
- [ ] Separate emergency reserve.
- [ ] Investable-capital pool with target and contribution history.
- [ ] Debts and credit-card liabilities.
- [ ] Installments, recurring bills, and subscriptions.
- [ ] Payment calendar and configurable reminders.

### Cross-device and platform support
- [ ] Local-first persistence and offline-capable core flows.
- [ ] Account sign-in and secure per-user cloud data.
- [ ] Two-way sync between Android and iPhone, including durable offline queue, retry, deduplication, deletion propagation, and conflict handling.
- [ ] Visible sync status and useful failure messages.
- [ ] Export and backup/restore independent of cloud sync.
- [ ] Installable iPhone PWA.
- [ ] Signed Android APK with stable package ID and release signing key.
- [ ] Make a signed APK a required artifact for every versioned app release.
- [ ] Verify that each new APK updates the previous APK in place without losing local data.

### Reporting
- [ ] Cash-flow and spending analytics.
- [ ] Savings rate and goal progress.
- [ ] TRY consolidated reporting and native-currency account views.

**MVP exit criteria:** financial invariants pass automated tests; balances reconcile; card and transfer flows do not double-count; offline edits sync safely between two devices; backup restores successfully; iPhone PWA works on the target device; Android APK installs and upgrades over the previous signed release while preserving data. Android is the primary test target.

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
- [ ] Dependency and secret scanning where practical.
- [ ] Database migrations tested against realistic data.
- [ ] Financial calculation and sync regression tests.
- [ ] Data export and account deletion process.
- [ ] Performance, accessibility, and localization checks.

## Deferred pending separate justification
Payment initiation, brokerage/exchange trading, custody of funds, social features, and monetization/public multi-user launch requirements.