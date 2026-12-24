'use client'

import { useState, useRef, useEffect } from 'react'
import Link from 'next/link'
import { NavigationGuard } from '../../_shared/editor/navigation-guard'
import { useItemWriter } from './use-item-writer'

interface Props {
  itemId: string
  version: number
  initialContent: string
  format: string
  code: string
}

// Outro item é outro editor: a versão e o texto de um não passam para o outro.
export function PipelineBodyEditor(props: Props) {
  return <BodyEditor key={props.itemId} {...props} />
}

function BodyEditor({ itemId, version: initialVersion, initialContent, format, code }: Props) {
  const [content, setContent] = useState(initialContent)
  const [saveState, setSaveState] = useState<'saved' | 'saving' | 'error'>('saved')
  const contentRef = useRef(content)

  const { edit, writeNow, hasUnsaved, saveBeforeLeaving, discard } = useItemWriter(
    { id: itemId, version: initialVersion, body_content: initialContent },
    {
      toastId: () => `save-failed:body:${itemId}`,
      failedMessage: () => 'Não salvou. O texto continua na tela: toque em Salvar antes de sair.',
      changedMessage: 'Não salvou: este item mudou em outro lugar. Copie seu texto e recarregue a página.',
      drafted: ['body_content'],
      sync: (_field, value) => {
        contentRef.current = (value as string | null) ?? ''
        setContent(contentRef.current)
      },
      onState: (state) => setSaveState(state === 'ok' ? 'saved' : state === 'saving' ? 'saving' : 'error'),
    },
  )

  function handleChange(value: string) {
    setContent(value)
    contentRef.current = value
    edit('body_content', value, 2000)
  }

  function handleManualSave() {
    void writeNow('body_content', contentRef.current)
  }

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault()
        handleManualSave()
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  })

  const stateLabel = saveState === 'saved' ? 'Salvo' : saveState === 'saving' ? 'Salvando...' : 'Erro ao salvar'
  const stateColor = saveState === 'saved' ? 'var(--gem-done)' : saveState === 'saving' ? 'var(--gem-warn)' : 'var(--gem-danger)'

  return (
    <div className="flex flex-col h-full">
      <NavigationGuard hasUnsavedChanges={false} holdLinksWhen={hasUnsaved} onSave={saveBeforeLeaving} onDiscard={discard} />
      <div className="flex items-center justify-between px-6 py-3 border-b" style={{ borderColor: 'var(--gem-border)' }}>
        <div className="flex items-center gap-2 text-xs" style={{ color: 'var(--gem-dim)' }}>
          <Link href="/cms/up-next" className="hover:underline">Up Next</Link>
          <span>/</span>
          <Link href={`/cms/pipeline/${format}`} className="hover:underline">{format}</Link>
          <span>/</span>
          <span>{code}</span>
          <span>/</span>
          <span style={{ color: 'var(--gem-muted)' }}>Edit</span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-[10px]" style={{ color: stateColor }}>{stateLabel}</span>
          <button onClick={handleManualSave} className="text-xs px-3 py-1 rounded" style={{ backgroundColor: 'var(--gem-accent)', color: 'white' }}>Salvar</button>
          <Link href={`/cms/pipeline/items/${itemId}`} className="text-xs px-3 py-1 rounded border" style={{ borderColor: 'var(--gem-border)', color: 'var(--gem-muted)' }}>Cancelar</Link>
        </div>
      </div>
      <textarea
        value={content}
        onChange={(e) => handleChange(e.target.value)}
        aria-label="Body content editor"
        className="flex-1 w-full p-6 resize-none font-mono text-sm focus:outline-none"
        style={{ backgroundColor: 'var(--gem-well)', color: 'var(--gem-text)', minHeight: '60vh' }}
        placeholder="Escreva o roteiro / body content aqui..."
      />
      <div className="px-6 py-1.5 flex items-center justify-between text-[10px]" style={{ color: 'var(--gem-dim)', borderTop: '1px solid var(--gem-border)' }}>
        <span>{content.length} chars</span>
        <span aria-live="polite" aria-atomic="true" className="sr-only">{stateLabel}</span>
        <span>⌘S to save</span>
      </div>
    </div>
  )
}
