# Supabase sync setup

This repository now contains the first server-side sync migration. The application is still local-only: do not add credentials or enable a client sync toggle until the transport and pull/checkpoint implementation are complete.

## Create the project

1. Create a Supabase project and keep the project URL and publishable/anon key available for the later client integration.
2. Enable the authentication provider selected for the app (email OTP is a suitable initial option).
3. Apply both migrations in order through the Supabase SQL Editor or Supabase CLI: `202612100001_initial_sync.sql`, then `202612100002_card_statements.sql`.
4. Confirm both tables have Row Level Security enabled:
   - `public.compound_records`
   - `public.compound_sync_operations`

## Security contract

- Each row is scoped to `auth.uid()` through `owner_id`.
- Authenticated clients can read only their own records and operation receipts.
- Direct client INSERT, UPDATE and DELETE privileges are revoked.
- Mutations must go through `apply_compound_mutation`, which derives the owner from the authenticated JWT; the caller cannot choose another owner.
- The RPC serializes all writes for one owner (and additionally locks the target record), checks the exact base version, stores an idempotency receipt, and returns either an accepted result or both conflict context and remote snapshot.
- The owner-wide transaction lock is intentional: a per-record lock alone would allow a lower sequence number to commit after a higher one, which can make a paginated pull cursor skip data.
- Tombstones remain rows with `deleted_at`; do not physically delete financial records during normal sync.
- `change_sequence` is a server-generated, per-owner commit-ordered pull cursor. The client must persist its last fully applied cursor and pull pages in ascending sequence order; only advance the cursor after every row in the page has been applied locally.
- Never put a Supabase service-role key in the browser, PWA, Android app, repository, or client environment. The future client uses only the project URL and publishable/anon key; RLS is the security boundary.

## Automated database tests

A pgTAP test file is included at `supabase/tests/compound_sync_rls.test.sql`. Run `supabase start` followed by `supabase test db` locally. The test checks owner isolation, same-UUID separation across users, exact retry behavior, idempotency-key misuse, optimistic concurrency, tombstone retention, and rejection of direct client inserts.

GitHub Actions now runs the database suite through `.github/workflows/supabase-db-test.yml` whenever Supabase files change, on pull requests touching those files, and on manual dispatch. The workflow initializes a temporary local Supabase configuration and starts the database stack; it does not connect to or modify a hosted project. A successful workflow run is required before changing the migration or enabling client sync.

## Required verification before connecting real financial data

Use two separate authenticated test users, A and B.

| Test | Expected result |
| --- | --- |
| A reads A's record | Visible |
| B reads A's record | No row returned |
| A reads A's operation receipt | Visible |
| B reads A's operation receipt | No row returned |
| Anonymous caller invokes mutation RPC | Rejected |
| A creates a record with null base version | Accepted, revision 1 |
| A retries the exact same operation ID and payload | `already_applied`, same revision |
| A reuses that operation ID with a different payload | Rejected |
| A updates using the current `updated_at` as base | Accepted, revision increments |
| A updates using an old base version | Conflict; current remote snapshot returned |
| B creates the same record UUID | Separate B-owned row; no access to A's row |
| A soft-deletes a record | Tombstone is returned in A's pull stream |

Do not enable production sync until these checks pass and the client has tests for interrupted uploads, duplicate retries, pagination boundaries, and conflict preservation.

## Current implementation boundary

The migrations define storage, RLS, the atomic push RPC, idempotency receipts, and a monotonic pull sequence. The second migration extends the record-type allowlist for bank-confirmed card statements. It does not yet include a Supabase client, auth screens, pull RPC/adapter, persisted pull cursor, background sync worker, or conflict-resolution UI. Those remain separate implementation steps.
