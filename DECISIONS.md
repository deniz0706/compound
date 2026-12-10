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

## D-005 — Shared cross-platform codebase
**Status:** Accepted  
**Decision:** Use one React + TypeScript application codebase. Package Android through Capacitor as a real signed APK; provide iPhone access through an installable PWA initially. Android is the primary development and test target; iPhone support is also required.  
**Reason:** This avoids maintaining separate finance implementations while supporting the user's Android APK and iPhone requirements. Revisit native iOS packaging only if App Store distribution or unavailable PWA capabilities justify it.

## D-006 — Local-first with cloud sync
**Status:** Accepted as a product requirement  
**Decision:** Core account and transaction workflows work offline using local persistence, then synchronize two ways through an authenticated cloud backend (Supabase is the current candidate). The same account can be used on Android and iPhone.  
**Reason:** The app must remain usable without internet while keeping the user's devices in sync. Sync must be idempotent, retryable, observable, and conflict-aware; financial records must not be silently overwritten.

## D-007 — Android APK for every versioned release
**Status:** Accepted  
**Decision:** Every versioned app release must include a signed, installable APK. Keep Android application ID and release signing key stable; increment versionCode for every APK; test in-place upgrades and database migrations before release.  
**Reason:** Android is the primary test platform, and the user expects a fresh APK for each release that installs over the existing app without creating a second app or erasing local data. Release signing keys must never be committed to the repository.

## D-008 — Design direction
**Status:** Accepted as visual reference  
**Decision:** Use Monarch Money as inspiration for a calm, polished, legible finance interface, while creating original COMPOUND branding, components, and layouts.  
**Reason:** The reference communicates financial information clearly without unnecessary visual clutter. Do not copy its proprietary branding or screens.

## D-009 — Lean Git workflow
**Status:** Accepted  
**Decision:** Keep main releasable. Use short-lived branches only for meaningful isolated work or risky changes. Use PRs when review, separation, or validation materially helps; do not create branches, PRs, or automation workflows just for ceremony. Commits should be coherent and descriptive.  
**Reason:** Maintain traceability and quality without creating process overhead.

## D-010 — Bank connections are desired, provider-dependent
**Status:** Accepted  
**Decision:** Plan read-only bank synchronization through an authorized provider after checking Turkish coverage, consent, security, pricing, and terms. Never request bank passwords directly.  
**Reason:** Automatic import is valuable, but provider availability and regulatory requirements cannot be assumed.

## D-011 — Decimal-safe calculations
**Status:** Accepted  
**Decision:** Use integer minor units or a decimal-safe representation; do not rely on ordinary floating-point arithmetic for persisted money.  
**Reason:** Rounding errors can corrupt balances and reports.

## D-012 — No payment initiation in MVP
**Status:** Accepted  
**Decision:** MVP is tracking and planning only; it will not initiate payments, hold funds, or execute trades.  
**Reason:** These capabilities increase security, compliance, and integration complexity.

## D-013 — Product name
**Status:** Working name  
**Decision:** Use COMPOUND as the repository and working product name.  
**Reason:** It communicates compounding and long-term capital growth.  
**Caveat:** Brand, trademark, domain, and app-store availability have not been cleared.

## D-014 — Free-first cloud and hosting
**Status:** Accepted  
**Decision:** Start with Supabase Free and a suitable free static-hosting tier. Do not enable paid subscriptions or usage billing without explicit user approval. Keep local-first operation and independent backup/export so the app remains usable if a free cloud project pauses or reaches a quota. Reassess current limits and pricing before any upgrade.  
**Reason:** Early development and personal two-device use should not incur avoidable recurring costs. Reliability and backup requirements must still be respected.

## D-015 — Local-only first release, sync-ready schema
**Status:** Accepted  
**Decision:** v1 starts with IndexedDB only and has no sign-in or cloud sync. Domain records nevertheless use client-generated UUID v4 IDs, UTC `created_at`/`updated_at`, nullable `deleted_at`, and a future nullable `owner_id` contract. Keep sync transport metadata separate from financial domain data.  
**Reason:** Avoid the complexity of offline conflict resolution in the first release without making a later migration painful.

## D-016 — Currency minor units
**Status:** Accepted  
**Decision:** Store monetary values as safe integers in the currency's minor unit, with an ISO 4217 currency code on every amount. Currency precision comes from metadata; do not assume two decimal places globally. TRY 12.50 is 1250 kuruş.  
**Reason:** Deterministic calculations and multi-currency correctness.

## D-017 — RLS before cloud data
**Status:** Accepted  
**Decision:** Before any user financial data is stored in Supabase, enable and test Row Level Security on every user-owned table. Policies must enforce authenticated ownership for reads and writes; client-side filters are not authorization.  
**Reason:** Financial records must never be exposed across accounts.


## D-018 — Conflict-safe synchronization
**Status:** Accepted  \
**Decision:** A pending mutation records the exact remote `updated_at` version it was based on. Push only when that base still matches the remote record; recognize already-applied retries idempotently; preserve both local and remote snapshots when concurrent changes or unexpected remote deletion are detected. Never resolve financial conflicts with blanket last-write-wins.  \
**Reason:** A newer timestamp alone does not prove that one financial edit safely supersedes another. Both versions must remain recoverable until an explicit resolution policy is applied.


## D-019 — Stable category identity and hierarchy
**Status:** Accepted  
**Decision:** Built-in and user-created categories are persisted entities with stable IDs. Financial records reference category IDs, never names. Categories support parent/child relationships, color, icon, sort order, rename, merge, and archive. Historical references remain intact after archive.  
**Reason:** Display names are mutable and therefore unsafe as financial foreign keys; hierarchy is required for reliable roll-up budgets.

## D-020 — Istanbul calendar semantics
**Status:** Accepted  
**Decision:** User-facing calendar dates and month boundaries use the explicit Europe/Istanbul timezone. Persisted event timestamps remain UTC instants; date-only inputs are converted using Istanbul calendar semantics.  
**Reason:** UTC date slicing shifts the apparent day/month around local midnight and makes financial reports inconsistent.
