'use client'

import { useRef, useState } from 'react'
import { Plus, X, AlertTriangle, Archive } from 'lucide-react'
import { toast } from 'sonner'
import { useEditorState, useEditorDispatch, useAutosaveState, useSaveActions } from './context'
import { isEmptyVersion } from './helpers'
import { isLivePost, LOCALE_ERROR_MESSAGES } from '@/lib/cms/blog-locale'

/* ------------------------------------------------------------------ */
/*  Constants                                                         */
/* ------------------------------------------------------------------ */

type Lang = 'pt' | 'en'

const LANG_META: Record<Lang, { flag: string; label: string }> = {
  pt: { flag: '\u{1F1E7}\u{1F1F7}', label: 'PT-BR' },
  en: { flag: '\u{1F1FA}\u{1F1F8}', label: 'EN' },
}

function otherLang(lang: Lang): Lang {
  return lang === 'pt' ? 'en' : 'pt'
}

/* ------------------------------------------------------------------ */
/*  ConfirmPopover                                                    */
/* ------------------------------------------------------------------ */

interface ConfirmPopoverProps {
  lang: Lang
  live: boolean
  onConfirm: () => void
  onCancel: () => void
}

function ConfirmPopover({ lang, live, onConfirm, onCancel }: ConfirmPopoverProps) {
  const message = `O texto dela será apagado.${live ? ' Ela sai do site.' : ''}`

  return (
    <>
      <div className="lang-confirm-scrim" onClick={onCancel} aria-hidden="true" />
      <div className="lang-confirm" role="dialog" aria-modal="true" aria-labelledby="lang-confirm-title" data-testid="lang-confirm">
        <div className="lc-title" id="lang-confirm-title">
          <AlertTriangle className="lucide" size={14} />
          Remover a versão em {lang === 'en' ? 'inglês' : 'português'}?
        </div>
        <div className="lc-tx">{message}</div>
        <div className="lc-actions">
          <button type="button" className="btn sm" onClick={onCancel}>
            Cancelar
          </button>
          <button
            type="button"
            className="btn sm danger"
            onClick={onConfirm}
          >
            <Archive className="lucide" size={13} />
            Remover
          </button>
        </div>
      </div>
    </>
  )
}

/* ------------------------------------------------------------------ */
/*  LangToggle                                                        */
/* ------------------------------------------------------------------ */

export function LangToggle() {
  const state = useEditorState()
  const dispatch = useEditorDispatch()
  const [confirmLang, setConfirmLang] = useState<Lang | null>(null)

  const { hasUnsavedChanges } = useAutosaveState()
  const { flush, dropRefused, removeLocale } = useSaveActions()
  const switchingRef = useRef(false)

  // Trocar de idioma descarta o que não foi gravado do atual: grava antes.
  async function leaveLang(change: () => void) {
    // Durante uma troca ou remoção em andamento, a tela fica como está.
    if (switchingRef.current) return
    if (!hasUnsavedChanges) return change()
    // Sem isto a troca ficaria barrada; o texto segue na tela e em cópia local.
    if (dropRefused()) return change()
    // Sem título o servidor recusa: dizer o que falta.
    if (!state.content[state.activeLang]?.title.trim()) {
      toast.error('Dê um título a este idioma antes de trocar.')
      return
    }
    // Publicado: gravar aqui poria no ar um texto sem a confirmação.
    if (state.shared.status === 'published') {
      toast.error('Salve antes de trocar de idioma.')
      return
    }
    switchingRef.current = true
    try {
      if (await flush()) change()
      else toast.error('Não foi possível salvar este idioma. Tente de novo antes de trocar.')
    } finally {
      switchingRef.current = false
    }
  }

  // Apaga no servidor antes de tirar da tela; idioma nunca salvo só sai da tela.
  async function removeLang(lang: Lang) {
    if (switchingRef.current) return
    switchingRef.current = true
    try {
      const result = state.postId ? await removeLocale(lang) : { ok: true as const }
      if (!result.ok && result.error !== 'locale_not_found') throw new Error(result.error)
      dispatch({ type: 'REMOVE_VERSION', lang })
      toast.info('Versão removida')
    } catch {
      toast.error('Não foi possível remover o idioma. Nada mudou.')
    } finally {
      switchingRef.current = false
    }
  }

  const langs = Object.keys(state.content) as Lang[]
  const activeLang = state.activeLang
  const isSingle = langs.length === 1

  /* ---- Single version ---- */
  if (isSingle) {
    const currentLang = langs[0]!
    const addLang = otherLang(currentLang)
    const meta = LANG_META[currentLang]

    return (
      <div className="lang-toggle single" role="group" aria-label="Versão de idioma">
        <span className="lang-current">
          {meta.flag} {meta.label}
        </span>
        <button
          type="button"
          className="ver-add"
          data-testid="lang-add"
          title={`Adicionar versão ${LANG_META[addLang].label}`}
          onClick={() => {
            if (isLivePost(state.shared.status)) {
              toast.error(LOCALE_ERROR_MESSAGES.post_live, { id: 'post_live' })
              return
            }
            void leaveLang(() => {
              dispatch({ type: 'ADD_VERSION', lang: addLang })
              toast.info(`Versão ${LANG_META[addLang].label} criada`)
            })
          }}
        >
          <Plus className="lucide" size={12} />
          {addLang === 'en' ? 'EN' : 'PT-BR'}
        </button>
      </div>
    )
  }

  /* ---- Two versions — segmented toggle ---- */

  function tryRemove(lang: Lang) {
    const version = state.content[lang]
    // Com post no servidor a tela vazia não garante que não há texto gravado: confirma sempre.
    if (!state.postId && (!version || isEmptyVersion(version))) {
      void removeLang(lang)
    } else {
      setConfirmLang(lang)
    }
  }

  return (
    <div className="lang-wrap">
      <div className="lang-toggle" role="group" aria-label="Versão de idioma">
        {(['pt', 'en'] as const).map((lang) => {
          if (!state.content[lang]) return null
          const isActive = lang === activeLang
          const meta = LANG_META[lang]

          return (
            <span key={lang} className={`lang-seg${isActive ? ' on' : ''}`}>
              <button
                type="button"
                className={`lang-opt${isActive ? ' on' : ''}`}
                aria-pressed={isActive}
                onClick={() => {
                  if (!isActive) {
                    void leaveLang(() => dispatch({ type: 'SET_LANG', lang }))
                  }
                }}
              >
                {meta.flag} {meta.label}
              </button>
              {!isActive && (
                <button
                  type="button"
                  className="lang-x"
                  data-testid={`lang-remove-${lang}`}
                  title={`Remover versão ${meta.label}`}
                  aria-label={`Remover versão ${meta.label}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    tryRemove(lang)
                  }}
                >
                  <X className="lucide" size={12} />
                </button>
              )}
            </span>
          )
        })}
      </div>
      {confirmLang && state.content[confirmLang] && (
        <ConfirmPopover
          lang={confirmLang}
          live={state.shared.status === 'published'}
          onConfirm={() => {
            void removeLang(confirmLang)
            setConfirmLang(null)
          }}
          onCancel={() => setConfirmLang(null)}
        />
      )}
    </div>
  )
}
