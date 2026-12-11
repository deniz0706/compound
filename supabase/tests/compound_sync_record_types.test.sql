-- Run with: supabase test db
begin;

create extension if not exists pgtap with schema extensions;
select extensions.plan(3);

insert into auth.users (
  id, aud, role, email, encrypted_password, email_confirmed_at,
  raw_app_meta_data, raw_user_meta_data, created_at, updated_at
) values (
  '30000000-0000-4000-8000-000000000003', 'authenticated', 'authenticated',
  'compound-sync-assets@example.test', '', now(),
  '{"provider":"email","providers":["email"]}', '{}', now(), now()
) on conflict (id) do nothing;

select set_config('request.jwt.claim.sub', '30000000-0000-4000-8000-000000000003', true);
set local role authenticated;

select extensions.is(
  (public.apply_compound_mutation(
    'd0000000-0000-4000-8000-000000000001',
    'debts',
    'd1000000-0000-4000-8000-000000000001',
    null,
    '{"id":"d1000000-0000-4000-8000-000000000001","updated_at":"2026-12-11T10:00:00Z","deleted_at":null,"name":"Personal loan"}'::jsonb,
    '2026-12-11T10:00:00Z'::timestamptz,
    null
  )->>'status'),
  'accepted',
  'Debt records can be synchronized'
);

select extensions.is(
  (public.apply_compound_mutation(
    'd0000000-0000-4000-8000-000000000002',
    'assetHoldings',
    'd1000000-0000-4000-8000-000000000002',
    null,
    '{"id":"d1000000-0000-4000-8000-000000000002","updated_at":"2026-12-11T10:01:00Z","deleted_at":null,"name":"Bitcoin"}'::jsonb,
    '2026-12-11T10:01:00Z'::timestamptz,
    null
  )->>'status'),
  'accepted',
  'Asset holding records can be synchronized'
);

select extensions.is(
  (public.apply_compound_mutation(
    'd0000000-0000-4000-8000-000000000003',
    'assetValuations',
    'd1000000-0000-4000-8000-000000000003',
    null,
    '{"id":"d1000000-0000-4000-8000-000000000003","updated_at":"2026-12-11T10:02:00Z","deleted_at":null,"holdingId":"d1000000-0000-4000-8000-000000000002"}'::jsonb,
    '2026-12-11T10:02:00Z'::timestamptz,
    null
  )->>'status'),
  'accepted',
  'Asset valuation records can be synchronized'
);

reset role;
select set_config('request.jwt.claim.sub', '', true);
select * from extensions.finish();
rollback;
