# COMPOUND — Architecture

**Status:** Proposed architecture; validate with a small technical spike before implementation.

## 1. Direction
Build web/PWA-first so one application can serve iPhone, Android tablet, and desktop without requiring a paid Apple Developer membership for personal iPhone installation.

### Proposed stack
- Frontend: React + TypeScript.
- Build tooling: Vite.
- UI: responsive, accessible component system.
- PWA: web app manifest and service worker.
- Local persistence: IndexedDB behind a typed repository layer.
- Cloud/backend candidate: Supabase (PostgreSQL, Auth, optional Storage).
- Charts: select a maintained library after dashboard prototypes.
- Testing: domain unit tests, repository integration tests, and browser-level tests.

This is a proposal, not a vendor commitment, until offline behavior, sync, deployment, and costs are validated.

## 2. Layers
1. Presentation: screens, forms, navigation, responsive layout.
2. Application: use cases such as create transaction, allocate income, reserve payment, calculate net worth.
3. Domain: currency-safe money types, ledger rules, accounts, goals, liabilities, calculations.
4. Infrastructure: IndexedDB, cloud API, authentication, import adapters, price providers, notifications.

Financial rules belong in domain/application layers, not UI components.

## 3. Local-first behavior
- Core records are created and read locally.
- The app remains useful offline.
- Cloud sync must not silently overwrite conflicting financial records.
- Records use stable IDs and created/updated timestamps; sync state is tracked where needed.
- Conflict resolution is explicit; financial transactions must not blindly use last-write-wins where edits could be lost.
- Export and backup/restore work independently of bank connections.

## 4. iOS/PWA constraints
Install from Safari using Add to Home Screen. A PWA avoids the paid Apple Developer membership requirement for ordinary personal Home Screen installation.

Design around iOS limitations:
- Background execution is limited.
- Push notifications depend on supported iOS versions, Home Screen installation, and user permission.
- Continuous background bank sync cannot be assumed.
- Platform storage can be evicted; backup and sync are important.

## 5. Security boundaries
- Never collect bank login passwords.
- Provider tokens/credentials belong only in a secure backend secret store.
- Use provider-hosted consent/authorization flows.
- Enforce per-user authorization and database row-level security.
- Use HTTPS and secure session handling.
- Never place private API keys in frontend bundles or the repository.
- Minimize logs containing transaction details or identifying financial data.
- Provide session revocation and data export/deletion paths.

## 6. Integrations

### Bank data
Use an authorized open-banking provider or bank-supported authorization flow. Start read-only. Research provider coverage, regulatory status, consent duration, pricing, and capabilities before selection.

### Market data
Use adapters per asset class/provider. Persist instrument/asset identifier, quoted currency, price, source, observation timestamp, and retrieval timestamp. Never overwrite historical transaction FX values with current rates.

## 7. Suggested project structure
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
- src/infrastructure/database/
- src/infrastructure/sync/
- src/infrastructure/providers/
- src/styles/
- src/tests/

## 8. Decision process
Record material decisions and rationale in DECISIONS.md. Revisit them when prototypes or provider constraints supply new evidence; do not silently change financial semantics.