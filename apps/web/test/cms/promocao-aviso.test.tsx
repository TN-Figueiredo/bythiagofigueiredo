import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))

import { toast } from 'sonner'
import { UnifiedBoard } from '../../src/app/cms/(authed)/blog/_tabs/editorial/unified-board'
import type { PipelineCardItem } from '../../src/app/cms/(authed)/blog/_hub/hub-types'

const item: PipelineCardItem = {
  id: 'i1', code: 'c-1', title_pt: 'Item pronto', title_en: null, format: 'blog_post', stage: 'ready',
  language: 'pt-br', priority: 0, hook: null, body_content: null, tags: [], production_checklist: [],
  updated_at: new Date().toISOString(), created_at: new Date().toISOString(), blog_post_id: null,
  cover_image_url: null, validation_score: 0, dependencies: [], sort_order: 0, version: 1, playlists: [],
}

async function promover(resultado: { ok: boolean; postId?: string; notScheduled?: true }) {
  const onPromote = vi.fn().mockResolvedValue(resultado)
  render(
    <UnifiedBoard
      pipelineItems={[item]} supportedLocales={['pt-BR']} defaultLocale="pt-BR" siteTimezone="America/Sao_Paulo"
      siteId="site-1" onReorderPipelineItem={vi.fn()} onPromote={onPromote}
      onBulkPublish={vi.fn()} onBulkArchive={vi.fn()} onBulkDelete={vi.fn()}
    />,
  )
  fireEvent.click(screen.getByRole('button', { name: 'Promote — Item pronto' }))
  fireEvent.click(screen.getByRole('button', { name: 'Promote' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
}

beforeEach(() => vi.clearAllMocks())
afterEach(cleanup)

describe('aviso da promoção', () => {
  it('post criado sem agendar avisa no lugar do sucesso', async () => {
    await promover({ ok: true, postId: 'p1', notScheduled: true })
    expect(toast.error).toHaveBeenCalledWith('Post created, but not scheduled. Open it to set the date.')
    expect(toast.success).not.toHaveBeenCalled()
  })

  it('sem pedido de data segue como sucesso', async () => {
    await promover({ ok: true, postId: 'p1' })
    expect(toast.success).toHaveBeenCalledWith('Promoted')
    expect(toast.error).not.toHaveBeenCalled()
  })
})
