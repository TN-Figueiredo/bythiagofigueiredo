'use client'

import { useCallback, useRef, useEffect, useMemo, useState, type ChangeEvent } from 'react'
import dynamic from 'next/dynamic'
import { ImageIcon, Plus, RefreshCw } from 'lucide-react'
import { toast } from 'sonner'
import type { Editor } from '@tiptap/react'
import type { JSONContent } from '@tiptap/core'
import { useEditorState, useEditorDispatch, useEditorVersion } from '../context'
import { resolveCategory, bodyHasContent } from '../helpers'
import { BlogImageExtension } from '../image-block/blog-image-extension'
import { BlogCoworkButton } from '../blog-cowork-button'
import { usePipelineDraftPoll } from '../use-pipeline-draft-poll'

const TipTapEditor = dynamic(
  () =>
    import('@/app/cms/(authed)/_shared/editor/tiptap-editor').then((m) => ({
      default: m.TipTapEditor,
    })),
  {
    ssr: false,
    loading: () => (
      <div data-testid="tiptap-slot" className="stage-skel" style={{ minHeight: 200 }} aria-hidden="true">
        <div className="skel-line" />
        <div className="skel-line" />
        <div className="skel-line short" />
      </div>
    ),
  },
)

export function StageRascunho() {
  const state = useEditorState()
  const dispatch = useEditorDispatch()
  const version = useEditorVersion()

  const { shared, activeLang } = state
  const titleRef = useRef<HTMLTextAreaElement>(null)
  const editorRef = useRef<Editor | null>(null)

  const blogExtensions = useMemo(() => [BlogImageExtension], [])

  const handleEditorChange = useCallback(
    (json: JSONContent, html: string) => {
      const wordCount =
        editorRef.current?.storage?.characterCount?.words?.() ?? 0
      const readTime = wordCount > 0 ? Math.ceil(wordCount / 200) : 0
      // lang fixo por montagem: emissão atrasada do editor velho fica no idioma dele.
      dispatch({ type: 'SET_BODY', lang: activeLang, body: json, html, words: wordCount, readTime })
    },
    [dispatch, activeLang],
  )

  const handleImageUpload = useCallback(
    async (_file: File): Promise<string | null> => {
      toast.info('Upload de imagem em breve — use a aba Imagens')
      return null
    },
    [],
  )

  /* ---- Cross-stage scroll: Imagens -> Rascunho ---- */

  useEffect(() => {
    if (!state.scrollToImageId) return

    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-image-id="${state.scrollToImageId}"]`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.classList.add('scroll-highlight')
        setTimeout(() => el.classList.remove('scroll-highlight'), 600)
      }
      dispatch({ type: 'CLEAR_SCROLL_TARGET' })
    })
  }, [state.scrollToImageId, dispatch])

  /* ---- Initial word count from pre-loaded content ---- */

  useEffect(() => {
    const timer = setTimeout(() => {
      const ed = editorRef.current
      if (!ed || ed.isDestroyed) return
      const wc = ed.storage?.characterCount?.words?.() ?? 0
      if (wc > 0 && (version?.words ?? 0) === 0) {
        dispatch({ type: 'SET_WORDS', words: wc, readTime: Math.ceil(wc / 200) })
      }
    }, 600)
    return () => clearTimeout(timer)
  }, [dispatch, version?.words])

  /* ---- Auto-grow title textarea ---- */

  useEffect(() => {
    const el = titleRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${el.scrollHeight}px`
  }, [version?.title])

  /* ---- Title handler ---- */

  const handleTitleChange = useCallback(
    (e: ChangeEvent<HTMLTextAreaElement>) => {
      dispatch({ type: 'SET_TITLE', title: e.target.value })
    },
    [dispatch],
  )

  /* ---- Excerpt (dek) handler ---- */

  const excerptRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const el = excerptRef.current
    if (!el || document.activeElement === el) return
    const next = version?.excerpt ?? ''
    if (el.textContent !== next) {
      el.textContent = next
      el.setAttribute('data-empty', next ? 'false' : 'true')
    }
  }, [version?.excerpt])

  const handleExcerptInput = useCallback(() => {
    const el = excerptRef.current
    const text = el?.textContent ?? ''
    el?.setAttribute('data-empty', text ? 'false' : 'true')
    dispatch({ type: 'SET_EXCERPT', excerpt: text })
  }, [dispatch])

  const excerptLen = (version?.excerpt ?? '').length

  /* ---- Derived values ---- */

  const langLabel = activeLang === 'pt' ? '\u{1F1E7}\u{1F1F7} PT-BR' : '\u{1F1FA}\u{1F1F8} EN'
  const cat = resolveCategory(shared.category, activeLang, state.categories)
  const readTime = version && version.readTime > 0 ? `${version.readTime} min de leitura` : 'rascunho novo'
  const wordCount = (version?.words ?? 0).toLocaleString('pt-BR')

  /* ---- Cowork chooser + draft poll ---- */

  const [startedBlank, setStartedBlank] = useState(false)
  const canEdit = state.editMode !== 'view'
  const bodyEmpty = !bodyHasContent(version)
  const showChooser = bodyEmpty && !startedBlank && !!state.pipelineItemId && canEdit

  usePipelineDraftPoll({
    enabled: showChooser,
    postId: state.postId,
    lang: state.activeLang,
  })

  /* ---- Render ---- */

  const coverUrl = version?.coverImageUrl ?? null

  return (
    <div>
      {/* Cover image */}
      {coverUrl ? (
        <div className="doc-cover has-img">
          <img src={coverUrl} alt="Imagem de capa do post" className="dc-img" />
          <span className="dc-label">capa · 1200×675</span>
          <button
            type="button"
            className="dc-swap"
            onClick={() => dispatch({ type: 'SET_STAGE', stage: 'imagens' })}
          >
            <RefreshCw size={13} />
            Trocar capa
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="doc-cover pending"
          title="Adicionar capa em Imagens"
          onClick={() => dispatch({ type: 'SET_STAGE', stage: 'imagens' })}
        >
          <div className="di-thumb"><ImageIcon size={20} /></div>
          <div className="di-info">
            <span className="di-id">
              cover · 1200×675
              <span className="di-wait">sem capa</span>
            </span>
            {shared.coverPrompt && (
              <span className="di-alt">{shared.coverPrompt}</span>
            )}
          </div>
          <span className="dc-add">
            <Plus size={13} />
            <span> Adicionar capa</span>
          </span>
        </button>
      )}

      {/* Editable title */}
      <textarea
        data-handoff-field="title"
        ref={titleRef}
        data-testid="doc-title"
        value={version?.title ?? ''}
        onChange={handleTitleChange}
        placeholder="Sem título"
        rows={1}
        className="doc-title"
        readOnly={!canEdit}
      />

      {/* Excerpt / dek */}
      <div className="doc-dek-wrap">
        <div
          ref={excerptRef}
          className="doc-dek"
          role="textbox"
          data-handoff-field="excerpt"
            aria-label="Resumo do post"
          aria-multiline="false"
          contentEditable={canEdit}
          aria-readonly={!canEdit}
          spellCheck={false}
          data-empty={!version?.excerpt ? 'true' : 'false'}
          data-testid="doc-dek"
          onInput={handleExcerptInput}
          suppressContentEditableWarning
        >
          {version?.excerpt ?? ''}
        </div>
        <div className="doc-dek-hint">
          {excerptLen} caracteres · resumo da listagem & card social · ideal 120–160
        </div>
      </div>

      {/* Meta line */}
      <div className="doc-meta" data-testid="doc-meta">
        <span className="dm-tag">{langLabel}</span>
        {cat && (
          <>
            <span className="msep">·</span>
            <span className="dm-tag">
              <span className="cdot" style={{ background: cat.color }} />
              {cat.label}
            </span>
          </>
        )}
        <span className="msep">·</span>
        <span>{readTime}</span>
        <span className="msep">·</span>
        <span>{wordCount} palavras</span>
        {!bodyEmpty && state.pipelineItemId && canEdit && (
          <>
            <span className="msep">·</span>
            <BlogCoworkButton stage="conteudo" label="Refinar com Cowork" compact />
          </>
        )}
      </div>

      {showChooser && (
        <div className="draft-chooser" data-testid="draft-chooser">
          <BlogCoworkButton stage="conteudo" label="Gerar conteúdo com Cowork" />
          <button type="button" className="dch-blank" onClick={() => setStartedBlank(true)}>
            + Começar do zero
          </button>
          <div className="dch-sub">O Cowork rascunha a partir da direção, ou comece do zero.</div>
        </div>
      )}

      {/* TipTap editor */}
      <div className="doc-prose" data-handoff-field="body">
        <TipTapEditor
          content={version?.body ?? (version?.bodyHtml || null)}
          onChange={handleEditorChange}
          onImageUpload={handleImageUpload}
          editable={canEdit}
          placeholder="Comece a escrever..."
          editorInstanceRef={editorRef}
          extraExtensions={blogExtensions}
        />
      </div>
    </div>
  )
}
