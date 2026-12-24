// @vitest-environment node
/** Actions do item do Pipeline: campo apagado vira null e a leitura traz só as colunas da tela. */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { fakeSupabase } from '../helpers/filtering-supabase'
import { getSupabaseServiceClient } from '@/lib/supabase/service'
import { getPipelineItem, updatePipelineItem } from '@/app/cms/(authed)/pipeline/actions'
import { PIPELINE_ITEM_COLUMNS } from '@/lib/pipeline/item-columns'

vi.mock('next/cache', () => ({ revalidateTag: vi.fn(), revalidatePath: vi.fn() }))
vi.mock('@sentry/nextjs', () => ({ captureException: vi.fn(), captureMessage: vi.fn() }))
vi.mock('@/lib/supabase/service', () => ({ getSupabaseServiceClient: vi.fn() }))
vi.mock('@/lib/cms/site-context', () => ({ getSiteContext: vi.fn(async () => ({ siteId: 's1', timezone: 'UTC' })) }))
vi.mock('@tn-figueiredo/auth-nextjs/server', () => ({ requireSiteScope: vi.fn(async () => ({ ok: true, user: { id: 'u1' } })) }))

let db: ReturnType<typeof fakeSupabase>
const selected: unknown[] = []

beforeEach(() => {
  db = fakeSupabase({ content_pipeline: [{ id: 'a', site_id: 's1', version: 1, title_pt: 'T', title_en: 'E', hook: 'h', synopsis: 's', category: 'c' }] })
  selected.length = 0
  const from = (table: string) => {
    const chain = db.client.from(table)
    const select = chain.select as () => unknown
    chain.select = (columns?: unknown) => { selected.push(columns); return select() }
    return chain
  }
  vi.mocked(getSupabaseServiceClient).mockReturnValue({ ...db.client, from } as never)
})

describe('updatePipelineItem', () => {
  it.each(['title_pt', 'title_en', 'hook', 'synopsis'])('%s apagado vira null', async (field) => {
    const result = await updatePipelineItem('a', 1, { [field]: '' })
    expect(result.ok).toBe(true)
    expect(db.tables.content_pipeline![0]![field]).toBeNull()
  })
})

describe('getPipelineItem', () => {
  it('não devolve a linha inteira', async () => {
    expect((await getPipelineItem('a')).ok).toBe(true)
    expect(selected).toEqual([PIPELINE_ITEM_COLUMNS])
    expect(PIPELINE_ITEM_COLUMNS).not.toMatch(/search_vector|body_compiled|created_by|\*/)
  })
})
