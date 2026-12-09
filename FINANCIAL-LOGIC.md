# COMPOUND — Financial Logic

**Status:** Initial domain rules. Every calculation requires automated tests before release.

## 1. Money and precision
- Never use ordinary binary floating-point arithmetic for persisted monetary values.
- Store amounts as integer minor units where currency rules allow, or use a decimal library with explicit precision and rounding.
- Every amount carries a currency.
- Currency metadata defines decimal precision and rounding behavior.
- Never add different currencies directly.

## 2. Account balances
An account balance is derived from opening balance plus ledger movements, or reconciled against a provider-reported balance with a clear distinction between book and provider balances.

Transfers move value between accounts. They are not income or expense at the consolidated personal-finance level.

## 3. Transaction types

### Income
Increases the relevant asset account and contributes to income reporting.

### Expense
Reduces an asset account or creates/increases a liability, depending on payment method. It contributes to expense reporting exactly once.

### Transfer
Moves value between accounts. It must not inflate income, expenses, or net worth by itself. Currency conversion may create a separately recorded fee or realized difference.

### Credit-card purchase
Records the expense at purchase time and increases the card liability. It does not reduce the linked bank/cash account at purchase time.

### Credit-card repayment
Reduces bank/cash assets and reduces card liability. It does not create a second expense.

## 4. Spendable amount
Conceptual formula: eligible liquid funds minus reserved upcoming payments minus protected savings.

Rules:
- Exclude credit limits; borrowing capacity is not owned money.
- Do not subtract the same obligation twice.
- Define treatment of pending transactions and overdue payments.
- Protected savings must refer to actual funds or explicit allocations, not a duplicated balance.
- If inputs are incomplete, label the result as an estimate and explain missing inputs.

## 5. Income allocation
Percentage allocation applies to eligible received income, not expected income.

Before allocating:
1. Identify upcoming required payments and overdue obligations.
2. Preserve liquidity for those obligations according to user rules.
3. Apply configured percentages to the remaining eligible amount.
4. Show the calculation and allow the user to adjust or skip it.

The app must not force an allocation that causes borrowing for known near-term obligations.

## 6. Goals and reserves
- Emergency reserve and investable-capital pool are separate goals.
- A contribution allocates existing money; it is not new income.
- Moving money between accounts or goal buckets does not increase net worth.
- Withdrawals reduce the relevant goal balance and remain visible in history.
- The capital pool is not automatically invested.

## 7. Foreign exchange
- Each transaction retains original amount and currency.
- Store the conversion rate and source used for historical reporting.
- Current portfolio valuation may use a newer quote but must not rewrite historical transaction values.
- Consolidated TRY totals disclose rate timestamp and stale/missing quote state.
- Represent fees and spreads explicitly where known.

## 8. Assets, liabilities, and net worth
Net worth = total assets - total liabilities.

Assets may include cash, bank balances, FX, gold, equities, funds, crypto, and user-defined holdings. Liabilities may include cards, loans, and unpaid obligations where modeled as debt.

- Do not count a card purchase as both a cash expense and a second liability expense.
- Do not count an investment purchase as consumption expense if modeled as an asset transfer; fees remain expenses.
- Do not count an account balance again as a separate asset holding.
- Show valuation timestamp and source for market-priced assets.

## 9. Required invariants and tests
1. Account-to-account transfer does not change consolidated net worth, ignoring fees/FX differences.
2. Income increases assets and income reporting.
3. Expense reduces net worth and increases expense reporting exactly once.
4. Card purchase increases expense and card liability; it does not immediately reduce bank cash.
5. Card repayment reduces cash and liability; it does not create another expense.
6. Updating today's FX quote does not rewrite historical transaction values.
7. Goal contribution changes allocation, not total net worth.
8. Goal withdrawal reduces goal balance and remains auditable.
9. A credit limit never increases assets or spendable money.
10. Incompatible currencies require explicit conversion.

## 10. Rounding
Keep full supported precision internally. Apply currency-specific rounding at defined boundaries. Never repeatedly round intermediate values. Display rounding must not alter stored values or reconciliation totals.

## 11. Canonical record metadata
Every persisted domain record uses:
- `id`: client-generated UUID v4.
- `created_at`: UTC ISO-8601 creation timestamp.
- `updated_at`: UTC ISO-8601 last modification timestamp.
- `deleted_at`: nullable UTC ISO-8601 tombstone timestamp.
- `owner_id`: nullable until authenticated multi-device accounts are introduced; local-only v1 must not fabricate an authenticated user.

Use soft deletion for user-initiated deletes so future sync can propagate tombstones. Physical cleanup is deferred until retention and backup rules exist.

## 12. Currency-safe integer representation
Represent each amount as an integer count of that currency's minor unit and store its ISO 4217 currency code alongside it. Do not assume all currencies use two decimal places: consult currency metadata. For TRY, 12.50 TL is 1250 kuruş. Validate safe integer bounds at input and persistence boundaries. Never add or compare amounts of different currencies without an explicit conversion. Persist the conversion rate, source, and timestamp when a conversion is part of a transaction or report.

## 13. First-release boundary
The first release uses IndexedDB only. No sign-in, cloud sync, or Supabase dependency is required to use core features. Repositories and record metadata must remain compatible with later authenticated sync. Sync conflict handling must preserve competing financial edits rather than silently overwriting them; transaction-specific correction/history semantics take priority over generic last-write-wins.
