# COMPOUND — Architecture

**Status:** Proposed architecture; validate with small technical spikes before locking implementation details.

## 1. Product and platform direction

COMPOUND will use one shared application codebase for Android and iPhone.

- **Shared app:** React + TypeScript.
- **Android (primary test platform):** Capacitor native shell; every versioned app release must include a real, signed, installable APK.
- **iPhone (secondary platform):** installable PWA from Safari initially, without requiring a paid Apple Developer membership for personal use.
- **Responsive web:** the same app can also run in a desktop browser.

Android is the primary development and test target. iPhone support is also a requirement, but it must not delay or replace the Android APK deliverable. APK output is mandatory for every versioned release.

### Proposed stack
- Frontend: React + TypeScript.
- Build tooling: Vite.
- Android bridge/package: Capacitor.
- PWA: web app manifest and service worker.
- Local persistence: IndexedDB behind a typed repository layer.
- Cloud/backend: Supabase (PostgreSQL, Auth, Realtime where useful, optional Storage).
- Testing: Vitest for domain/unit tests plus repository, sync, and device-level tests.

Validate offline behavior, sync, deployment, platform constraints, and costs before treating every vendor choice as final.

## 2. Layers

1. Presentation: screens, forms, navigation, responsive layout.
2. Application: use cases such as create transaction, allocate income, reserve payment, calculate net worth, and sync changes.
3. Domain: currency-safe money types, ledger rules, accounts, goals, liabilities, calculations. No platform or network dependencies.
4. Infrastructure: IndexedDB, cloud API, authentication, sync engine, import adapters, price providers, notifications.
5. Platform adapters: Capacitor/native capabilities on Android and browser/PWA capabilities on iOS.

Financial rules belong in domain/application layers, not UI components. Platform-specific code must stay behind adapters; do not fork finance logic by platform.

## 3. Local-first data and cloud synchronization

Both devices use the same signed-in account and synchronize through the cloud. IndexedDB is the local persistence layer for immediate reads/writes; Supabase is the shared synchronization point.

### Expected behavior
- Core records can be created, viewed, and edited offline.
- Every record has a stable UUID, owner/user ID, created timestamp, updated timestamp, and sync metadata as appropriate.
- Local changes are committed immediately and added to a durable outbox.
- When online, the sync worker sends pending changes and retrieves remote changes.
- Retries are safe and idempotent; the same mutation must not create duplicate financial records.
- The UI exposes sync state and meaningful errors; it never silently claims a failed sync succeeded.
- Deletes use tombstones/soft-delete metadata until the server has acknowledged them, so they propagate to other devices.
- Initial sign-in/device setup performs a controlled initial sync.
- Conflict handling is designed per record type. Do not blindly apply last-write-wins to financial transactions or account balances. Prefer immutable ledger events where possible; conflicting edits should be detected and resolved without losing either version.
- Supabase Row Level Security must isolate every user's data. Realtime may improve responsiveness, but correctness must not depend on a persistent socket; pull sync and retry remain available.
- Backup/export remains available independently of cloud sync.

### Suggested sync flow
1. Save the change locally in a database transaction.
2. Add an outbox operation with a stable operation ID.
3. Push pending operations to an authenticated backend endpoint/database.
4. Server validates ownership, schema, and idempotency.
5. Pull changes after the last acknowledged server cursor.
6. Apply remote changes locally and update sync metadata.
7. Retry transient failures with bounded backoff; surface persistent failures.

Never put Supabase service-role keys or other private secrets in the client bundle. Use authenticated user sessions and server-side policies.

## 4. Cost and hosting policy

- Start with Supabase Free; do not subscribe to a paid cloud plan during initial development.
- Keep the app usable offline even when cloud synchronization is temporarily unavailable.
- Track database size, bandwidth/egress, storage, and project activity against the free quotas.
- Free-tier inactivity pausing and lack of automatic database backups are known limitations. Maintain independent export/backup capability and test restore.
- Move to Supabase Pro only when the free-tier limitations materially affect reliability or usage, and review the current price/quotas before upgrading.
- Use a free static-hosting tier for the PWA during personal development where its terms fit the use case. Hosting choice is replaceable and must not be coupled to domain logic.
- APK builds should be reproducible locally; distributing release APK artifacts should not require a paid mobile-app store account.

Pricing and quotas change; verify them before enabling billing. Do not enable paid usage or add a payment method without explicit approval.

## 5. Android APK continuity and release rule

Every versioned COMPOUND app release must provide a signed APK. Internal development commits do not each need a distributable APK, but no release version is complete without its APK artifact.

- Keep the Android application ID/package ID stable after the first distributed build.
- Keep the release signing key/keystore stable and securely backed up; never commit it to Git.
- Increment versionCode for every distributed APK; update versionName.
- Preserve database schema compatibility and use explicit, tested migrations.
- Do not clear app data during upgrades.
- Test upgrade installation from the previous release with existing local data before distributing a new APK.
- Keep debug and release signing configurations separate. Never distribute a debug-signed build as the permanent upgrade path.
- Provide the APK artifact alongside release notes, with a clear version number.

Losing or changing the release signing key can prevent in-place upgrades; key custody is release-critical.

## 6. Design system

Use Monarch Money as a visual reference for clarity and premium personal-finance presentation, not as a UI to copy.

- Calm, polished, uncluttered dashboard.
- Clear typography and strong information hierarchy.
- Spacious layouts and restrained separators; avoid boxing every element into bordered cards.
- Readable charts and clear cash-flow/goal/asset summaries.
- Consistent design tokens for color, spacing, type, radius, elevation, and motion.
- Light and dark themes.
- Mobile-first interactions that also use tablet space effectively.
- Accessibility, contrast, and legible financial number formatting.

Build a COMPOUND identity rather than reproducing Monarch branding or screens.

## 7. iOS/PWA constraints

Install from Safari using Add to Home Screen. A PWA avoids the paid Apple Developer membership requirement for ordinary personal Home Screen installation.

- Background execution is limited.
- Push notifications depend on supported iOS versions, Home Screen installation, and user permission.
- Continuous background bank sync cannot be assumed.
- Platform storage can be evicted; backup and cloud sync are important.

## 8. Security boundaries

- Never collect bank login passwords.
- Provider tokens/credentials belong only in a secure backend secret store.
- Use provider-hosted consent/authorization flows.
- Enforce per-user authorization and database row-level security.
- Use HTTPS and secure session handling.
- Never place private API keys in frontend bundles or the repository.
- Minimize logs containing transaction details or identifying financial data.
- Provide session revocation and data export/deletion paths.
- Protect signing keys, Supabase secrets, and deployment credentials outside the repository.

## 9. Integrations

### Bank data
Use an authorized open-banking provider or bank-supported authorization flow. Start read-only. Research provider coverage, regulatory status, consent duration, pricing, and capabilities before selection.

### Market data
Use adapters per asset class/provider. Persist instrument/asset identifier, quoted currency, price, source, observation timestamp, and retrieval timestamp. Never overwrite historical transaction FX values with current rates.

## 10. Suggested project structure

- src/app/
- src/components/
- src/features/
- src/domain/
- src/application/
- src/infrastructure/database/
- src/infrastructure/sync/
- src/infrastructure/auth/
- src/infrastructure/providers/
- src/platform/capacitor/
- src/styles/
- src/tests/
- android/

Keep modules purposeful; do not create a layer or folder for every tiny function.

## 11. Decision process

Record material decisions and rationale in DECISIONS.md. Revisit them when prototypes or provider constraints supply new evidence; do not silently change financial semantics.

## 12. First-release data model and local-only boundary

The first release is local-only: no sign-in, user-facing account system, Supabase client, or cloud sync. The code and schema must nevertheless be sync-ready.

### Record contract
- Use UUID v4 identifiers generated on the client. Never use auto-incrementing IDs for domain records.
- Persist `created_at` and `updated_at` as UTC ISO-8601 timestamps.
- Include nullable `deleted_at` for soft deletion. A deletion is a tombstone, not immediate physical removal; permanent cleanup is a later retention/sync concern.
- Include nullable `owner_id` in the future cloud-facing schema contract, but do not invent a local login or user identity in v1. The first local profile can be device-local metadata, not an authenticated account.
- Keep sync metadata (such as sync state, remote revision/cursor, and outbox operation IDs) in infrastructure tables rather than mixing transport state into financial calculations.

### Money contract
- Store money as integer minor units plus an ISO 4217 currency code on every amount.
- Do not assume every currency has two decimal places; use currency metadata to determine minor-unit precision. TRY 12.50 is 1250 kuruş.
- Use safe-integer validation and reject values outside the supported range. Never serialize monetary values through binary floating-point calculations.
- A multi-currency sum requires an explicit conversion with a stored rate, source, and observation time.

### Local persistence contract
- IndexedDB is the source of truth in v1. All core workflows must work without a network connection.
- Put database access behind a small typed repository interface so the UI and domain do not depend on IndexedDB APIs.
- Schema changes require numbered migrations. Never clear the database as a migration strategy.
- Export/restore must be designed independently of cloud sync.

### Future sync contract
- Supabase is not initialized in v1. When introduced, every user-owned table must have RLS enabled and policies for select/insert/update/delete that bind rows to the authenticated user (for example, `auth.uid() = owner_id`). Test policies with two distinct users; UI filtering is not a security boundary.
- Resolve conflicts by record semantics. Do not apply blanket last-write-wins to financial transactions or balances. Preserve competing edits for review or use auditable correction events where appropriate.
- A cloud backup is not a substitute for versioned exports or tested restore.


### Conflict-safe sync resolution prototype

- A pending local mutation records its stable operation ID, record type/ID, the exact `baseUpdatedAt` version it was edited from, and the local record snapshot.
- A remote snapshot carries a monotonically increasing server revision and the current record.
- A local mutation may be pushed only if the remote record still matches its base version. A matching local timestamp is treated as an idempotent already-applied operation.
- If both sides changed, or an expected remote record disappeared, the result is a conflict that preserves both snapshots (the remote snapshot may be absent).
- The domain resolver never writes to IndexedDB or the network and never picks a winner. A future UI must let the user inspect and resolve conflicts explicitly.
- This is a tested policy prototype, not a connected sync engine. There is no outbox, Supabase schema, authentication, or network sync yet.


### Durable local sync storage prototype

- IndexedDB schema v10 adds `syncOutbox` and `syncConflicts`; existing financial stores are preserved by a numbered migration.
- `persistLocalMutation` atomically writes a record snapshot and its outbox envelope in one IndexedDB transaction, recording the exact prior `updated_at` as the base version.
- The outbox tracks attempts and the last failure, and removes an operation only after an explicit acknowledgement.
- Conflicts preserve local and remote snapshots until an explicit user action removes the conflict.
- Portable backup format v2 includes both pending outbox operations and unresolved conflicts, so a device export does not discard unsynchronized work.
- Important current boundary: this is storage infrastructure only. Existing feature repositories have not all been migrated to write through the outbox, and there is no network worker, authentication, Supabase endpoint, or automatic sync yet. Do not present records as synchronized until those pieces exist.


### Outbox coverage and acknowledgement identity

- Financial repository mutations now enqueue their record snapshots in the same IndexedDB transaction as the corresponding write, including soft deletions, recurring occurrence + template advancement, goal-allocation transfer batches, and provider FX imports.
- The remote snapshot contract includes `lastOperationId`. Matching `updated_at` alone is not sufficient to acknowledge a retry: only the exact operation ID plus matching record version is considered already applied. This prevents coincidental timestamp equality from silently dropping a distinct mutation.
- The server must persist the last accepted operation ID with each record (or provide an equivalent durable idempotency ledger) before the future transport can use this resolver.
- The outbox is still not a connected sync service. No user authentication, server mutation API, pull cursor, or background transport exists yet.


## Category identity and calendar semantics — 2026-12-10

- Every category, including built-in categories, is a persisted entity with a stable UUID, kind, optional parent, color, icon, sort order, archive timestamp, and system marker.
- Built-in category IDs are deterministic constants. Transactions, budgets, and recurring templates reference category IDs, never display names.
- IndexedDB schema v11 converts legacy name references to IDs in one versionchange transaction, enriches existing custom categories, seeds built-ins, and preserves unknown historical labels by creating migration categories. IndexedDB versionchange atomicity means a failed upgrade aborts rather than partially applying writes.
- Backup format v3 emits full category entities. v1/v2 imports convert name references, seed built-ins, preserve unknown labels, and normalize legacy sync snapshots before restore.
- Category rename preserves IDs; merge atomically rewrites transaction, budget, and recurring references and archives the source; archive preserves history; active child categories prevent archiving or merging their parent.
- Monthly budgets can optionally include all descendant category IDs when calculating spend.
- Calendar-only dates and month keys use explicit Europe/Istanbul helpers. Date-only transaction timestamps are anchored at Istanbul noon; UTC timestamps remain appropriate for record metadata and event instants.
- src/features/categories owns category state/actions and reusable selection UI. src/features/dashboard owns the dashboard orchestration hook. Financial rules remain pure functions under src/domain.
