# COMPOUND — Architecture

**Status:** Proposed architecture; validate with small technical spikes before locking implementation details.

## 1. Product and platform direction

COMPOUND will use one shared application codebase for Android and iPhone.

- **Shared app:** React + TypeScript.
- **Android (primary test platform):** Capacitor native shell; every versioned app release must include a real, signed, installable APK.
- **iPhone (secondary platform):** installable PWA from Safari initially, without requiring a paid Apple Developer membership for personal use.
- **Responsive web:** the same app can also run in a desktop browser.

Android is the primary development and test target. iPhone support is also a requirement, but it must not delay or replace the Android APK deliverable. This is not an Android-only website: APK output is mandatory for every versioned release.

### Proposed stack
- Frontend: React + TypeScript.
- Build tooling: Vite.
- Android bridge/package: Capacitor.
- PWA: web app manifest and service worker for browser/Home Screen use.
- Local persistence: IndexedDB behind a typed repository layer.
- Cloud/backend: Supabase (PostgreSQL, Auth, Realtime where useful, optional Storage).
- Charts: select a maintained library after dashboard prototypes.
- Testing: domain unit tests, repository/sync integration tests, and browser/device-level tests.

Validate offline behavior, sync, deployment, platform constraints, and costs before treating every vendor choice as final.

## 2. Layers

1. Presentation: screens, forms, navigation, responsive layout.
2. Application: use cases such as create transaction, allocate income, reserve payment, calculate net worth, and sync changes.
3. Domain: currency-safe money types, ledger rules, accounts, goals, liabilities, calculations. No platform or network dependencies.
4. Infrastructure: IndexedDB, cloud API, authentication, sync engine, import adapters, price providers, notifications.
5. Platform adapters: Capacitor/native capabilities on Android and browser/PWA capabilities on iOS.

Financial rules belong in domain/application layers, not UI components. Platform-specific code must stay behind adapters; do not fork the finance logic by platform.

## 3. Local-first data and cloud synchronization

Both devices use the same signed-in account and synchronize through the cloud. IndexedDB is the local source for immediate reads/writes; the backend is the shared synchronization point.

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
- Supabase Row Level Security must isolate every user's data. Realtime may improve responsiveness, but correctness must not depend on a persistent socket; periodic/pull sync and retry remain available.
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

## 4. Android APK continuity and release rule

Every versioned COMPOUND app release must provide a signed APK. Internal development commits do not each need a distributable APK, but no release version is considered complete without its APK artifact.

- Keep the Android application ID/package ID stable after the first distributed build.
- Keep the release signing key/keystore stable and securely backed up; never commit it to Git.
- Increment versionCode for every distributed APK; update the human-readable versionName.
- Preserve database schema compatibility and use explicit, tested migrations.
- Do not clear app data during upgrades.
- Test upgrade installation from the previous release with existing local data before distributing a new APK.
- Keep debug and release signing configurations separate. Never distribute a debug-signed build as the permanent upgrade path.
- Publish or provide the APK artifact alongside the release notes, with a clear version number.

Losing or changing the release signing key can prevent in-place upgrades; key custody is a release-critical concern.

## 5. Design system

Use Monarch Money as a visual reference for clarity and premium personal-finance presentation, not as a UI to copy.

Design principles:
- Calm, polished, uncluttered dashboard.
- Clear typography and strong information hierarchy.
- Spacious layouts and restrained separators; avoid boxing every element into bordered cards.
- Readable charts and clear cash-flow/goal/asset summaries.
- Consistent design tokens for color, spacing, type, radius, elevation, and motion.
- Light and dark themes.
- Mobile-first interactions that also use tablet space effectively.
- Accessibility, contrast, and legible financial number formatting.

Build a COMPOUND identity rather than reproducing Monarch branding or screens.

## 6. iOS/PWA constraints

Install from Safari using Add to Home Screen. A PWA avoids the paid Apple Developer membership requirement for ordinary personal Home Screen installation.

Design around iOS limitations:
- Background execution is limited.
- Push notifications depend on supported iOS versions, Home Screen installation, and user permission.
- Continuous background bank sync cannot be assumed.
- Platform storage can be evicted; backup and cloud sync are important.

## 7. Security boundaries

- Never collect bank login passwords.
- Provider tokens/credentials belong only in a secure backend secret store.
- Use provider-hosted consent/authorization flows.
- Enforce per-user authorization and database row-level security.
- Use HTTPS and secure session handling.
- Never place private API keys in frontend bundles or the repository.
- Minimize logs containing transaction details or identifying financial data.
- Provide session revocation and data export/deletion paths.
- Protect signing keys, Supabase secrets, and deployment credentials outside the repository.

## 8. Integrations

### Bank data
Use an authorized open-banking provider or bank-supported authorization flow. Start read-only. Research provider coverage, regulatory status, consent duration, pricing, and capabilities before selection.

### Market data
Use adapters per asset class/provider. Persist instrument/asset identifier, quoted currency, price, source, observation timestamp, and retrieval timestamp. Never overwrite historical transaction FX values with current rates.

## 9. Suggested project structure

- src/app/
- src/components/
- src/features/accounts/
- src/features/transactions/
- src/features/budgets/
- src/features/goals/
- src/features/liabilities/
- src/features/calendar/
- src/features/assets/
- src/features/analytics/
- src/features/settings/
- src/domain/money/
- src/domain/ledger/
- src/domain/calculations/
- src/application/
- src/infrastructure/database/
- src/infrastructure/sync/
- src/infrastructure/auth/
- src/infrastructure/providers/
- src/platform/capacitor/
- src/styles/
- src/tests/
- android/ (generated/maintained Capacitor Android project as appropriate)

Keep modules purposeful; do not create a layer or folder for every tiny function.

## 10. Decision process

Record material decisions and rationale in DECISIONS.md. Revisit them when prototypes or provider constraints supply new evidence; do not silently change financial semantics.