# COMPOUND — Decision Log

Record material decisions and rationale here. Add entries rather than silently rewriting history.

## D-001 — Product scope
**Status:** Accepted  
**Decision:** COMPOUND is a personal finance and capital-management app, not merely an expense or subscription tracker.  
**Reason:** The core value is controlling cash flow, building capital, and understanding assets and liabilities.

## D-002 — Base reporting currency
**Status:** Accepted  
**Decision:** TRY is the default consolidated reporting currency. Accounts and transactions retain native currencies; other report currencies may be supported later.  
**Reason:** The initial use case is personal finance in Türkiye while multi-currency support remains necessary.

## D-003 — Separate emergency reserve and investable capital
**Status:** Accepted  
**Decision:** Maintain two distinct goals: an emergency reserve and a primary investable-capital pool.  
**Reason:** A safety buffer and capital intended for future investment have different purposes.

## D-004 — Protect obligations before allocation
**Status:** Accepted  
**Decision:** Percentage-based saving applies to eligible received income after accounting for required near-term obligations according to user rules.  
**Reason:** Aggressive saving should not create avoidable short-term borrowing.

## D-005 — PWA-first cross-platform strategy
**Status:** Proposed; validation required  
**Decision:** Start with a responsive React + TypeScript PWA rather than a native iOS-first app.  
**Reason:** One codebase can serve iPhone, Android tablet, and desktop without paid Apple Developer membership for personal Home Screen installation.  
**Validation:** Test iOS Safari installation, storage persistence, offline flows, and notification constraints on the target device.

## D-006 — Local-first core
**Status:** Accepted as a product requirement  
**Decision:** Core account and transaction workflows must work offline.  
**Reason:** Financial records should remain accessible and entry should not depend on connectivity.

## D-007 — Bank connections are desired, provider-dependent
**Status:** Accepted  
**Decision:** Plan read-only bank synchronization through an authorized provider after checking Turkish coverage, consent, security, pricing, and terms. Never request bank passwords directly.  
**Reason:** Automatic import is valuable, but provider availability and regulatory requirements cannot be assumed.

## D-008 — Decimal-safe calculations
**Status:** Accepted  
**Decision:** Use integer minor units or a decimal-safe representation; do not rely on ordinary floating-point arithmetic for persisted money.  
**Reason:** Rounding errors can corrupt balances and reports.

## D-009 — No payment initiation in MVP
**Status:** Accepted  
**Decision:** MVP is tracking and planning only; it will not initiate payments, hold funds, or execute trades.  
**Reason:** These capabilities increase security, compliance, and integration complexity.

## D-010 — Product name
**Status:** Working name  
**Decision:** Use COMPOUND as the repository and working product name.  
**Reason:** It communicates compounding and long-term capital growth.  
**Caveat:** Brand, trademark, domain, and app-store availability have not been cleared.