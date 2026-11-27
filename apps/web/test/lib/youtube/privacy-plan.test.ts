import { describe, it, expect } from 'vitest'
import { planPrivacyWrite, type KnownVideo } from '@/lib/youtube/privacy-plan'
import type { ParsedVideo } from '@/lib/youtube/api-client'

const ids = (p: string, n: number) => Array.from({ length: n }, (_, i) => `${p}${i}`)
function pv(id: string, privacy: ParsedVideo['privacyStatus'] = 'public'): ParsedVideo {
  return {
    youtubeVideoId: id, title: '', description: '', publishedAt: '', tags: [], thumbnailUrl: null, thumbnailHqUrl: null,
    duration: '0:00', durationSeconds: 0, viewCount: 0, likeCount: 0, commentCount: 0,
    privacyStatus: privacy, embeddable: true, uploadStatus: 'processed', liveBroadcastContent: 'none',
  }
}
const known = (list: string[], confirmed: string[] = []): KnownVideo[] =>
  list.map((id) => ({ youtube_video_id: id, privacy_status: confirmed.includes(id) ? null : 'public', privacy_checked_at: '2026-11-01T00:00:00Z' }))
const nulls = (rows: { youtube_video_id: string; privacy_status: unknown }[]) => rows.filter((r) => r.privacy_status === null)

describe('planPrivacyWrite', () => {
  it('lote de 10 ids com resposta vazia → nenhum null em rows e 1 anomalia', () => {
    const all = ids('v', 10)
    const p = planPrivacyWrite({ known: known(all), batches: [{ ids: all, items: [] }], anomalySince: null })
    expect(nulls(p.rows)).toHaveLength(0)
    expect(p.anomalias).toHaveLength(1)
  })

  it('1 ausente de 10 → aquele vira null', () => {
    const all = ids('v', 10)
    const p = planPrivacyWrite({ known: known(all), batches: [{ ids: all, items: all.slice(1).map((i) => pv(i)) }], anomalySince: null })
    expect(nulls(p.rows).map((r) => r.youtube_video_id)).toEqual(['v0'])
    expect(p.anomalias).toEqual([])
    expect(p.anomalySince).toBe('keep')
  })

  const twenty = ids('v', 20)
  const present8 = twenty.slice(12).map((i) => pv(i))
  it('20 ids, 12 ausentes, anomalySince null → retém os 12, anomalySince set', () => {
    const p = planPrivacyWrite({ known: known(twenty), batches: [{ ids: twenty, items: present8 }], anomalySince: null })
    expect(nulls(p.rows)).toHaveLength(0)
    expect(p.rows).toHaveLength(8)
    expect(p.anomalySince).toBe('set')
    expect(p.anomalias).toEqual(['12 de 20 vídeos sumiram da API; espero 1 rodada para confirmar'])
  })

  it('mesma entrada com anomalySince preenchido → grava os 12 null, clear, anomalia de confirmação', () => {
    const p = planPrivacyWrite({ known: known(twenty), batches: [{ ids: twenty, items: present8 }], anomalySince: '2026-11-26T00:00:00Z' })
    expect(nulls(p.rows)).toHaveLength(12)
    expect(p.anomalySince).toBe('clear')
    expect(p.anomalias).toEqual(['confirmado: 12 vídeos saíram do ar'])
  })

  it('4 ids, 3 ausentes → os 3 null, sem anomalia', () => {
    const all = ids('v', 4)
    const p = planPrivacyWrite({ known: known(all), batches: [{ ids: all, items: [pv('v0')] }], anomalySince: null })
    expect(nulls(p.rows)).toHaveLength(3)
    expect(p.anomalias).toEqual([])
  })

  it('20 ids, 12 já confirmados nulos, 0 novos ausentes → sem anomalia e os 12 reescritos (privacy_checked_at avança)', () => {
    const p = planPrivacyWrite({ known: known(twenty, twenty.slice(0, 12)), batches: [{ ids: twenty, items: present8 }], anomalySince: null })
    expect(p.anomalias).toEqual([])
    expect(nulls(p.rows)).toHaveLength(12)
  })

  it('rodada limpa com anomalySince → clear', () => {
    const all = ids('v', 3)
    const p = planPrivacyWrite({ known: known(all), batches: [{ ids: all, items: all.map((i) => pv(i)) }], anomalySince: '2026-11-26T00:00:00Z' })
    expect(p.anomalySince).toBe('clear')
    expect(p.anomalias).toEqual([])
  })

  it('id repetido na resposta → uma linha', () => {
    const p = planPrivacyWrite({ known: known(['a']), batches: [{ ids: ['a'], items: [pv('a', 'public'), pv('a', 'private')] }], anomalySince: null })
    expect(p.rows).toHaveLength(1)
    expect(p.rows[0].privacy_status).toBe('private')
  })

  it('5 ids, lote vazio, anomalySince null → retém, set', () => {
    const all = ids('v', 5)
    const p = planPrivacyWrite({ known: known(all), batches: [{ ids: all, items: [] }], anomalySince: null })
    expect(p.rows).toHaveLength(0)
    expect(p.anomalias).toEqual(['lote vazio (5 ids)'])
    expect(p.anomalySince).toBe('set')
  })

  it('mesma entrada com anomalySince preenchido → 5 null, clear, anomalia de confirmação', () => {
    const all = ids('v', 5)
    const p = planPrivacyWrite({ known: known(all), batches: [{ ids: all, items: [] }], anomalySince: '2026-11-26T00:00:00Z' })
    expect(nulls(p.rows)).toHaveLength(5)
    expect(p.anomalySince).toBe('clear')
    expect(p.anomalias).toEqual(['confirmado: 5 vídeos saíram do ar'])
  })

  it('60 ids, lote de 10 vazio + 0 ausentes nos outros → só a anomalia de lote (n exclui o lote vazio)', () => {
    const all = ids('v', 60)
    const empty = all.slice(0, 10)
    const rest = all.slice(10)
    const p = planPrivacyWrite({
      known: known(all),
      batches: [{ ids: empty, items: [] }, { ids: rest, items: rest.map((i) => pv(i)) }],
      anomalySince: null,
    })
    expect(p.anomalias).toEqual(['lote vazio (10 ids)'])
    expect(p.rows).toHaveLength(50)
    expect(nulls(p.rows)).toHaveLength(0)
  })

  it('R-2: privacyStatus desconhecido vira null antes da RPC', () => {
    const weird = { ...pv('a'), privacyStatus: 'madeForKids' } as unknown as ParsedVideo
    const p = planPrivacyWrite({ known: known(['a']), batches: [{ ids: ['a'], items: [weird] }], anomalySince: null })
    expect(p.rows[0].privacy_status).toBeNull()
    expect(p.rows[0].upload_status).toBe('processed')
  })

  describe('Lote A: Phil I-1, Yannis I-2, M-1', () => {
    const rowOf = (p: ReturnType<typeof planPrivacyWrite>, id: string) => p.rows.find((r) => r.youtube_video_id === id)

    it('7 ids todos confirmados nulos e resposta vazia → sem anomalia, 7 null reescritos, keep', () => {
      const all = ids('c', 7)
      const p = planPrivacyWrite({ known: known(all, all), batches: [{ ids: all, items: [] }], anomalySince: null })
      expect(p.anomalias).toEqual([])
      expect(p.anomalySince).toBe('keep')
      expect(nulls(p.rows)).toHaveLength(7)
    })
    it('mesma entrada em 2 rodadas seguidas → nunca set', () => {
      const all = ids('c', 7)
      let since: string | null = null
      for (let i = 0; i < 3; i++) {
        const p = planPrivacyWrite({ known: known(all, all), batches: [{ ids: all, items: [] }], anomalySince: since })
        expect(p.anomalySince).not.toBe('set')
        since = p.anomalySince === 'set' ? 'x' : null
      }
    })
    it('lote de 8 com 3 confirmados nulos e 5 pendentes, vazio → retém os 5, regrava os 3, set, "lote vazio (5 ids)"', () => {
      const conf = ids('c', 3)
      const pend = ids('p', 5)
      const all = [...conf, ...pend]
      const p = planPrivacyWrite({ known: known(all, conf), batches: [{ ids: all, items: [] }], anomalySince: null })
      expect(p.anomalySince).toBe('set')
      expect(p.anomalias).toEqual(['lote vazio (5 ids)'])
      expect(nulls(p.rows).map((r) => r.youtube_video_id).sort()).toEqual(conf)
    })
    it('14 ids, 4 confirmados nulos ausentes, 6 novos ausentes → set, rows = 4 presentes + 4 nulos confirmados', () => {
      const all = ids('v', 14)
      const conf = all.slice(0, 4)
      const presentes = all.slice(10)
      const p = planPrivacyWrite({ known: known(all, conf), batches: [{ ids: all, items: presentes.map((i) => pv(i)) }], anomalySince: null })
      expect(p.anomalySince).toBe('set')
      expect(p.rows).toHaveLength(8)
      expect(nulls(p.rows).map((r) => r.youtube_video_id).sort()).toEqual(conf)
    })
    it('10 ids, 5 novos ausentes → sem anomalia (0,5 não é > 0,5), 5 null, keep', () => {
      const all = ids('v', 10)
      const p = planPrivacyWrite({ known: known(all), batches: [{ ids: all, items: all.slice(5).map((i) => pv(i)) }], anomalySince: null })
      expect(p.anomalias).toEqual([])
      expect(p.anomalySince).toBe('keep')
      expect(nulls(p.rows)).toHaveLength(5)
    })
    it('9 ids, 6 ausentes → sem anomalia de percentual (n < 10), 6 null', () => {
      const all = ids('v', 9)
      const p = planPrivacyWrite({ known: known(all), batches: [{ ids: all, items: all.slice(6).map((i) => pv(i)) }], anomalySince: null })
      expect(p.anomalias).toEqual([])
      expect(nulls(p.rows)).toHaveLength(6)
    })
    it('id presente no lote 2 e ausente no lote 1 → linha com o valor presente', () => {
      const p = planPrivacyWrite({
        known: known(['a', 'b']),
        batches: [{ ids: ['a'], items: [] }, { ids: ['a', 'b'], items: [pv('a'), pv('b')] }],
        anomalySince: null,
      })
      expect(rowOf(p, 'a')?.privacy_status).toBe('public')
      expect(p.rows.filter((r) => r.youtube_video_id === 'a')).toHaveLength(1)
    })
  })
})
