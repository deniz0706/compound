import 'fake-indexeddb/auto'
import { afterAll, describe, expect, it } from 'vitest'
import { newRecordMetadata } from '../../domain/record'
import { closeDatabaseForTests } from './db'
import { IndexedDbAllocationRepository } from './allocation-repository'

const rule = { ...newRecordMetadata(), currency: 'TRY', spendingBasisPoints: 5000, emergencyBasisPoints: 2000, investmentBasisPoints: 3000 }
afterAll(async () => closeDatabaseForTests())

describe('IndexedDbAllocationRepository', () => {
  it('persists allocation rules', async () => {
    const repository = new IndexedDbAllocationRepository()
    await repository.save(rule)
    expect(await repository.findActive()).toContainEqual(rule)
  })
  it('rejects rules that do not total 100 percent', async () => {
    const repository = new IndexedDbAllocationRepository()
    await expect(repository.save({ ...rule, investmentBasisPoints: 2500 })).rejects.toThrow()
  })
})
