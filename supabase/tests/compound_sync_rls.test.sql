-- Run with: supabase test db
begin;

create extension if not exists pgtap with schema extensions;

select extensions.plan(14);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values
  ('10000000-0000-4000-8000-000000000001', 'authenticated', 'authenticated',
   'compound-sync-a@example.test', '', now(), '{"provider":"email","providers":["email"]}',
   '{}', now(), now()),
  ('20000000-0000-4000-8000-000000000002', 'authenticated', 'authenticated',
   'compound-sync-b@example.test', '', now(), '{"provider":"email","providers":["email"]}',
   '{}', now(), now())
on conflict (id) do nothing;

select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
set local role authenticated;

select extensions.is(
  (public.apply_compound_mutation(
    'a0000000-0000-4000-8000-000000000001',
    'accounts',
    'a1000000-0000-4000-8000-000000000001',
    null,
    '{"id":"a1000000-0000-4000-8000-000000000001","updated_at":"2026-12-10T10:00:00Z","deleted_at":null,"owner_id":"20000000-0000-4000-8000-000000000002","name":"A account"}'::jsonb,
    '2026-12-10T10:00:00Z'::timestamptz,
    null
  )->>'status'),
  'accepted',
  'User A can create an owned record'
);

select extensions.is(
  (public.apply_compound_mutation(
    'a0000000-0000-4000-8000-000000000001',
    'accounts',
    'a1000000-0000-4000-8000-000000000001',
    null,
    '{"id":"a1000000-0000-4000-8000-000000000001","updated_at":"2026-12-10T10:00:00Z","deleted_at":null,"owner_id":"20000000-0000-4000-8000-000000000002","name":"A account"}'::jsonb,
    '2026-12-10T10:00:00Z'::timestamptz,
    null
  )->>'status'),
  'already_applied',
  'Exact retry returns the original receipt'
);

select extensions.throws_ok(
  $$select public.apply_compound_mutation(
    'a0000000-0000-4000-8000-000000000001',
    'accounts',
    'a1000000-0000-4000-8000-000000000001',
    null,
    '{"id":"a1000000-0000-4000-8000-000000000001","updated_at":"2026-12-10T10:01:00Z","deleted_at":null,"name":"altered"}'::jsonb,
    '2026-12-10T10:01:00Z'::timestamptz,
    null
  )$$,
  '22023',
  null,
  'Reusing an operation ID with changed content is rejected'
);

select extensions.throws_ok(
  $$insert into public.compound_records (
    owner_id, record_type, record_id, payload, updated_at, revision, last_operation_id
  ) values (
    auth.uid(), 'accounts', 'a2000000-0000-4000-8000-000000000002',
    '{"id":"a2000000-0000-4000-8000-000000000002","updated_at":"2026-12-10T10:00:00Z"}',
    '2026-12-10T10:00:00Z', 1, 'a0000000-0000-4000-8000-000000000002'
  )$$,
  '42501',
  null,
  'Authenticated clients cannot bypass the mutation RPC'
);


select extensions.is(
  (public.apply_compound_mutation(
    'a0000000-0000-4000-8000-000000000010',
    'cardStatements',
    'a1000000-0000-4000-8000-000000000010',
    null,
    '{"id":"a1000000-0000-4000-8000-000000000010","updated_at":"2026-12-10T10:10:00Z","deleted_at":null,"accountId":"a1000000-0000-4000-8000-000000000011","currency":"TRY","closingDate":"2026-12-10","paymentDueDate":"2027-01-05","statementBalanceMinorUnits":10000,"actualMinimumPaymentMinorUnits":2000,"payments":[]}'::jsonb,
    '2026-12-10T10:10:00Z'::timestamptz,
    null
  )->>'status'),
  'accepted',
  'Bank-confirmed card statements are supported sync record types'
);

select extensions.is(
  (public.apply_compound_mutation(
    'a0000000-0000-4000-8000-000000000002',
    'accounts',
    'a1000000-0000-4000-8000-000000000001',
    '2026-12-10T10:00:00Z'::timestamptz,
    '{"id":"a1000000-0000-4000-8000-000000000001","updated_at":"2026-12-10T10:05:00Z","deleted_at":null,"name":"A account updated"}'::jsonb,
    '2026-12-10T10:05:00Z'::timestamptz,
    null
  )->>'status'),
  'accepted',
  'Update succeeds against the exact current base version'
);

select extensions.is(
  (public.apply_compound_mutation(
    'a0000000-0000-4000-8000-000000000003',
    'accounts',
    'a1000000-0000-4000-8000-000000000001',
    '2026-12-10T10:00:00Z'::timestamptz,
    '{"id":"a1000000-0000-4000-8000-000000000001","updated_at":"2026-12-10T10:06:00Z","deleted_at":null,"name":"stale edit"}'::jsonb,
    '2026-12-10T10:06:00Z'::timestamptz,
    null
  )->>'status'),
  'conflict',
  'Stale base version is preserved as a conflict'
);

select extensions.is(
  (public.apply_compound_mutation(
    'a0000000-0000-4000-8000-000000000004',
    'accounts',
    'a1000000-0000-4000-8000-000000000001',
    '2026-12-10T10:05:00Z'::timestamptz,
    '{"id":"a1000000-0000-4000-8000-000000000001","updated_at":"2026-12-10T10:07:00Z","deleted_at":"2026-12-10T10:07:00Z","name":"A account"}'::jsonb,
    '2026-12-10T10:07:00Z'::timestamptz,
    '2026-12-10T10:07:00Z'::timestamptz
  )->>'status'),
  'accepted',
  'Soft deletion is stored as an accepted tombstone'
);

select extensions.ok(
  (select deleted_at is not null from public.compound_records
   where record_type = 'accounts'
     and record_id = 'a1000000-0000-4000-8000-000000000001'),
  'Soft-deleted record remains available as a tombstone'
);

select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', true);

select extensions.is(
  (select count(*)::integer from public.compound_records
   where record_id = 'a1000000-0000-4000-8000-000000000001'),
  0,
  'User B cannot read User A records'
);

select extensions.is(
  (public.apply_compound_mutation(
    'b0000000-0000-4000-8000-000000000001',
    'accounts',
    'a1000000-0000-4000-8000-000000000001',
    null,
    '{"id":"a1000000-0000-4000-8000-000000000001","updated_at":"2026-12-10T11:00:00Z","deleted_at":null,"name":"B account"}'::jsonb,
    '2026-12-10T11:00:00Z'::timestamptz,
    null
  )->>'status'),
  'accepted',
  'User B can create a separate record with the same record UUID'
);

select extensions.is(
  (select count(*)::integer from public.compound_records
   where record_id = 'a1000000-0000-4000-8000-000000000001'),
  1,
  'User B sees only their own same-ID record'
);

reset role;
select set_config('request.jwt.claim.sub', '10000000-0000-4000-8000-000000000001', true);
set local role authenticated;

select extensions.is(
  (select count(*)::integer from public.compound_records
   where record_id = 'a1000000-0000-4000-8000-000000000001'),
  1,
  'User A still sees only their own same-ID record'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role anon;

select extensions.throws_ok(
  $anon$select public.apply_compound_mutation(
    'c0000000-0000-4000-8000-000000000001',
    'accounts',
    'c1000000-0000-4000-8000-000000000001',
    null,
    '{"id":"c1000000-0000-4000-8000-000000000001","updated_at":"2026-12-10T12:00:00Z","deleted_at":null}'::jsonb,
    '2026-12-10T12:00:00Z'::timestamptz,
    null
  )$anon$,
  '42501',
  null,
  'Anonymous clients cannot execute the mutation RPC'
);

reset role;
select * from extensions.finish();
rollback;
