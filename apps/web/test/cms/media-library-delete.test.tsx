// A ação de exclusão devolve ok:false (ex.: lote acima de 50): a tela mostra o erro
// no modal, não tira os itens da grade e não anuncia sucesso.
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'

const actions = vi.hoisted(() => ({
  list: vi.fn(),
  bulk: vi.fn(),
  single: vi.fn(),
}))

vi.mock('../../src/app/cms/(authed)/media/actions', () => ({
  listMediaAssetsWithUsageAction: actions.list,
  getMediaStatsAction: vi.fn().mockResolvedValue({ ok: false }),
  getAssetUsagesAction: vi.fn(),
  softDeleteMediaAssetAction: actions.single,
  bulkDeleteMediaAssetsAction: actions.bulk,
  updateMediaAssetAction: vi.fn(),
}))
vi.mock('../../src/app/cms/(authed)/media/_components/media-grid', () => ({
  MediaGrid: ({ items, onCheck }: { items: Array<{ asset: { id: string } }>; onCheck: (id: string, shift: boolean) => void }) => (
    <div>
      {items.map((i) => (
        <button key={i.asset.id} type="button" onClick={() => onCheck(i.asset.id, false)}>
          {`check ${i.asset.id}`}
        </button>
      ))}
    </div>
  ),
}))

import { MediaLibraryPage } from '../../src/app/cms/(authed)/media/media-library-page'

const asset = (id: string) => ({
  asset: {
    id, filename: `${id}.png`, createdAt: '2026-01-01T00:00:00Z', fileSize: 1,
    mimeType: 'image/png', blobUrl: `https://example.com/${id}.png`, folder: 'blog', tags: [],
  },
  type: 'image',
  usageCount: 0,
  primaryFieldName: null,
})

async function deleteSelected(ids: string[]) {
  render(<MediaLibraryPage locale="en" siteId="s" />)
  for (const id of ids) fireEvent.click(await screen.findByRole('button', { name: `check ${id}` }))
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }))
  const dialog = await screen.findByRole('dialog')
  fireEvent.click(dialog.querySelectorAll('button')[1]!)
}

const announced = () => document.getElementById('media-announcements')?.textContent ?? ''

beforeEach(() => {
  vi.clearAllMocks()
  actions.list.mockResolvedValue({ ok: true, assets: [asset('a'), asset('b')], nextCursor: null })
})
afterEach(cleanup)

describe.each([
  ['lote', ['a', 'b'], actions.bulk, '2 assets deleted successfully'],
  ['um item', ['a'], actions.single, 'Asset deleted successfully'],
])('exclusão de %s', (_name, ids, action, success) => {
  it('recusa: mostra o erro, mantém os itens e não anuncia sucesso', async () => {
    action.mockResolvedValue({ ok: false, error: 'invalid_ids' })
    await deleteSelected(ids)
    expect((await screen.findByRole('alert')).textContent).toBe('Delete failed. Please try again.')
    expect(screen.getByRole('button', { name: 'check a' })).toBeTruthy()
    expect(announced()).not.toContain('deleted successfully')
  })

  it('sucesso: fecha o modal, tira os itens e anuncia', async () => {
    action.mockResolvedValue({ ok: true })
    await deleteSelected(ids)
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
    expect(screen.queryByRole('button', { name: 'check a' })).toBeNull()
    expect(announced()).toBe(success)
  })
})
