// @vitest-environment node
// sanitizeForEmail is server-only code. Under a browser-like test env
// (happy-dom) isomorphic-dompurify grabs the ambient window, and DOMPurify
// 3.4.11's hardened parsing mangles output there (allowed tags dropped,
// forbidden ones kept). In node it builds its own jsdom window — the same
// thing the newsletter build does in production.
import { describe, it, expect } from 'vitest'
import { JSDOM } from 'jsdom'
import { sanitizeForEmail } from '@/lib/newsletter/email-sanitizer'

describe('sanitizeForEmail', () => {
  describe('XSS prevention', () => {
    it('strips script tags and their content', () => {
      const html = '<p>Hello</p><script>alert("xss")</script><p>World</p>'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).not.toContain('<script')
      expect(result).not.toContain('alert')
      expect(result).toContain('Hello')
      expect(result).toContain('World')
    })

    it('strips style tags', () => {
      const html = '<style>body{display:none}</style><p>OK</p>'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).not.toContain('<style')
      expect(result).toContain('OK')
    })

    it('strips all on* event handler attributes', () => {
      const html = '<img src="x.jpg" onerror="alert(1)" onload="track()">'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).not.toContain('onerror')
      expect(result).not.toContain('onload')
      expect(result).toContain('src="x.jpg"')
    })

    it('strips javascript: protocol in href', () => {
      const html = '<a href="javascript:alert(1)">Click</a>'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).not.toContain('javascript:')
    })

    it('strips unquoted on* event handlers', () => {
      const html = '<img src="x.jpg" onerror=alert(1)>'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).not.toContain('onerror')
      expect(result).not.toContain('alert')
    })

    it('strips javascript: protocol in unquoted href', () => {
      const html = '<a href=javascript:alert(1)>Click</a>'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).not.toContain('javascript:')
    })
  })

  describe('output parsed again has nothing executable', () => {
    const HOSTILE: Array<[string, string]> = [
      ['img alt injected into style', '<img src="https://bad.invalid/x" alt="a" style="x:<img onerror=alert(1) >">'],
      ['img tag text inside a style', '<p style="x:<img onmouseover=alert(1) >">t</p>'],
      ['bare alt inside a style', '<img src="https://bad.invalid/x" alt="a" style="x:<img alt onerror=alert(1) >">'],
      ['missing alt', '<img src="https://bad.invalid/x" title="<img " style="x:<img onerror=alert(1) //">'],
      ['single-quoted style with quotes', `<p style='font-family:"<img onerror=alert(1) >"'>t</p>`],
      ['entities in style', '<p style="x:&lt;img alt onerror=alert(1) &gt;">t</p>'],
      ['unquoted attributes', '<img src=x alt=<img onerror=alert(1)>'],
      ['entity javascript URI', '<a class="cta-button" href="&#106;avascript&colon;alert(1)">x</a>'],
      ['svg and math', '<svg><a href="javascript:alert(1)"><img src=x onerror=alert(2)></a></svg><math><mtext><img src=x onerror=alert(3)></mtext></math>'],
      ['cta with anchor text in style', '<a class="cta-button" href="#" style="x:</a><img src=x onerror=alert(1)>">go</a>'],
      ['cta closing the mso comment', '<a class="cta-button" href="#"><span title="--><img src=x onerror=alert(1)>">go</span></a>'],
      ['cta attribute holding another anchor', '<p title="<a class=&quot;cta-button&quot;>">a<a class="cta-button" href="https://x.com/--><script>alert(1)</script>">go</a></p>'],
    ]

    // Walks comments too: Outlook renders the markup inside `<!--[if mso]>`.
    function executable(html: string): string[] {
      const { window } = new JSDOM(html)
      const found: string[] = []
      const walker = window.document.createTreeWalker(window.document, 0x1 | 0x80)
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeType === 8) {
          const data = (node as Comment).data
          const inner = /^\[if mso\]>([\s\S]*)<!\[endif\]$/.exec(data)?.[1]
          if (inner) found.push(...executable(inner))
          continue
        }
        const el = node as Element
        if (el.localName === 'script') found.push('script')
        for (const { name, value } of Array.from(el.attributes)) {
          if (name.startsWith('on')) found.push(`${el.localName}[${name}]`)
          if (/^(href|src|background)$/.test(name) && /^\s*javascript:/i.test(value)) found.push(`${el.localName}[${name}=js]`)
        }
      }
      return found
    }

    it.each(HOSTILE)('%s', (_name, html) => {
      expect(executable(sanitizeForEmail(html, '#7c3aed'))).toEqual([])
    })
  })

  describe('CSS inlining via juice', () => {
    it('inlines link color from stylesheet', () => {
      const html = '<a href="https://example.com">Link</a>'
      const result = sanitizeForEmail(html, '#ff0000')
      expect(result).toContain('color:#ff0000')
      expect(result).toContain('style="')
    })

    it('inlines paragraph font-family and size', () => {
      const html = '<p>Test paragraph</p>'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).toContain('font-size:16px')
      expect(result).toContain('font-family:Georgia,')
    })

    it('inlines CTA button background color', () => {
      const html = '<a class="cta-button" href="#">Buy</a>'
      const result = sanitizeForEmail(html, '#ea580c')
      expect(result).toContain('background:#ea580c')
    })
  })

  describe('image safety', () => {
    it('ensures display:block on images (prevents Gmail gaps)', () => {
      const html = '<img src="https://img.example.com/photo.jpg">'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).toContain('display:block')
    })

    it('enforces max-width:600px on images', () => {
      const html = '<img src="https://img.example.com/photo.jpg">'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).toContain('max-width:600px')
    })

    it('adds empty alt attribute to images missing alt text', () => {
      const html = '<img src="https://img.example.com/photo.jpg">'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).toContain('alt=""')
    })

    it('preserves existing alt text', () => {
      const html = '<img src="photo.jpg" alt="My photo">'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).toContain('alt="My photo"')
    })
  })

  describe('CTA button Outlook VML', () => {
    it('wraps .cta-button in conditional VML for Outlook', () => {
      const html = '<div class="cta-wrapper"><a class="cta-button" href="https://example.com" style="background:#7c3aed">Click</a></div>'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).toContain('<!--[if mso]>')
      expect(result).toContain('v:roundrect')
      expect(result).toContain('href="https://example.com"')
      expect(result).toContain('<![endif]-->')
    })

    it('extracts background color from inline style for VML fill', () => {
      const html = '<a class="cta-button" href="#" style="background:#ea580c">Go</a>'
      const result = sanitizeForEmail(html, '#ea580c')
      expect(result).toContain('fillcolor="#ea580c"')
    })

    it('escapes the VML href exactly once', () => {
      const html = '<a class="cta-button" href="https://example.com/a?x=1&amp;y=2">Go</a>'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).toContain('href="https://example.com/a?x=1&amp;y=2" style="height:44px')
    })
  })

  describe('merge tag preservation', () => {
    it('preserves data-merge-tag spans in output HTML', () => {
      const html = '<p>Hi <span data-merge-tag="subscriber.name">{{subscriber.name}}</span></p>'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).toContain('data-merge-tag="subscriber.name"')
      expect(result).toContain('{{subscriber.name}}')
    })
  })

  describe('edge cases', () => {
    it('returns empty string for empty input', () => {
      expect(sanitizeForEmail('', '#7c3aed')).toBe('')
    })

    it('handles nested HTML without crashing', () => {
      const html = '<div><table><tr><td><p>Nested</p></td></tr></table></div>'
      const result = sanitizeForEmail(html, '#7c3aed')
      expect(result).toContain('Nested')
    })
  })
})

describe('sanitizeForEmail with invalid style', () => {
  it.each([
    '<p style="x">texto</p>',
    `<p style="a:b'">texto</p>`,
    '<p style="}">texto</p>',
    '<p style="{">texto</p>',
    '<p style="/*">texto</p>',
    '<p style="constructor:1">texto</p>',
    '<p style="__proto__:1">texto</p>',
    '<p style=";;">texto</p>',
    '<p style=":">texto</p>',
    '<p style="a:\\">texto</p>',
    '<a class="cta-button" href="#" style="x">texto</a>',
    '<h1 style="x">texto</h1><p style="color:blue">azul</p>',
  ])('does not throw and keeps the text: %s', (html) => {
    expect(sanitizeForEmail(html, '#7c3aed')).toContain('texto')
  })

  it('drops only the invalid style', () => {
    const result = sanitizeForEmail('<p style="x">a</p><p style="color:blue">b</p>', '#7c3aed')
    expect(result).not.toContain('style="x')
    expect(result).toContain('color:blue')
  })
})
