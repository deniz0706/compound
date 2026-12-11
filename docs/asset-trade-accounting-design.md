# Asset trade accounting design

**Status:** Local buy/sell ledger is implemented and wired into Wallet & Assets. Full cross-device/server integrity and duplicate-entry detection remain open.

## Canonical balance-sheet rules

- Account balances represent cash or a bank-held currency/commodity balance.
- Asset holdings represent separately valued instruments and quantities.
- An asset's optional `accountId` is a custody/settlement-account reference, not a second copy of its value. The linked account balance remains cash.
- Net worth adds account balances and separately valued holdings, converting each valuation through the applicable historical FX rate.
- An XAU-denominated account already represents bank-held gold. It cannot be used as a portfolio holding's custody/settlement account.
- A manually entered holding with no custody link can still semantically duplicate an XAU account if the user enters the same gold twice. Software cannot safely infer that two independent records represent the same real-world grams; data audit and user-facing duplicate review remain necessary.
- Local data audit now emits a **warning, not an error**, when a positive XAU bank balance and an unlinked 24k gram-gold holding coexist. It asks the user to compare quantities and never deletes or merges either record automatically.

## Trade ledger contract

Each buy/sell is one atomic operation:
- Principal row: buy = expense-kind cash movement; sell = income-kind cash movement. It changes account balance but is excluded from recognized income/expense, budgets, category analytics, and savings-rate calculations.
- Fee row: a separate ordinary expense only when the fee is non-zero. Fees remain recognized and budgetable.
- Both rows carry the same trade ID, holding ID, side, executed quantity, gross principal, and fee amount, with explicit `principal` / `fee` roles.
- Generic transaction save/edit, bulk import, import undo, and soft-delete paths protect trade-linked rows from independent mutation.

## Local persistence and Wallet & Assets UI

`IndexedDbAssetRepository.saveTrade` writes principal, optional fee, holding update, post-trade valuation, and all sync-outbox entries in one IndexedDB read-write transaction. It checks:
- active, non-credit, non-XAU settlement account;
- account/holding custody consistency;
- unique trade and record IDs;
- complete principal/fee pairing;
- execution price × quantity = gross principal;
- non-negative resulting quantity and no overselling;
- trade date is not earlier than the latest valuation snapshot.

The Wallet & Assets screen now exposes **Alış kaydet** and **Satış kaydet** actions. The user selects a cash/bank account, enters quantity, execution unit price in that account's currency, fee/commission, and trade date. The UI sends the paired ledger records and post-trade quantity snapshot to the atomic repository operation.

A full sale writes a zero-quantity closing valuation and soft-deletes the holding at the trade's effective date. The sale proceeds remain in the cash account; the closed holding disappears from the active portfolio while historical net-worth queries can still include it before the closing date. Zero quantity is allowed in valuation math for this closing snapshot only: manual initial holdings and ordinary manual valuation updates still require positive quantity.

Valuation currency may differ from the prior snapshot's currency. A trade's execution price is entered in the selected settlement account's currency; the resulting dated valuation records that currency. This allows a TRY cash account to buy an instrument whose prior market snapshot was in USD, without pretending the currencies match. The UI does not automatically convert a market quote into settlement currency; the entered execution price is the user's actual trade price.

## Remaining accounting work

1. **Duplicate review:** Detect and help resolve same-instrument manual holdings that may duplicate an account balance. Exact semantic deduplication requires user confirmation; matching labels alone is not safe.
2. **Backdated trades:** Trades earlier than the latest valuation are rejected. Supporting them requires replaying later quantity snapshots or rebuilding the position history.
3. **Cross-device integrity:** Backup validation and local data audit now reject missing/duplicate principal/fee rows and trade references to missing holdings. Remote sync still stores generic records independently; a dedicated atomic server-side trade RPC/contract and conflict handling are required before claiming whole-trade integrity across devices.
4. **FX execution:** If the user pays from a different currency than the entered execution price, the trade must use an explicit dated conversion/settlement record. Current UI asks for execution price in the selected account's currency.
5. **Realized gain/loss:** Principal is correctly excluded from income/expense; realized profit/loss is not calculated yet. It needs a cost-basis policy (FIFO, average cost, or explicit lots) before it can be reported honestly.

## Historical net-worth semantics

A purchase decreases cash and increases holding quantity/value. A sale decreases the holding and increases cash. The principal must never be counted as ordinary income or expense. Fees are recognized expenses. A closed holding is soft-deleted at its trade effective date, preserving pre-close history without retaining a current active position.
