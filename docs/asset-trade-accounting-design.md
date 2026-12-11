# Asset trade accounting design

**Status:** Design decision; implementation remains open.

## Problem

An asset holding currently has dated quantity/price snapshots. Its optional `accountId` is informational only and does not affect account balances. A naive purchase-as-expense / sale-as-income implementation would change spending and income analytics, budgets, category reports, and savings rate even though exchanging cash for an asset is a balance-sheet movement.

The same economic value must appear exactly once on each side of net worth:
- Before a purchase: cash is held in the source account.
- After a purchase: cash decreases and the asset holding increases.
- After a sale: the holding decreases and cash increases.
- Net worth is the sum of account balances plus asset values (and existing liabilities), not cash plus a second copy of invested capital.

## Existing-code integration inventory

The first implementation gate has been completed against the current source tree. This inventory is the baseline for the trade integration; it is not a claim that trade support exists.

### Recognized income and expense

- `src/domain/transaction.ts` centralizes `getRecognizedTransactionAmountMinorUnits`. It currently excludes debt origination principal and recognizes debt repayment interest/fees. Asset-trade principal/fee roles must extend this contract without changing legacy transactions.
- `src/features/dashboard/useDashboardMetrics.ts` uses the recognized-amount helper for realized monthly income/expense, but also passes the complete transaction set to account balance and net-worth calculations. Trade principal must continue affecting cash balances while being excluded from realized totals.
- `src/features/statistics/StatisticsPanel.tsx` uses the helper for totals and ranked transactions. Its category-split path allocates split amounts directly; asset-trade rows must be prohibited from carrying category splits, and the recognized helper must remain the source of truth.
- `src/domain/budget.ts` uses recognized amounts for category spending. Trade principal must not have an ordinary expense category; fee rows must be recognized and budgetable as expenses.
- Cash-flow forecasting and account balance/net-worth calculations are separate consumers and must be explicitly audited during implementation; do not assume the recognized-amount helper controls balance-sheet movements.

### Mutation and persistence paths

- `src/infrastructure/database/transaction-repository.ts` has generic `save`, `saveMany`, `importBatch`, `undoImportBatch`, and `softDelete` paths. Trade-linked rows must be rejected by generic mutation paths, including bulk import and undo, and protected as a linked pair.
- `src/infrastructure/database/asset-repository.ts` currently persists holdings and valuation snapshots independently. The new trade repository operation must coordinate account, transaction, holding, valuation, and outbox stores in one IndexedDB read-write transaction rather than chaining these existing methods.
- `src/infrastructure/backup.ts` validates transaction, holding, valuation, and sync-outbox records separately. Trade cross-links and paired-row invariants need whole-backup validation and backward-compatible additive fields.
- `src/infrastructure/data-audit.ts` currently validates debt links and orphan asset valuations, but has no trade-link audit. Add duplicate trade ID, missing principal/fee counterpart, mismatched direction/currency/account/amount, and quantity-history checks.
- `src/infrastructure/sync/indexeddb-sync-outbox.ts` creates per-record outbox entries. The atomic trade operation must enqueue every linked record in the same transaction; Supabase record allowlists/RPC and conflict validation also need corresponding schema changes.

### Implementation consequence

The existing ledger stores only `income`, `expense`, and `transfer` kinds. The first implementation must therefore use explicit asset-trade metadata on the principal row and a separate ordinary expense row for a non-zero fee, both sharing one stable trade ID and explicit roles. Generic transaction APIs must not be allowed to mutate either row independently. Account balance calculations continue to consume the principal row; recognized income/expense calculations exclude it and include the fee row.

## Domain ledger contract

The first domain contract now represents each trade as a linked principal row and, when fees are non-zero, a separate fee row. Both carry the same stable trade ID, holding ID, side, quantity, gross principal, and fee amount; the role distinguishes the principal from the fee.

- Buy principal is an expense-kind cash movement; sell principal is income-kind. Both retain their full cash amount but are excluded from recognized income/expense.
- A non-zero fee is a separate expense-kind row and remains recognized by existing budget/statistics helpers.
- Trade rows cannot use category splits, installments, recurring-template links, debt allocation, or statement-import metadata.
- Generic transaction save, bulk save/import, and soft-delete reject trade-linked rows until a dedicated atomic trade repository operation exists. This prevents partially writing or deleting a trade through legacy paths.
- Cross-row pairing, holding quantity history, account balance checks, atomic IndexedDB persistence, and compensating corrections remain repository-level work and are not yet implemented.

## Atomic local trade persistence checkpoint

The domain now validates a complete principal/fee pair. A non-zero fee requires exactly one separate fee expense row; zero fee forbids a fee row. Both rows must agree on trade/holding IDs, side, quantity, gross amount, fee amount, account, currency, and timestamp, and must use different transaction IDs.

`IndexedDbAssetRepository.saveTrade` commits principal, optional fee, holding-account association, post-trade quantity valuation, and all matching sync-outbox records in one IndexedDB read-write transaction. It rejects duplicate trade IDs/record IDs, inactive or credit settlement accounts, account/holding mismatches, currency mismatches, out-of-order historical trades, invalid gross-versus-execution-price arithmetic, and sales beyond the latest held quantity. The operation is idempotency-protected by trade ID and transaction IDs.

Generic transaction save/edit, bulk edit/import, import rollback, and soft-delete paths reject trade-linked records or attempts to strip their linkage. Tests cover complete pairing, mismatch rejection, duplicate retries, overselling, atomic writes, cash balance movement, and income/expense recognition.

Current deliberate limitations: zero-quantity closed positions are not yet supported; historical/backdated trades are rejected rather than rewriting later valuation history; cross-currency settlement is unsupported; backup/restore whole-trade validation, sync server schema/RPC enforcement, and buy/sell UI remain open. The repository operation is implemented but not yet wired into the Assets screen.

## Accounting decision

Represent a purchase or sale as a dedicated **asset trade** operation that atomically writes a principal ledger movement, an optional fee expense movement, and one holding quantity snapshot. Both ledger rows share a stable trade ID and are protected as one linked operation. The principal row changes cash but is excluded from realized income/expense, category spending, budgets, and savings-rate calculations. Fees are a separate ordinary expense row, so a sale's fee remains an expense even though its principal is a cash inflow. Any realized gain/loss is not inferred from market valuation and must be modelled explicitly in a later accounting decision.

Do not model an asset trade as a transfer to a second ordinary cash account: the holding itself is already the asset-side balance-sheet item. Do not add a notional investment account balance on top of the holding value.

### Purchase

- Validate an active non-credit cash/bank/FX account whose currency matches the settlement amount.
- Store the executed quantity, execution unit price, gross consideration, fees, and settlement amount.
- Write a principal expense movement for gross consideration and, when non-zero, a separate fee expense movement.
- Decrease account cash by gross consideration plus fees.
- Increase the holding quantity by the executed quantity.
- Write a dated valuation snapshot with the post-trade total quantity and execution price/source. A later market quote may replace the valuation price without changing trade history.

### Sale

- Validate that the holding has sufficient available quantity at the sale timestamp, accounting for earlier trades.
- Store executed quantity, execution unit price, gross proceeds, fees, and net settlement amount.
- Write a principal income movement for gross proceeds and, when non-zero, a separate fee expense movement.
- Increase account cash by gross proceeds less fees.
- Decrease the holding quantity by the executed quantity. A fully sold holding remains in history and is not physically deleted; its current quantity becomes zero, represented by a dedicated zero-quantity position/closed state rather than an invalid zero-quantity valuation.
- Keep trade principal out of income analytics; fees remain recognized expenses.

### Atomic persistence and integrity

One IndexedDB read-write transaction must cover accounts, transactions, holdings, valuations, and sync outbox. A trade must either persist all linked records or none. Use a stable trade ID on the principal and fee rows plus explicit role metadata (`principal` / `fee`) so retries cannot duplicate cash movements. Generic transaction operations must treat either row as protected.

Generic transaction edit/delete, bulk import, and statement undo must not orphan or mutate an asset trade. Corrections should use a dedicated reverse/cancel trade operation that writes compensating records and preserves the audit trail. A trade's account, currency, amount, direction, holding, quantity, and timestamp must be validated together.

### Historical reporting and sync

- Current and historical net worth use the cash account movement and the holding's post-trade quantity/value snapshot once each.
- Spending/income analytics, budgets, category breakdowns, savings rate, and cash-flow summaries must consistently use recognized amounts rather than raw transaction amounts.
- Backup/restore, data audit, outbox record allowlists, Supabase constraints/RPC, and conflict handling must preserve the trade linkage and reject orphaned or mismatched records.
- Old holdings and ordinary transactions remain valid; migration is additive and backward compatible.

## Implementation gates

1. Inventory every calculation and mutation path that currently consumes raw transaction amounts, including dashboards, statistics, budgets, debt logic, recurring flows, imports, undo, backup/audit, sync, and account archive.
2. Add domain types and invariant tests for principal/fee pairing before exposing trade controls.
3. Add atomic repository methods and rollback/idempotency tests.
4. Update all recognized-income/expense calculations and historical net-worth logic.
5. Extend backup, audit, sync schema/RPC, and conflict handling in the same release.
6. Add buy/sell UI with an explicit account, quantity, execution price, fees, timestamp, and confirmation preview.
7. Verify typecheck, full tests, production build, Supabase tests, PWA deployment, and signed APK workflow. Device interaction must be verified separately.

## Deliberately not included in the first trade release

- Brokerage/exchange order execution or custody.
- Automatic tax-lot selection, FIFO/LIFO accounting, realized capital-gains tax, or tax reporting.
- Fractional-fee rules beyond the selected account currency's precision.
- Cross-currency settlement. Initial implementation should require the trade's settlement currency to match the selected account; FX settlement needs a separate explicit two-leg model.
- Background market pricing or guarantees that execution price equals current market quote.
