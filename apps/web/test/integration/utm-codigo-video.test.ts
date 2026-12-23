/**
 * DB-gated: normalize_utm_value e os gatilhos de tracked_links e link_utm_presets
 * (migration 20261225000001).
 *
 *   npm run db:start && npx supabase migration up --local && HAS_LOCAL_DB=1 npx vitest run test/integration/utm-codigo-video.test.ts
 */
import { describe, it, expect, beforeAll, afterAll } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { normalizeUtmValue, type UtmField } from '../../../../packages/links/src/core/utm-normalizer'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { apagarSitesDeTeste } from '../helpers/limpa-cena'
import { SUPABASE_URL, SERVICE_KEY, seedSite } from '../helpers/db-seed'
import { CODIGOS_PRESERVADOS, ROTULOS } from '../helpers/utm-codigo-video-casos'

describe.skipIf(skipIfNoLocalDb())('utm_content com código de vídeo no banco', () => {
  let db: SupabaseClient
  let siteId: string

  beforeAll(async () => {
    db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
    ;({ siteId } = await seedSite(db))
  })

  afterAll(async () => {
    await db.from('link_utm_presets').delete().eq('site_id', siteId)
    await db.from('tracked_links').delete().eq('site_id', siteId)
    await apagarSitesDeTeste('id = $1::uuid', [siteId])
  })

  async function noBanco(campo: UtmField, valor: string): Promise<string | null> {
    const { data, error } = await db.rpc('normalize_utm_value', { field_name: campo, raw_value: valor })
    if (error) throw new Error(error.message)
    return data as string | null
  }

  it.each(CODIGOS_PRESERVADOS)('função preserva %j', async (entrada, saida) => {
    expect(await noBanco('utm_content', entrada)).toBe(saida)
  })

  // o banco não decodifica %XX fora do código: compara só rótulos sem "%"
  it.each(ROTULOS.filter(r => !r.includes('%')))('função normaliza %j como o TypeScript', async (entrada) => {
    expect(await noBanco('utm_content', entrada)).toBe(normalizeUtmValue('utm_content', entrada))
  })

  it.each(ROTULOS.filter(r => r.includes('%')))('função não trata %j como código', async (entrada) => {
    expect(await noBanco('utm_content', entrada)).not.toMatch(/[A-Z]/)
  })

  it('nos outros campos, 11 caracteres continuam normalizados', async () => {
    expect(await noBanco('utm_campaign', 'dQw4w9WgXcQ')).toBe('dqw4w9wgxcq')
    expect(await noBanco('utm_source', '-Qw4--WgXc-')).toBe('qw4-wgxc')
  })

  it('gatilho de tracked_links preserva o código no insert e no update', async () => {
    const { data: codigo, error } = await db.rpc('generate_link_code', { p_site_id: siteId })
    if (error) throw new Error(error.message)
    const { data: criado, error: erroInsert } = await db
      .from('tracked_links')
      .insert({
        site_id: siteId,
        code: codigo as string,
        destination_url: 'https://example.com/utm',
        source_type: 'manual',
        utm_content: '-Qw4--WgXc-',
        utm_campaign: 'Campanha-AB',
      })
      .select('id, utm_content, utm_campaign')
      .single()
    if (erroInsert) throw new Error(erroInsert.message)
    expect(criado).toMatchObject({ utm_content: '-Qw4--WgXc-', utm_campaign: 'campanha-ab' })

    const { data: editado, error: erroUpdate } = await db
      .from('tracked_links')
      .update({ utm_content: 'dQw4w9WgXcQ' })
      .eq('id', criado.id)
      .select('utm_content')
      .single()
    if (erroUpdate) throw new Error(erroUpdate.message)
    expect(editado.utm_content).toBe('dQw4w9WgXcQ')
  })

  it('gatilho de link_utm_presets preserva o código', async () => {
    const { data, error } = await db
      .from('link_utm_presets')
      .insert({ site_id: siteId, name: 'codigo-video', utm_content: '_Qw4w9WgXc-' })
      .select('utm_content')
      .single()
    if (error) throw new Error(error.message)
    expect(data.utm_content).toBe('_Qw4w9WgXc-')
  })
})
