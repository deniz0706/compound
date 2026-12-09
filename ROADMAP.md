# COMPOUND — Roadmap

**Status:** Initial plan; scope may change after technical validation.

## Phase 0 — Foundation
- [ ] Confirm product naming and repository conventions.
- [ ] Finalize requirements and financial definitions.
- [ ] Validate initial stack and deployment approach.
- [ ] Define data model, currency precision, and date/time conventions.
- [ ] Establish design tokens and responsive navigation.
- [ ] Add automated tests and CI checks.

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

### Reporting and platform
- [ ] Cash-flow and spending analytics.
- [ ] Savings rate and goal progress.
- [ ] TRY consolidated reporting and native-currency account views.
- [ ] Responsive PWA for phone, tablet, and desktop.
- [ ] Offline-capable core flows.
- [ ] Export and backup/restore.

**MVP exit criteria:** financial invariants pass automated tests; balances reconcile; card and transfer flows do not double-count; backup restores successfully; core screens work on iOS Safari Home Screen and Android browsers.

## Phase 2 — v1.5: connected finance and assets
- [ ] Evaluate Turkish open-banking provider coverage, costs, consent, and API terms.
- [ ] Add read-only bank connection after provider and security review.
- [ ] Import and deduplicate transactions.
- [ ] Add sync status, retry, and user-visible error handling.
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
- [ ] Dependency and secret scanning.
- [ ] Database migrations tested against realistic data.
- [ ] Financial calculation regression tests.
- [ ] Data export and account deletion process.
- [ ] Performance, accessibility, and localization checks.

## Deferred pending separate justification
Payment initiation, brokerage/exchange trading, custody of funds, social features, and monetization/public multi-user launch requirements.