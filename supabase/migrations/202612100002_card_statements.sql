-- Extend the sync allowlist for bank-confirmed card statement records.
alter table public.compound_records
  drop constraint if exists compound_records_record_type_check;
alter table public.compound_records
  add constraint compound_records_record_type_check check (record_type in (
    'accounts', 'transactions', 'budgets', 'categories', 'obligations',
    'allocationRules', 'capitalGoals', 'recurringTransactions', 'exchangeRates', 'cardStatements'
  ));

alter table public.compound_sync_operations
  drop constraint if exists compound_sync_operations_record_type_check;
alter table public.compound_sync_operations
  add constraint compound_sync_operations_record_type_check check (record_type in (
    'accounts', 'transactions', 'budgets', 'categories', 'obligations',
    'allocationRules', 'capitalGoals', 'recurringTransactions', 'exchangeRates', 'cardStatements'
  ));

create or replace function public.apply_compound_mutation(
  p_operation_id uuid,
  p_record_type text,
  p_record_id uuid,
  p_base_updated_at timestamptz,
  p_payload jsonb,
  p_updated_at timestamptz,
  p_deleted_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_owner_id uuid := auth.uid();
  v_receipt public.compound_sync_operations%rowtype;
  v_current public.compound_records%rowtype;
  v_payload jsonb;
  v_revision bigint;
  v_sequence bigint;
begin
  if v_owner_id is null then
    raise exception 'Authentication is required.' using errcode = '28000';
  end if;

  if p_record_type is null or p_record_type not in (
    'accounts', 'transactions', 'budgets', 'categories', 'obligations',
    'allocationRules', 'capitalGoals', 'recurringTransactions', 'exchangeRates', 'cardStatements'
  ) then
    raise exception 'Unsupported record type.' using errcode = '22023';
  end if;

  if p_operation_id is null or p_record_id is null or p_updated_at is null or p_payload is null
     or jsonb_typeof(p_payload) <> 'object'
     or p_payload ->> 'id' is distinct from p_record_id::text
     or nullif(p_payload ->> 'updated_at', '')::timestamptz is distinct from p_updated_at
     or nullif(p_payload ->> 'deleted_at', '')::timestamptz is distinct from p_deleted_at then
    raise exception 'Mutation envelope and payload do not match.' using errcode = '22023';
  end if;

  v_payload := jsonb_set(p_payload, '{owner_id}', to_jsonb(v_owner_id::text), true);

  -- Serialize all writes for one owner so change_sequence is also a safe
  -- commit-ordered pull cursor for that owner. A per-record lock alone is not
  -- sufficient: a lower sequence could otherwise commit after a higher one.
  perform pg_advisory_xact_lock(hashtextextended(v_owner_id::text, 1));

  -- Keep the record lock explicit as a second line of defense and to document
  -- the record-level concurrency boundary.
  perform pg_advisory_xact_lock(
    hashtextextended(v_owner_id::text || ':' || p_record_type || ':' || p_record_id::text, 0)
  );

  select * into v_receipt
  from public.compound_sync_operations
  where owner_id = v_owner_id and operation_id = p_operation_id;

  if found then
    if v_receipt.record_type is distinct from p_record_type
       or v_receipt.record_id is distinct from p_record_id
       or v_receipt.base_updated_at is distinct from p_base_updated_at
       or v_receipt.payload is distinct from v_payload
       or v_receipt.updated_at is distinct from p_updated_at
       or v_receipt.deleted_at is distinct from p_deleted_at then
      raise exception 'Idempotency key was reused for a different mutation.' using errcode = '22023';
    end if;

    return jsonb_build_object(
      'status', 'already_applied',
      'revision', v_receipt.applied_revision,
      'changeSequence', v_receipt.applied_change_sequence,
      'lastOperationId', p_operation_id
    );
  end if;

  select * into v_current
  from public.compound_records
  where owner_id = v_owner_id and record_type = p_record_type and record_id = p_record_id
  for update;

  if not found then
    if p_base_updated_at is not null then
      return jsonb_build_object('status', 'conflict', 'remote', null);
    end if;
    v_revision := 1;
    v_sequence := nextval('public.compound_records_change_sequence');
    insert into public.compound_records (
      owner_id, record_type, record_id, payload, updated_at, deleted_at,
      revision, last_operation_id, change_sequence
    ) values (
      v_owner_id, p_record_type, p_record_id, v_payload, p_updated_at, p_deleted_at,
      v_revision, p_operation_id, v_sequence
    );
  else
    if v_current.updated_at is distinct from p_base_updated_at then
      return jsonb_build_object(
        'status', 'conflict',
        'remote', jsonb_build_object(
          'revision', v_current.revision,
          'changeSequence', v_current.change_sequence,
          'lastOperationId', v_current.last_operation_id,
          'record', v_current.payload
        )
      );
    end if;

    v_revision := v_current.revision + 1;
    v_sequence := nextval('public.compound_records_change_sequence');
    update public.compound_records
    set payload = v_payload,
        updated_at = p_updated_at,
        deleted_at = p_deleted_at,
        revision = v_revision,
        last_operation_id = p_operation_id,
        change_sequence = v_sequence
    where owner_id = v_owner_id and record_type = p_record_type and record_id = p_record_id;
  end if;

  insert into public.compound_sync_operations (
    owner_id, operation_id, record_type, record_id, base_updated_at,
    payload, updated_at, deleted_at, applied_revision, applied_change_sequence
  ) values (
    v_owner_id, p_operation_id, p_record_type, p_record_id, p_base_updated_at,
    v_payload, p_updated_at, p_deleted_at, v_revision, v_sequence
  );

  return jsonb_build_object(
    'status', 'accepted',
    'revision', v_revision,
    'changeSequence', v_sequence,
    'lastOperationId', p_operation_id
  );
end;
$$;

revoke all on function public.apply_compound_mutation(uuid, text, uuid, timestamptz, jsonb, timestamptz, timestamptz) from public, anon;
grant execute on function public.apply_compound_mutation(uuid, text, uuid, timestamptz, jsonb, timestamptz, timestamptz) to authenticated;

