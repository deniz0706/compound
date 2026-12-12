# COMPOUND — Payment lifecycle consolidation

**Status:** Phase A compatibility foundation and Phase B dry-run inventory are implemented. No generated source commitments have been written and no read cutover has been applied.

## 1. What exists today

The payment experience is not one lifecycle. It is five separate records plus a read projection:

| Source | Current responsibility | Payment state today |
|---|---|---|
| Manual obligation | User-entered dated commitment | `amount`, `dueOn`, `status`; paid can be toggled without a ledger transaction |
| Debt / receivable | Contract, counterparty, principal, interest estimate | `dueOn` is one optional date; outstanding principal and repayment breakdown live on the debt; repayment transaction links are embedded in `repayments` |
| Card statement | Bank-reported cycle, balance, minimum, itemization | Due date and amounts live on the statement; transfer allocations live in `payments` |
| Installment plan | Purchase's installment contract | Schedule is embedded in the purchase transaction; transfer allocations live on each installment part |
| Recurring template | Rule for future transactions | Template stores the next due date; forecasts are generated in memory; posting or skipping advances the template |

`payment-timeline.ts` joins these records for display. It is not a source of truth. The UI removal in the December 11 checkpoint eliminated duplicate copies inside `ObligationsPanel`, but did not unify the underlying records.

## 2. Write-path and persistence audit

### Local writes

- Manual obligations: `IndexedDbObligationRepository.save/softDelete`; status changes are persisted as obligation updates.
- Debt origination: `IndexedDbDebtRepository.createWithOrigination` writes the debt and its opening ledger transaction in one IndexedDB transaction.
- Debt repayment: `saveWithRepayment` writes the repayment ledger transaction and updated debt contract together. The debt repository validates allocation totals against each transaction within the debt-repayment domain.
- Card statement: `IndexedDbCardStatementRepository.save/reconcilePayment/unreconcilePayment`; statement and transfer evidence are stored separately. The repository checks that allocations across active statements do not exceed the transfer amount.
- Installments: `IndexedDbInstallmentReconciliationRepository.reconcilePayment/unreconcilePayment` edits the original purchase transaction. It allocates a real card repayment transfer to due installment parts, without creating another ledger movement.
- Recurring: `IndexedDbRecurringTransactionRepository.save/recordNextDue/skipNextDue/softDelete`; posting a due occurrence writes the ledger transaction and advances the template atomically. Forecasting itself does not persist an occurrence.

### Backup and migration

- IndexedDB is currently version 15. Payment data is spread across `obligations`, `debts`, `cardStatements`, `transactions` (embedded installment plans), and `recurringTransactions`.
- Backup format is version 7 and includes all of those sources, plus transactions and sync queues.
- Backup validation checks debt-origin and repayment links, card statement transfer links and allocation limits, installment transfer links and allocation limits, recurring account/category references, and manual obligation account/currency references.
- Restore validates the combined dataset before writing it in one IndexedDB transaction. Merge rejects ID collisions; replace is transactional.
- IndexedDB schema migration tests currently cover upgrades through v15 and rollback on migration failure. There is no payment-consolidation migration yet.

### Cloud sync

- All five payment sources already use the existing generic sync outbox: `obligations`, `debts`, `cardStatements`, `transactions`, and `recurringTransactions`.
- The Supabase record-type allowlist already accepts these record types.
- A canonical commitment can therefore reuse the existing `obligations` sync record type and store, avoiding a new remote record type and another IndexedDB object store. The payload contract and validation still need a backwards-compatible extension.
- Sync is record-level optimistic concurrency, not a multi-record server transaction. Local atomic writes do not automatically become atomic cloud writes.

## 3. Risks the migration must resolve

1. **One transfer can appear in more than one reconciliation domain.** Card statement allocations and installment allocations are intentionally separate views of a bank-to-card transfer. They describe overlapping evidence, not two independent cash payments. Their totals must not simply be added together. Debt repayment allocations have their own accounting breakdown. A shared model must represent one real transfer once while retaining its distinct purposes.
2. **Card statement and installment amounts are not interchangeable.** A statement has a bank-reported full balance and minimum due; an installment plan has purchase-level scheduled parts. The exact relationship depends on how the issuer posts installments and how the user entered the purchase. Do not merge or subtract these values by title/date/amount heuristics.
3. **Recurring forecasts are not persisted occurrences.** The template advances when a due item is posted or skipped. A canonical schedule must not create duplicate occurrences after reload, retry, backup restore, or sync replay.
4. **Debt has no true repayment schedule today.** It stores one optional due date and an outstanding principal, while the amortization UI can calculate an estimate. Do not silently turn an estimate into a contractual due schedule.
5. **Manual paid status is not transaction evidence.** Preserve that distinction. A manually confirmed payment must never fabricate a bank transaction.
6. **Legacy paid installments exist.** Their manually stored `status: 'paid'` must remain respected even if no transfer reference exists.
7. **Cross-record sync is not atomic.** A migration that writes both a source contract and a canonical commitment must be idempotent and recoverable if only one record reaches the server.

## 4. Chosen direction

Use the existing `obligations` IndexedDB store and `obligations` sync record type as the compatibility home for a generalized **payment commitment** record. Do not add a seventeenth store or a new Supabase record type merely to rename the concept.

The generalized record will represent one dated expected outflow and carry:

- a typed origin: `manual`, `card-statement`, `installment`, `debt`, or `recurring`;
- a stable source identity and occurrence key, unique across generated commitments;
- normalized title, amount, due date, currency and optional account;
- settlement evidence linked to real ledger transaction IDs, with allocated amount and timestamp;
- an explicit manual-confirmation state for legacy/manual paid records, separate from transaction-backed settlement;
- cancellation/tombstone metadata consistent with existing record conventions.

The existing debt, statement, installment and recurring records remain as domain-specific source contracts during the compatibility period. Their unique facts remain there: debt principal/interest/fees and repayment allocation, statement cycle/full balance/minimum/itemization, purchase terms and installment count, and recurring frequency/anchor/auto-post behavior. The commitment becomes the single read/write home for the common dated expectation and its lifecycle. Source-specific links must not be counted as additional payments.

Do not rename the physical IndexedDB store or sync record type in the first migration. A TypeScript-facing `PaymentCommitment` name may replace `FinancialObligation` gradually, with a compatibility alias until old backup and client payloads are supported.

## 5. Migration sequence

### Phase A — domain contract and compatibility
- [x] Extend the current obligation domain record with optional typed origin, stable source identity and transaction-backed settlement representation; legacy records without origin are interpreted as `manual`.
- [x] Persist source identities, add the unique IndexedDB index, and normalize legacy manual obligations.
- [x] Add a unique IndexedDB index for generated source keys after normalizing legacy rows; preserve manual records as `manual:<record-id>`.
- Keep the physical store and remote record type as `obligations`.
- [x] Bump IndexedDB to v16 and backup format to v8; accept and normalize v1–v7 backups before validation/restore.
- [x] Add validators that distinguish manual confirmation from transaction-backed settlements; legacy paid manual records acquire a confirmation timestamp during normalization.

### Phase B — dry-run inventory and migration report
- [x] Build a pure migration planner over accounts and a complete snapshot of the five payment source types. It does not write or mutate data.
- [x] Report source counts, candidate decisions, duplicate source keys, missing/incompatible account references, missing transaction references, legacy manual-paid records, repeated transfer references across any statement/installment records, and allocations exceeding the real transfer amount.
- [x] Generate deterministic source keys; existing source keys are excluded on rerun. Regression tests cover repeat planning and pre-existing candidates.
- [x] Never auto-match a manual obligation to a recurring occurrence from title/date/amount. Such overlaps are only flagged for review.
- [x] Statement candidates use the bank-reported minimum due as their target and cap mapped transfer allocations at that target; any transfer also referenced by installment reconciliation forces review.
- [x] Installment candidates preserve manual-paid legacy state separately from transfer-backed settlements. Debt due-date candidates remain review-only because the debt model has no contractual repayment schedule.
- [x] Expose the dry-run report from a fully validated backup and show candidate decisions before the restore controls. The preview covers today through the next 90 days and is read-only; it does not change the backup or local database.
- [ ] Review dry-run output against an actual user backup with the user before any live migration. No generated commitments have been written.

### Phase C — atomic write-through
- Update each source repository so source mutation and its commitment mutation are written in the same IndexedDB transaction, with both sync-outbox entries.
- For recurring occurrences, derive the occurrence key from template ID + scheduled date. Posting/skipping must settle/cancel that exact occurrence and advance the template atomically.
- For installment reconciliation, update commitment settlement and installment source evidence in one local transaction; the real transfer remains a single ledger transaction.
- For statement reconciliation, update the statement-specific commitment without treating installment tags as a second cash allocation.
- For debt repayments, preserve principal/interest/fee breakdown and link the relevant commitment only when a real due commitment exists.

### Phase D — backup, restore and cloud compatibility
- Bump IndexedDB and backup format versions only with a tested forward migration.
- Accept older backup versions and normalize their manual obligations; preserve every original source record and all transfer references.
- Validate commitment origins and settlement links against the combined backup snapshot before restore.
- Ensure old clients and queued outbox entries are either safely accepted or explicitly blocked with a recoverable message. Do not silently drop unknown commitment fields.
- Because cloud sync is record-level, add idempotent reconciliation on pull/retry and expose unresolved partial migrations as conflicts rather than choosing a winner.

### Phase E — read cutover and retirement
- Build the Payments view from commitments only after parity tests prove the new list matches the old projection for all unambiguous legacy cases.
- Keep a temporary comparison/audit report in tests; remove the old projection paths only after parity is established.
- Remove duplicated status/date/amount fields from source records only in a later, separately tested schema version. Do not delete source contracts or historical evidence.
- Remove the old `FinancialObligation` naming only after backup, sync, UI and tests no longer require the compatibility alias.

## 6. Required test matrix

- v15 IndexedDB upgrade with manual obligations, debts, card statements, embedded installment plans, recurring templates, tombstones and sync outbox entries.
- Backup format v1–v7 import, v8 export/restore, merge collision handling and replace rollback.
- Duplicate source key detection and idempotent reruns.
- Partial, full, reversed and manually confirmed payments.
- Same transfer referenced by statement and installment evidence without double-counting cash.
- Multiple statement cycles and partial transfer allocation across cycles.
- Debt principal/interest/fee accounting and repayment links.
- Recurring post, skip, retry, catch-up and end-date behavior.
- Sync push/pull replay, stale conflicts and partial source/commitment delivery.
- Old and new clients coexisting during the compatibility window.

## 7. Explicit non-goals

- Do not merge debt contracts, card statements, installment purchase terms and recurring rules into one giant record.
- Do not add another read-only timeline/aggregation layer and call it a data-model refactor.
- Do not add a new object store unless the existing obligations store proves unable to host the generalized lifecycle safely.
- Do not auto-mark a payment paid because its due date passed or because a matching title/amount/date was found.
- Do not delete legacy source records during the first migration.
