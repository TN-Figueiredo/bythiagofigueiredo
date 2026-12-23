// @vitest-environment happy-dom
// A ação de publicar story lança (estouro dos 60 s): o diálogo avisa em vez de cair no error boundary.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import React from 'react'

import { PublishDialog } from '@/app/cms/(authed)/social/stories/_components/publish-dialog'

afterEach(cleanup)

describe('PublishDialog — ação que lança', () => {
  it('mostra o aviso para conferir antes de publicar de novo', async () => {
    const onPublishNow = vi.fn().mockRejectedValue(new Error('unexpected response'))
    render(
      <PublishDialog
        slides={[]}
        onClose={vi.fn()}
        onPublishNow={onPublishNow}
        onSchedule={vi.fn()}
        onSaveDraft={vi.fn()}
      />,
    )

    fireEvent.click(screen.getByText('Publicar Agora'))

    expect(await screen.findByText('Não sei se saiu. Confira em Social e na rede antes de publicar de novo')).toBeTruthy()
    expect(onPublishNow).toHaveBeenCalledTimes(1)
  })
})
