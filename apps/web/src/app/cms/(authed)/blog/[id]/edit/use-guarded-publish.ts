'use client'

import { toast } from 'sonner'
import { useEditorState, useEditorDispatch, useSaveActions } from './context'

/**
 * Publicar, atualizar, agendar e arquivar passam por aqui: o editor fica só de
 * leitura antes do flush (o digitado no meio entraria no autosave e iria ao ar)
 * e o modo anterior volta no fim, também em erro.
 */
export function useGuardedPublish() {
  const state = useEditorState()
  const dispatch = useEditorDispatch()
  const { flush } = useSaveActions()

  async function run(
    work: () => Promise<void>,
    /** `unsaved`: grava o texto antes e desiste com esse aviso se falhar. */
    { unsaved, failed }: { unsaved?: string; failed: string },
  ) {
    const mode = state.editMode
    // No estado do editor, não no componente: trocar de etapa remonta a tela.
    dispatch({ type: 'SET_PUBLISHING', publishing: true })
    dispatch({ type: 'SET_EDIT_MODE', mode: 'view' })
    try {
      if (unsaved && !(await flush())) {
        toast.error(unsaved)
        return
      }
      await work()
    } catch {
      toast.error(failed)
    } finally {
      dispatch({ type: 'SET_PUBLISHING', publishing: false })
      dispatch({ type: 'SET_EDIT_MODE', mode })
    }
  }

  return { pending: !!state.publishing, run }
}
