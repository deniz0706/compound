export interface RecordMetadata {
  id: string
  created_at: string
  updated_at: string
  deleted_at: string | null
  owner_id: string | null
}

export function newRecordMetadata(now = new Date()): RecordMetadata {
  const timestamp = now.toISOString()
  return {
    id: crypto.randomUUID(),
    created_at: timestamp,
    updated_at: timestamp,
    deleted_at: null,
    owner_id: null
  }
}

export function markDeleted<T extends RecordMetadata>(record: T, now = new Date()): T {
  const timestamp = now.toISOString()
  return { ...record, updated_at: timestamp, deleted_at: timestamp }
}