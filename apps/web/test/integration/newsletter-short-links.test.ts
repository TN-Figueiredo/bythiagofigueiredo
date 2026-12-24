// @vitest-environment node
//
// The short links of a newsletter against the real `tracked_links` table, resolved
// by the real /go route. Creates its own site and removes what it created.
import { describe, it, expect, beforeAll, afterAll, vi } from 'vitest'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { skipIfNoLocalDb } from '../helpers/db-skip'
import { seedSite, SUPABASE_URL, SERVICE_KEY } from '../helpers/db-seed'
import { apagarSitesDeTeste } from '../helpers/limpa-cena'
import { rewriteLinksUnified } from '../../lib/newsletter/link-tracking'
import { _clearLinkCacheForTesting } from '../../src/lib/links/resolver'

// `after` needs a request scope: keep the click writes to run them on demand.
const pending = vi.hoisted(() => [] as Array<() => Promise<unknown>>)
vi.mock('next/server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('next/server')>()),
  after: (task: () => Promise<unknown>) => pending.push(task),
}))

import { GET } from '../../src/app/go/[code]/route'

const DOMAIN = `short-links-${Date.now()}.test`
const EDITION = '00000000-0000-4000-8000-0000000000aa'
const HTML = '<a href="https://a.test/post?a=1&amp;b=2">A</a> <a href="https://b.test/">B</a>'

describe.skipIf(skipIfNoLocalDb())('newsletter short links (local database)', () => {
  let db: SupabaseClient
  let siteId = ''
  let createdOrgId: string | null = null

  const rewrite = (editionId = EDITION) =>
    rewriteLinksUnified({
      html: HTML, supabase: db, siteId, editionId,
      shortDomain: `go.${DOMAIN}`, campaignSlug: 'my-edition-',
    })
  const rows = async () => {
    const { data, error } = await db
      .from('tracked_links')
      .select('code, tags, destination_url, source_type, source_id, utm_source, utm_medium, utm_campaign')
      .eq('site_id', siteId)
      .order('destination_url')
    if (error) throw error
    return data
  }
  const shortLinks = (html: string) =>
    [...html.matchAll(/href="([^"]*)"/g)].map((m) => m[1]!.replace(/&amp;/g, '&'))
  const follow = async (shortUrl: string) => {
    _clearLinkCacheForTesting()
    const code = new URL(shortUrl).pathname.slice(1)
    const res = await GET(new Request(shortUrl, { headers: { host: `go.${DOMAIN}` } }), {
      params: Promise.resolve({ code }),
    })
    return { status: res.status, location: res.headers.get('location') }
  }

  beforeAll(async () => {
    db = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } })
    const { data: master } = await db.from('organizations').select('id').is('parent_org_id', null).maybeSingle()
    const seeded = await seedSite(db, { domains: [DOMAIN] })
    siteId = seeded.siteId
    if (!master) createdOrgId = seeded.orgId
  })

  afterAll(async () => {
    if (!siteId) return
    await db.from('link_clicks').delete().eq('site_id', siteId)
    await db.from('tracked_links').delete().eq('site_id', siteId)
    await apagarSitesDeTeste('id = $1', [siteId])
    if (createdOrgId) await db.from('organizations').delete().eq('id', createdOrgId)
  })

  it('creates one link per destination, and /go redirects with the utm values', async () => {
    const result = await rewrite()
    expect(result.linkCount).toBe(2)
    const created = await rows()
    expect(created).toHaveLength(2)
    expect(created[0]).toMatchObject({
      destination_url: 'https://a.test/post?a=1&b=2', source_type: 'newsletter', source_id: null,
      utm_source: 'newsletter', utm_medium: 'email', utm_campaign: 'my-edition',
    })

    const first = await follow(shortLinks(result.html)[0]!)
    expect(first.status).toBe(307) // the column default
    expect(first.location).toBe(
      'https://a.test/post?a=1&b=2&utm_source=newsletter&utm_medium=email&utm_campaign=my-edition',
    )
  })

  it('reuses the same links on a second run', async () => {
    const before = await rows()
    const result = await rewrite()
    expect(await rows()).toEqual(before)
    expect(shortLinks(result.html).map((u) => new URL(u).pathname.slice(1))).toEqual(before.map((r) => r.code))
  })

  it('another edition with the same subject and destinations gets its own links', async () => {
    const before = await rows()
    const other = '00000000-0000-4000-8000-0000000000bb'
    const first = await rewrite(other)
    const after = await rows()
    expect(after).toHaveLength(4)
    expect(after.filter((r) => r.tags.join() === `edition:${other}`)).toHaveLength(2)
    expect(after.filter((r) => r.tags.join() === `edition:${EDITION}`)).toEqual(before)
    expect((await rewrite(other)).html).toBe(first.html)
    expect(await rows()).toEqual(after)
  })

  it('two runs at once both end with links that resolve', async () => {
    await db.from('tracked_links').delete().eq('site_id', siteId)
    const results = await Promise.all([rewrite(), rewrite()])
    for (const result of results) {
      expect(result.linkCount).toBe(2)
      for (const link of shortLinks(result.html)) expect((await follow(link)).status).toBe(307)
    }
    expect((await rows()).length).toBeGreaterThanOrEqual(2)
  })

  it('/go counts newsletter clicks without storing data about the reader', async () => {
    const link = shortLinks((await rewrite()).html)[0]!
    const code = new URL(link).pathname.slice(1)
    const click = async (userAgent: string) => {
      pending.length = 0
      _clearLinkCacheForTesting()
      const res = await GET(
        new Request(link, {
          headers: {
            host: `go.${DOMAIN}`, 'user-agent': userAgent, 'x-forwarded-for': '203.0.113.7',
            referer: 'https://mail.test/inbox?m=1', 'cf-ipcountry': 'BR', 'cf-ipcity': 'Recife', 'cf-ipregion': 'PE',
          },
        }),
        { params: Promise.resolve({ code }) },
      )
      expect(res.status).toBe(307)
      await Promise.all(pending.map((task) => task()))
    }
    const counts = async () => {
      const { data, error } = await db
        .from('tracked_links').select('id, total_clicks, unique_visitors')
        .eq('site_id', siteId).eq('code', code).single()
      if (error) throw error
      return data
    }
    const before = await counts()

    await click('Mozilla/5.0 (iPhone) Mobile')
    await click('Mozilla/5.0 (iPhone) Mobile') // same reader within 30 s
    await click('Googlebot/2.1')

    const after = await counts()
    expect(after.total_clicks - before.total_clicks).toBe(2)
    expect(after.unique_visitors - before.unique_visitors).toBe(2)
    const { data: clicks, error } = await db
      .from('link_clicks')
      .select('ip, user_agent, city, region, referrer_url, referrer_domain, country, device_type, is_bot, visitor_id')
      .eq('link_id', before.id)
      .order('is_bot')
    if (error) throw error
    expect(clicks).toHaveLength(2)
    for (const row of clicks) {
      expect(row).toMatchObject({
        ip: null, user_agent: null, city: null, region: null, referrer_url: null,
        referrer_domain: 'mail.test', country: 'BR',
      })
      expect(row.visitor_id).toMatch(/^[0-9a-f]{64}$/)
    }
    expect(clicks.map((r) => [r.is_bot, r.device_type])).toEqual([[false, 'mobile'], [true, 'desktop']])
  })

  it('the upsert used before cannot work on this table', async () => {
    const { error } = await db.from('tracked_links').upsert(
      [{ site_id: siteId, destination_url: 'https://c.test', source_type: 'newsletter' }],
      { onConflict: 'site_id,destination_url', ignoreDuplicates: true },
    )
    expect(error?.code).toBe('42P10')
  })
})
