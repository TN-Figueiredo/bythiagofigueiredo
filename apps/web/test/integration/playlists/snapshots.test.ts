import { describe, it } from 'vitest'
import { skipIfNoLocalDb } from '../../helpers/db-skip'

describe.skipIf(skipIfNoLocalDb())('playlist snapshots (integration)', () => {
  it.todo('createSnapshot inserts a row with correct graph_data')
  it.todo('createSnapshot deduplicates auto-type by content_hash')
  it.todo('withSnapshot creates snapshot before executing mutation')
  it.todo('cleanup cron deletes expired auto snapshots')
})
