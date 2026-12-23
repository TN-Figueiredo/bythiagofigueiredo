// @vitest-environment node
// The output is read back as HTML: tracking may only change the value of a
// real <a href>, never create elements or attributes.
import { describe, it, expect } from 'vitest'
import { JSDOM } from 'jsdom'
import { rewriteLinksForTracking, rewriteLinksUnified } from '@/lib/newsletter/link-tracking'
import { sanitizeForEmail } from '@/lib/newsletter/email-sanitizer'

const BASE = 'https://app.test'

const supabase = () => {
  let urls: string[] = []
  return {
    from: () => ({
      upsert: async (rows: Array<{ destination_url: string }>) => {
        urls = rows.map((r) => r.destination_url)
        return { error: null }
      },
      select: () => ({
        eq: () => ({
          in: async () => ({ data: urls.map((u, i) => ({ destination_url: u, code: `c${i}` })) }),
        }),
      }),
    }),
  } as never
}

const MODES: Array<[string, (html: string) => Promise<string>]> = [
  ['legacy', async (html) => rewriteLinksForTracking(html, 'send-1', BASE)],
  [
    'unified',
    async (html) =>
      (
        await rewriteLinksUnified({
          html,
          supabase: supabase(),
          siteId: 's',
          editionId: 'e',
          shortDomain: 'go.test',
          campaignSlug: 'c',
        })
      ).html,
  ],
]

const HOSTILE = [
  '<img src="https://bad.invalid/x" data-x="<a href=" alt="x onerror=alert(1) y">',
  '<img src="https://bad.invalid/x" alt="<a href=" title="x onerror=alert(1) y">',
  '<img alt="<a x href=" src="https://bad.invalid/x onerror=alert(1) ">',
  '<p data-x="<a href=" class=" onmouseover=alert(1) ">t</p>',
  '<a href="https://ok.invalid" data-x="<a href=" alt=" onclick=alert(1) ">t</a>',
  '<a data-x=\' href="y" \' href="https://ok.invalid">t</a>',
  '<a class="cta-button" href="https://ok.invalid"><span data-x="<a href=" alt=" onerror=alert(1) ">go</span></a>',
  '<a class="cta-button" href="https://ok.invalid/?q=%22--%3E"><img src="x" data-x="<a href=" alt=" onerror=alert(1) "></a>',
  '<p>&lt;a href="</p><p title=" onclick=alert(1) ">t</p>',
  '<p>a &lt;a href=" b</p><img src="x" alt=" onerror=alert(1) ">',
]

// Element names and attribute names/values, except the hrefs tracking rewrites.
function shape(html: string): string[] {
  const { document } = new JSDOM(html).window
  return Array.from(document.querySelectorAll('*')).map((el) =>
    [
      el.localName,
      ...Array.from(el.attributes).map((a) =>
        el.localName === 'a' && a.name === 'href' ? a.name : `${a.name}=${a.value}`,
      ),
    ].join('|'),
  )
}

describe.each(MODES)('%s link tracking against hostile input', (_mode, rewrite) => {
  it.each(HOSTILE)('%s', async (input) => {
    for (const html of [input, sanitizeForEmail(input, '#7c3aed')]) {
      const out = await rewrite(html)
      expect(shape(out)).toEqual(shape(html))
    }
  })

  it('rewrites the real link next to a decoy attribute', async () => {
    const out = await rewrite('<p data-x="<a href=" title="t">x</p><a title="a>b" href="https://ok.invalid">t</a>')
    const { document } = new JSDOM(out).window
    expect(document.querySelector('a')!.getAttribute('href')).not.toContain('ok.invalid')
    expect(document.querySelector('p')!.getAttribute('data-x')).toBe('<a href=')
  })

  it('handles a very long attribute', async () => {
    const out = await rewrite(`<img src="data:x,${'a'.repeat(2_000_000)}"><a href="https://ok.invalid">t</a>`)
    expect(out).not.toContain('href="https://ok.invalid"')
  })
})
