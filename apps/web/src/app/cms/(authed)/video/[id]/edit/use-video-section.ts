'use client'

import { useCallback, useRef } from 'react'
import { getSectionKey } from '@/lib/pipeline/sections'
import { useSection } from '@/app/cms/(authed)/pipeline/_components/detail/use-section'
import type { SectionData } from '@/lib/pipeline/sections'
import type { Format } from '@/lib/pipeline/schemas'

interface UseVideoSectionOptions {
  itemId: string
  sectionBase: string                 // 'ideia' | 'roteiro' | 'postprod' | 'publish'
  lang: 'pt' | 'en'
  format: Format
  itemVersion: number
  initialData: SectionData | null
  onSaveSuccess?: (newRev: number, newVersion: number) => void
  /** Toast policy passthrough — `'errors'` mutes the per-save success toast (blur-save stages). */
  notify?: 'all' | 'errors'
}

export function useVideoSection({
  itemId, sectionBase, lang, format, itemVersion, initialData, onSaveSuccess, notify,
}: UseVideoSectionOptions) {
  // Format-aware key: video ideia → ideia_pt/ideia_en (never ideia_shared). The pipeline
  // useSection derives the base+lang back from this key for the PATCH URL.
  const sectionKey = getSectionKey(sectionBase, lang, format)

  // `save()` do useSection volta na hora se já há envio em voo e não diz se gravou: aqui se conta
  // o que foi editado e até onde o servidor aceitou.
  const editsRef = useRef(0)
  const sentRef = useRef(0)
  const savedRef = useRef(0)
  const runningRef = useRef<Promise<void> | null>(null)
  const saved = useCallback((rev: number, version: number) => {
    savedRef.current = sentRef.current
    // O próximo PATCH do mesmo envio, se houver, sai agora com o texto atual.
    sentRef.current = editsRef.current
    onSaveSuccess?.(rev, version)
  }, [onSaveSuccess])
  const section = useSection({ itemId, sectionKey, initialData, itemVersion, onSaveSuccess: saved, notify })

  const setContent = useCallback((content: Parameters<typeof section.setContent>[0]) => {
    editsRef.current++
    section.setContent(content)
  }, [section.setContent])
  const track = useCallback((send: () => Promise<void>) => {
    sentRef.current = editsRef.current
    const running = send().finally(() => { runningRef.current = null })
    runningRef.current = running
    return running
  }, [])
  const save = useCallback(() => runningRef.current ?? track(section.save), [track, section.save])
  const keepLocal = useCallback(() => track(section.keepLocal), [track, section.keepLocal])
  const discard = useCallback(() => {
    savedRef.current = editsRef.current
    sentRef.current = editsRef.current
    section.discard()
  }, [section.discard])
  const acceptRemote = useCallback(() => {
    savedRef.current = editsRef.current
    section.acceptRemote()
  }, [section.acceptRemote])
  const isPending = useCallback(() => savedRef.current !== editsRef.current, [])

  return { ...section, setContent, save, discard, keepLocal, acceptRemote, isPending }
}
