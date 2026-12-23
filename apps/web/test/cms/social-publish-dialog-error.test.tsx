// @vitest-environment happy-dom
// A ação de publicar story lança (estouro dos 60 s): o diálogo avisa em vez de cair no error boundary.
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, fireEvent, cleanup } from '@testing-library/react'
import React from 'react'

import { PublishDialog } from '@/app/cms/(authed)/social/stories/_components/publish-dialog'

afterEach(cleanup)

const open = (onPublishNow: ReturnType<typeof vi.fn>, onClose = vi.fn()) => {
  render(
    <PublishDialog
      slides={[]}
      onClose={onClose}
      onPublishNow={onPublishNow}
      onSchedule={vi.fn()}
      onSaveDraft={vi.fn()}
    />,
  )
  fireEvent.click(screen.getByText('Publicar Agora'))
}

describe('PublishDialog — ação que lança', () => {
  it('mostra o aviso para conferir antes de publicar de novo', async () => {
    const onPublishNow = vi.fn().mockRejectedValue(new Error('unexpected response'))
    open(onPublishNow)

    expect(await screen.findByText('Não sei se saiu. Confira em Social e na rede antes de publicar de novo')).toBeTruthy()
    expect(onPublishNow).toHaveBeenCalledTimes(1)
  })

  it('resposta perdida não oferece "Tentar novamente", só "Fechar"', async () => {
    const onClose = vi.fn()
    open(vi.fn().mockRejectedValue(new Error('unexpected response')), onClose)

    fireEvent.click(await screen.findByText('Fechar'))

    expect(screen.queryByText('Tentar novamente')).toBeNull()
    expect(onClose).toHaveBeenCalledTimes(1)
  })

  it('erro devolvido pelo servidor continua oferecendo "Tentar novamente"', async () => {
    open(vi.fn().mockResolvedValue({ ok: false, error: 'Falha ao publicar' }))

    expect(await screen.findByText('Tentar novamente')).toBeTruthy()
  })
})
