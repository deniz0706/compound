# COMPOUND — Product Requirements Document

**Status:** Initial product definition | **Version:** 0.1

## Product vision
COMPOUND helps a person understand where their money is, control day-to-day cash flow, build a meaningful pool of investable capital, and monitor assets and liabilities over time.

It is more than an expense or subscription tracker. The core workflow is:
1. Know how much money exists and where it is held.
2. Separate money committed to upcoming obligations.
3. Understand what is genuinely available to spend.
4. Allocate a deliberate share of irregular income toward reserves and capital.
5. Track assets, debts, and net worth without double-counting.
6. Use clear history and scenarios to make better financial decisions.

## Initial user and product assumptions
- Initial use case: personal finance in Türkiye.
- Default reporting currency: TRY.
- Accounts and assets may use different currencies.
- Income may be irregular; a fixed monthly salary is not required.
- Phone, tablet, and desktop are target form factors.
- Turkish is the initial interface language; the data model should allow localization.

## Product principles
- Clarity over decoration: show spendable money, not only total balance.
- No double counting: transfers, card purchases, repayments, and investments are distinct.
- User control: manual entry always works; integrations enhance rather than gate core use.
- Explainable calculations: important totals must be traceable.
- Privacy and security: never request or store online banking passwords.
- Honest market data: show source and timestamp; identify stale prices.
- No implied guarantees: forecasts and opportunities are estimates, not promises.

## Core capabilities
- Income, expense, and transfer tracking.
- Multiple accounts and currencies, with consolidated TRY reporting.
- Irregular income and percentage-based allocation.
- Upcoming-payment reservations and spendable-money calculation.
- Separate emergency reserve and investable-capital goal.
- Budgets and category analytics.
- Debts, credit cards, installments, subscriptions, recurring bills, and calendar.
- Tracking cash, bank balances, FX, gold, stocks, funds, and crypto.
- Assets, liabilities, and net worth.
- Cash-flow, savings-rate, and trend reporting.
- Read-only bank transaction import through a supported provider, when validated.

## Key concepts

### Spendable money
Conceptual calculation: eligible liquid funds minus reserved upcoming payments minus protected savings. Credit limits are not owned money. Pending transactions, overdue payments, and restricted balances need explicit rules.

### Emergency reserve
A safety buffer for unexpected costs or interruption of income. It is separate from the main capital goal.

### Investable-capital pool
The user's primary accumulation goal: a liquid pool intended to become large enough to support future saving and investment decisions. Contributions may be based on a percentage of eligible income. The pool is not automatically invested.

### Opportunity tracking
A place to record a potential purchase, investment idea, or unexpected opportunity and evaluate its cash-flow impact. Never represent an opportunity as guaranteed gain.

## Delivery scope

### MVP v1.0
- Accounts, balances, and income/expense/transfer ledger.
- Multiple currencies; TRY consolidated reporting.
- Manual exchange rates with source/date fields.
- Irregular income, categories, and budgets.
- Upcoming obligations, reserved amounts, and spendable-money calculation.
- Percentage-based allocation.
- Emergency reserve and investable-capital goal.
- Debts, cards, installments, recurring payments, and subscriptions.
- Payment calendar and configurable reminders.
- Basic cash-flow, category, and savings analytics.
- A transparent compound-growth simulator with starting capital, recurring contributions, assumed return, duration, and a projected growth chart. Simulation is illustrative, not a guaranteed return or a portfolio valuation.
- A home-screen quick-expense workflow designed for common expenses to be entered in 2–3 taps, while retaining the full editor for detailed records.
- General loans, borrowed/lent personal money, and other debts/receivables beyond credit cards and card installments, with partial repayment and no double counting.
- Market-driven investment holdings with dated quantity and unit-price snapshots. Crypto is searched and selected from a CoinGecko catalogue by canonical provider ID (not an ambiguous ticker), with USD quotes, 24-hour movement, and seven-day history. Until asset unit-price precision is extended, coins that cannot be represented accurately at two decimal places are excluded from the picker. 24k gram gold and gram silver use XAUS USD spot pricing; 24k gram gold and gram silver expose five-trading-day history. Selecting a supported market instrument fills its quote automatically; unsupported BIST/funds/retail coin gold retain explicit manual valuation. Gold remains a physical asset instrument, not an ISO currency; spot prices are not local dealer buy/sell quotes.
- Inflation-adjusted growth projections that show nominal values alongside real purchasing-power values in today's TRY.
- Responsive, offline-capable PWA.
- Export and backup/restore.

### v1.5
- Read-only bank/account transaction synchronization, subject to provider feasibility.
- Recurring transaction automation.
- Automatic FX and supported asset-price feeds with source and timestamp. Current market feed coverage: searchable CoinGecko crypto assets in USD, XAUS 24k gram gold in USD/gram, and XAUS gram silver derived from USD/troy-ounce spot. Market data refreshes at most once per 24 hours on asset-page entry and while the page remains open; unchanged quotes do not create duplicate valuation snapshots. Portfolio USD and TRY totals use the newest saved USD/TRY rate when available and disclose native-only subtotals otherwise. Manual valuation remains available offline. Background refresh, visible stale-state labels, secure provider-key configuration, BIST equities, funds, and local retail/coin gold remain open.
- Portfolio and net-worth tracking.
- Cash-flow forecasts and opportunity tracking.

### v2.0
- Optional AI-assisted categorization and explanations.
- Scenario and allocation simulations.
- Receipt/document OCR and searchable archive.
- Advanced portfolio and trend analysis.

## Non-functional requirements
- Responsive phone, tablet, and desktop layouts.
- Core entry and review usable offline.
- Safe cloud synchronization and conflict handling.
- Decimal-safe or integer-minor-unit monetary representation.
- Secure authentication, authorization, and secret handling.
- Exportable data and documented restore process.
- Automated tests for financial invariants.
- Accessible labels, contrast, and touch targets.

## Notifications
Default behavior is restrained. Users can independently enable important-payment alerts, budget alerts, daily summaries, and smart trend/anomaly alerts. Alerts must disclose uncertainty or incomplete data.

## Explicit MVP non-goals
- Initiating bank payments or transfers.
- Holding/custodying funds.
- Executing investments or trades.
- Guaranteeing support for every bank, broker, exchange, or asset.
- Replacing professional tax, legal, or investment advice.

## MVP success criteria
A user can reconcile balances, identify committed money, see a defensible spendable amount, track emergency and capital goals separately, review assets/liabilities without double counting, and export/restore their records.