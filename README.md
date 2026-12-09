# COMPOUND

A personal finance and capital-management app focused on cash-flow control, deliberate saving, and long-term asset tracking.

> Working project name. Brand, trademark, domain, and app-store availability have not been cleared.

## Product direction

COMPOUND is designed to help users:
- Understand where their money is and where it goes.
- Separate spendable money from upcoming obligations.
- Manage irregular income and percentage-based saving.
- Build an emergency reserve and a separate investable-capital pool.
- Track accounts, debts, assets, and net worth without double-counting.
- Review cash flow, budgets, and financial trends.

The initial product is designed around personal finance in Türkiye, with TRY as the default reporting currency and support for multiple native currencies.

## Platform direction

The current proposal is a responsive, local-first Progressive Web App (PWA), so the same product can work on iPhone, Android tablets, and desktop browsers. The initial stack proposal is React + TypeScript, IndexedDB, and a cloud backend candidate such as Supabase. These choices remain subject to technical validation.

## Documentation

- [Product requirements](PRD.md)
- [Roadmap](ROADMAP.md)
- [Architecture](ARCHITECTURE.md)
- [Financial logic and invariants](FINANCIAL-LOGIC.md)
- [Decision log](DECISIONS.md)

## Current status

**Planning and foundation.** No production implementation is claimed yet. The next step is to validate the stack with a minimal responsive PWA shell and establish the domain/data model before building financial features.

## Important boundaries

- Core tracking must work without a bank connection.
- Bank synchronization is planned as read-only and depends on a suitable authorized provider.
- The MVP will not initiate payments, custody funds, or execute trades.
- Market prices and forecasts must show their source/timestamp and must not be presented as guaranteed.
- Financial calculations require automated tests before release.
