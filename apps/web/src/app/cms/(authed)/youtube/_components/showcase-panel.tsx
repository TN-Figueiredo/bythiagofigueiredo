'use client'
/**
 * Bloco "Canal no site público" do CMS do YouTube: o canal que a home mostra em cada idioma. Mockup aprovado
 * (r2.1): docs/superpowers/mockups/2026-11-27-home-canal-por-idioma/01-bloco-vitrine.html. A troca é a action
 * `setYouTubeShowcase`, que chega por prop (um client component não importa server action). O servidor é a verdade:
 * a tela só esconde o controle de quem não administra o site, e a action confere de novo.
 */
import { useEffect, useId, useRef, useState } from 'react'
import { siteAdminOnlyText, useCanAdminSite } from '@/lib/cms/site-admin-context'
import { CHANNEL_LOCALES, type ChannelLocale } from '@/lib/youtube/channel-locales'
import { fmtC } from '@/lib/youtube/format'
import { SHOWCASE_TEXT, type SimpleResult } from '@/lib/youtube/channel-registry'
import './showcase-panel.css'

export interface ShowcaseChannel {
  id: string
  locale: ChannelLocale
  handle: string
  name: string
  thumbnailUrl: string | null
  subscriberCount: number
  /** vídeos com privacy_status = 'public' deste canal */
  publicVideoCount: number
  /** false = o canal nunca foi sincronizado (a contagem de vídeos ainda não é um dado) */
  synced: boolean
  syncEnabled: boolean
  oauthConnected: boolean
  showcase: boolean
}

interface Props {
  channels: ShowcaseChannel[]
  onSetShowcase: (input: { locale: ChannelLocale; channelId: string | null }) => Promise<SimpleResult>
  /** depois de uma troca confirmada: recarrega os dados do servidor */
  onChanged: () => void
  /** "Adicione um canal": abre o formulário de cadastro da própria página */
  onAddChannel: () => void
}

const TEXT = {
  title: 'Canal no site público',
  subtitle: 'O canal que a home mostra em cada idioma.',
  ...SHOWCASE_TEXT,
  loadFailed: 'Não deu para carregar os canais. Tente de novo.',
  adminAction: 'trocar o canal do site público',
} as const

/** O idioma por extenso, como a spec o escreve nas frases ("a home em português"). */
const LANG_WORD: Record<ChannelLocale, string> = { pt: 'português', en: 'inglês' }
const LANG_NAME: Record<ChannelLocale, string> = { pt: 'Português', en: 'English' }
const atHandle = (h: string) => (h.startsWith('@') ? h : `@${h}`)
const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?'

function Icon({ kind }: { kind: 'warn' | 'err' | 'ok' | 'dash' | 'on' | 'off' }) {
  const p = { viewBox: kind === 'on' || kind === 'off' ? '0 0 10 10' : kind === 'dash' ? '0 0 12 12' : '0 0 16 16', 'aria-hidden': true as const }
  switch (kind) {
    case 'warn': return <svg {...p}><path d="M8 1.8 15 14H1Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><path d="M8 6.2v3.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /><circle cx="8" cy="11.9" r=".9" fill="currentColor" /></svg>
    case 'err': return <svg {...p}><path d="M5 1.5h6L14.5 5v6L11 14.5H5L1.5 11V5Z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" /><path d="m5.7 5.7 4.6 4.6m0-4.6-4.6 4.6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" /></svg>
    case 'ok': return <svg {...p}><circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.5" /><path d="m5 8.2 2.2 2.2L11 6.2" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" /></svg>
    case 'dash': return <svg {...p}><circle cx="6" cy="6" r="4.8" fill="none" stroke="currentColor" strokeWidth="1.4" strokeDasharray="2.2 1.8" /></svg>
    case 'on': return <svg {...p}><circle cx="5" cy="5" r="4" fill="currentColor" /></svg>
    case 'off': return <svg {...p}><circle cx="5" cy="5" r="3.4" fill="none" stroke="currentColor" strokeWidth="1.4" /></svg>
  }
}

function Msg({ kind, role, children, msgRef }: { kind: 'warn' | 'err' | 'ok'; role: 'status' | 'alert'; children: React.ReactNode; msgRef?: React.Ref<HTMLDivElement> }) {
  return (
    <div className={`sc-msg ${kind}`} role={role} ref={msgRef} tabIndex={msgRef ? -1 : undefined}>
      <Icon kind={kind} />
      <div>{children}</div>
    </div>
  )
}

function Av({ ch, small }: { ch: ShowcaseChannel; small?: boolean }) {
  const cls = `sc-av${small ? ' s32' : ''}`
  return ch.thumbnailUrl
    // eslint-disable-next-line @next/next/no-img-element
    ? <img src={ch.thumbnailUrl} alt="" referrerPolicy="no-referrer" className={cls} />
    : <span aria-hidden="true" className={cls}>{initials(ch.name)}</span>
}

function Lang({ locale }: { locale: ChannelLocale }) {
  return <abbr className="sc-lang" title={LANG_NAME[locale]}>{locale.toUpperCase()}</abbr>
}

/** "87 vídeos públicos", ou "ainda não sincronizado" quando o canal nunca foi medido (nunca "0"). */
function Videos({ ch }: { ch: ShowcaseChannel }) {
  if (!ch.synced) return <span className="sc-nosync"><Icon kind="dash" />ainda não sincronizado</span>
  return <><b>{ch.publicVideoCount}</b> {ch.publicVideoCount === 1 ? 'vídeo público' : 'vídeos públicos'}</>
}

/** O canal vai ficar vazio na home: sincronizado e sem nenhum vídeo público. */
const emptyHome = (ch: ShowcaseChannel) => ch.synced && ch.publicVideoCount === 0

function EmptyWarn({ locale }: { locale: ChannelLocale }) {
  return <Msg kind="warn" role="status"><p><b>Aviso:</b> A home em {locale.toUpperCase()} vai ficar vazia até o primeiro vídeo público.</p></Msg>
}

const CHANNEL_HASH = (id: string) => `/cms/youtube#channel-${id}`

type Pending = { choice: string | 'none' | null; busy: boolean; failed: boolean }
type RowNote = { kind: 'ok'; text: string } | { kind: 'err'; text: string; channelId: string | null }

export function ShowcasePanel({ channels, onSetShowcase, onChanged, onAddChannel }: Props) {
  const canAdmin = useCanAdminSite()
  const headId = useId()
  /* troca confirmada e ainda não devolvida pelo servidor: a linha mostra o canal novo até chegarem os dados */
  const [override, setOverride] = useState<Partial<Record<ChannelLocale, string | null>>>({})
  /* o override cai quando o dado do servidor já reflete a troca (comparação por conteúdo, nunca por referência do array) */
  const serverShowcase = (locale: ChannelLocale) => channels.find(c => c.locale === locale && c.showcase)?.id ?? null
  const staleLocales = CHANNEL_LOCALES.filter(l => override[l.id] !== undefined && serverShowcase(l.id) === override[l.id])
  if (staleLocales.length > 0) {
    setOverride(o => { const n = { ...o }; for (const l of staleLocales) delete n[l.id]; return n })
  }

  const [openLocale, setOpenLocale] = useState<ChannelLocale | null>(null)
  const [pending, setPending] = useState<Pending>({ choice: null, busy: false, failed: false })
  const [notes, setNotes] = useState<Partial<Record<ChannelLocale, RowNote>>>({})
  const triggers = useRef<Partial<Record<ChannelLocale, HTMLButtonElement | null>>>({})
  const [focusBack, setFocusBack] = useState<ChannelLocale | null>(null)
  const pickRef = useRef<HTMLFieldSetElement | null>(null)

  useEffect(() => {
    if (focusBack) { triggers.current[focusBack]?.focus(); setFocusBack(null) }
  }, [focusBack])
  useEffect(() => {
    if (openLocale) pickRef.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked, input[type="radio"]')?.focus()
  }, [openLocale])

  const currentOf = (locale: ChannelLocale): ShowcaseChannel | null => {
    const ov = override[locale]
    const inLocale = channels.filter(c => c.locale === locale)
    if (ov !== undefined) return ov === null ? null : inLocale.find(c => c.id === ov) ?? null
    return inLocale.find(c => c.showcase) ?? null
  }
  const withShowcase = CHANNEL_LOCALES.filter(l => currentOf(l.id) !== null).length

  const openPicker = (locale: ChannelLocale) => {
    if (pending.busy) return
    const cur = currentOf(locale)
    setNotes(n => ({ ...n, [locale]: undefined }))
    setPending({ choice: cur?.id ?? null, busy: false, failed: false })
    setOpenLocale(locale)
  }
  const closePicker = (locale: ChannelLocale) => { setOpenLocale(null); setFocusBack(locale) }

  const confirm = async (locale: ChannelLocale) => {
    const choice = pending.choice
    if (choice === null || pending.busy) return
    const target = choice === 'none' ? null : channels.find(c => c.id === choice) ?? null
    setPending(p => ({ ...p, busy: true, failed: false }))
    let res: SimpleResult
    try { res = await onSetShowcase({ locale, channelId: target?.id ?? null }) } catch { setPending(p => ({ ...p, busy: false, failed: true })); return }
    if (!res.ok) {
      setPending(p => ({ ...p, busy: false }))
      setNotes(n => ({ ...n, [locale]: { kind: 'err', text: res.error, channelId: target?.id ?? null } }))
      setOpenLocale(null)
      return
    }
    const word = LANG_WORD[locale]
    const text = target === null
      ? `A home em ${word} fica sem vídeos.`
      : `A home em ${word} mostra ${atHandle(target.handle)}.${target.synced ? '' : ' Os vídeos dele chegam à home em até 30 minutos.'}`
    setOverride(o => ({ ...o, [locale]: target?.id ?? null }))
    setNotes(n => ({ ...n, [locale]: { kind: 'ok', text } }))
    setPending({ choice: null, busy: false, failed: false })
    setOpenLocale(null)
    setFocusBack(locale)
    onChanged()
  }

  const allHave = withShowcase === CHANNEL_LOCALES.length
  const idle = openLocale === null && Object.values(notes).every(n => !n)
  const busy = pending.busy

  return (
    <section className="sc" aria-labelledby={headId} aria-busy={busy || undefined} data-testid="showcase-panel">
      <div className="sc-head">
        <h2 id={headId}>{TEXT.title}</h2>
        <span className={`sc-sum${allHave ? '' : ' part'}`}><i aria-hidden="true" />{withShowcase} de {CHANNEL_LOCALES.length} idiomas com vitrine</span>
        {allHave && idle ? <p>{TEXT.subtitle}</p> : null}
      </div>
      {CHANNEL_LOCALES.map(({ id: locale }) => {
        const inLocale = channels.filter(c => c.locale === locale)
        const cur = currentOf(locale)
        const note = notes[locale]
        const isOpen = openLocale === locale
        const word = LANG_WORD[locale]
        const upper = locale.toUpperCase()
        const rowBusy = isOpen && busy
        return (
          <div key={locale} data-testid={`showcase-row-${locale}`}>
            <div className="sc-row" aria-busy={rowBusy || undefined}>
              {cur ? <Av ch={cur} /> : <span aria-hidden="true" className="sc-av none">?</span>}
              <div className="sc-id">
                <div className="sc-name">
                  <Lang locale={locale} />
                  {cur ? <span className="sc-handle" title={atHandle(cur.handle)}>{atHandle(cur.handle)}</span> : null}
                </div>
                <div className="sc-meta">
                  {cur
                    ? <><b>{fmtC(cur.subscriberCount)}</b> inscritos · <Videos ch={cur} /></>
                    : inLocale.length === 0
                      ? `Nenhum canal em ${upper}.`
                      : `Nenhum canal escolhido: a home em ${word} fica sem vídeos.`}
                </div>
              </div>
              {canAdmin ? (
                <div className="sc-acts">
                  {inLocale.length === 0 ? (
                    <a className="sc-link" href="#adicionar-canal" onClick={e => { e.preventDefault(); onAddChannel() }}>Adicione um canal</a>
                  ) : (
                    <button
                      type="button" ref={el => { triggers.current[locale] = el }}
                      className={`sc-btn${cur ? '' : ' primary'}`} aria-expanded={isOpen}
                      disabled={busy} onClick={() => (isOpen ? closePicker(locale) : openPicker(locale))}
                    >{cur ? 'Trocar' : 'Escolher'}</button>
                  )}
                </div>
              ) : null}
              {cur && !cur.syncEnabled ? (
                <div className="sc-msg warn" role="status">
                  <Icon kind="warn" />
                  <div>
                    <p><b>Aviso:</b> Canal vitrine com sincronização desligada: os vídeos não são atualizados.</p>
                    <a className="sc-link" href={CHANNEL_HASH(cur.id)}>Ligar a sincronização em Configurar</a>
                  </div>
                </div>
              ) : null}
              {cur && cur.syncEnabled && emptyHome(cur) && !note ? <EmptyWarn locale={locale} /> : null}
              {note?.kind === 'ok' ? <Msg kind="ok" role="status"><p><b>Pronto.</b> {note.text}</p></Msg> : null}
            </div>
            {note?.kind === 'err' ? (
              <Msg kind="err" role="alert">
                <p><b>Erro:</b> {note.text}</p>
                {note.text === TEXT.concurrent ? <button type="button" className="sc-btn" onClick={() => window.location.reload()}>Recarregar a página</button> : null}
                {note.text === TEXT.syncOffFirst ? <a className="sc-link" href={note.channelId ? CHANNEL_HASH(note.channelId) : '/cms/youtube'}>Configurar</a> : null}
              </Msg>
            ) : null}
            {isOpen ? (
              <Picker
                locale={locale} options={inLocale} current={cur} pending={pending} setChoice={choice => setPending(p => ({ ...p, choice, failed: false }))}
                onCancel={() => closePicker(locale)} onConfirm={() => void confirm(locale)}
                pickRef={pickRef}
              />
            ) : null}
          </div>
        )
      })}
      {!canAdmin ? <p className="sc-note" role="note">{siteAdminOnlyText(TEXT.adminAction)}</p> : null}
    </section>
  )
}

function Picker({ locale, options, current, pending, setChoice, onCancel, onConfirm, pickRef }: {
  locale: ChannelLocale
  options: ShowcaseChannel[]
  current: ShowcaseChannel | null
  pending: Pending
  setChoice: (c: string | 'none') => void
  onCancel: () => void
  onConfirm: () => void
  pickRef: React.RefObject<HTMLFieldSetElement | null>
}) {
  const uid = useId()
  const word = LANG_WORD[locale]
  const { choice, busy, failed } = pending
  const failRef = useRef<HTMLDivElement | null>(null)
  // depois de um erro o botão que tinha o foco ficou desabilitado: o foco vai à mensagem, não ao body
  useEffect(() => { if (failed) failRef.current?.focus() }, [failed])
  const chosen = choice && choice !== 'none' ? options.find(o => o.id === choice) ?? null : null
  const syncBlocked = chosen !== null && !chosen.syncEnabled
  const same = choice !== null && choice === (current?.id ?? '__none__')
  const hintId = `${uid}-hint`
  const confirmId = `${uid}-c`
  const canConfirm = choice !== null && !same && !syncBlocked && !busy

  let hint: string | null = null
  if (syncBlocked) hint = 'Confirmar fica disponível com a sincronização ligada.'
  else if (same) hint = 'Escolha outro canal para trocar.'
  else if (choice === null) hint = 'Escolha um canal.'

  const confirmation = (): React.ReactNode => {
    if (choice === 'none') {
      return <p><b>A home em {word} fica sem vídeos.</b>{current ? <> Os vídeos de {atHandle(current.handle)} saem do site, mas continuam no CMS.</> : null}</p>
    }
    if (!chosen || same || syncBlocked) return null
    return (
      <>
        <p>
          {current
            ? <><b>A home em {word} passa a mostrar {atHandle(chosen.handle)} no lugar de {atHandle(current.handle)}.</b> Os vídeos de {atHandle(current.handle)} saem do site, mas continuam no CMS.</>
            : <b>A home em {word} passa a mostrar {atHandle(chosen.handle)}.</b>}
        </p>
        {emptyHome(chosen) ? <EmptyWarn locale={locale} /> : null}
      </>
    )
  }

  return (
    <fieldset className="sc-pick" ref={pickRef} disabled={busy} onKeyDown={e => { if (e.key === 'Escape' && !busy) { e.stopPropagation(); onCancel() } }}>
      <legend className="sc-sr">Canais em {word}</legend>
      <h3 aria-hidden="true">Canais em {word}</h3>
      {options.map(o => {
        const sel = choice === o.id
        const isCur = current?.id === o.id
        return (
          <div key={o.id} className={`sc-opt${sel ? ' sel' : ''}`}>
            <label className="sc-optl">
              <input
                type="radio" name={`${uid}-${locale}`} checked={sel} onChange={() => setChoice(o.id)}
                aria-describedby={sel && (syncBlocked || (!same && choice !== null)) ? (syncBlocked ? `${uid}-s` : confirmId) : undefined}
              />
              <Av ch={o} small />
              <span className="sc-id">
                <span className="sc-name">
                  <span className="sc-handle" title={atHandle(o.handle)}>{atHandle(o.handle)}</span>
                  {isCur ? <span className="sc-cur">Atual</span> : null}
                </span>
                <span className="sc-meta"><Videos ch={o} /></span>
              </span>
              {o.syncEnabled
                ? <span className="sc-tag"><Icon kind={o.oauthConnected ? 'on' : 'off'} />{o.oauthConnected ? 'OAuth conectado' : 'OAuth não conectado'}</span>
                : <span className="sc-tag warnt"><Icon kind="warn" />Sincronização desligada</span>}
            </label>
            {sel && syncBlocked ? (
              <div className="sc-optmsg">
                <div className="sc-msg warn" role="status" id={`${uid}-s`}>
                  <Icon kind="warn" />
                  <div>
                    <p><b>Aviso:</b> {TEXT.syncOffFirst}</p>
                    <a className="sc-link" href={CHANNEL_HASH(o.id)}>Configurar</a>
                  </div>
                </div>
              </div>
            ) : null}
            {sel && !same && !syncBlocked ? <div className="sc-confirm" id={confirmId} role="status">{confirmation()}</div> : null}
          </div>
        )
      })}
      {current ? (
        <div className={`sc-opt${choice === 'none' ? ' sel' : ''}`}>
          <label className="sc-optl two">
            <input type="radio" name={`${uid}-${locale}`} checked={choice === 'none'} onChange={() => setChoice('none')} aria-describedby={choice === 'none' ? confirmId : undefined} />
            <span className="sc-id">
              <span className="sc-name"><span className="sc-handle" title="Nenhum">Nenhum</span></span>
              <span className="sc-meta">a home em {word} fica sem vídeos</span>
            </span>
          </label>
          {choice === 'none' ? <div className="sc-confirm" id={confirmId} role="status">{confirmation()}</div> : null}
        </div>
      ) : null}
      {failed ? <Msg kind="err" role="alert" msgRef={failRef}><p><b>Erro:</b> {TEXT.failed}</p></Msg> : null}
      <div className="sc-foot">
        {hint && !busy ? <p className="sc-hint" id={hintId}>{hint}</p> : null}
        <button type="button" className="sc-btn ghost" onClick={onCancel} disabled={busy}>Cancelar</button>
        <button type="button" className="sc-btn primary" onClick={onConfirm} disabled={!canConfirm} aria-describedby={hint && !busy ? hintId : undefined}>
          {busy
            ? <><span className="sc-spin" aria-hidden="true" />Salvando {chosen ? atHandle(chosen.handle) : 'a vitrine'}…</>
            : failed ? 'Tentar de novo' : 'Confirmar'}
        </button>
      </div>
    </fieldset>
  )
}

/** Não leu os canais: a frase do mockup e Tentar de novo. */
export function ShowcaseLoadError({ onRetry }: { onRetry: () => void }) {
  return (
    <section className="sc" aria-label={TEXT.title}>
      <div className="sc-head"><h2>{TEXT.title}</h2></div>
      <Msg kind="err" role="alert">
        <p><b>Erro:</b> {TEXT.loadFailed}</p>
        <button type="button" className="sc-btn" onClick={onRetry}>Tentar de novo</button>
      </Msg>
    </section>
  )
}
