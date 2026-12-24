import juice from 'juice'
import DOMPurify from 'isomorphic-dompurify'
import { getEmailStylesheet } from './email-styles'

// Tags/attributes the newsletter editor can produce. DOMPurify drops anything
// outside this allowlist (script/style/iframe/object/svg handlers, etc.) and
// strips on* event handlers + javascript: URIs structurally — replacing the
// fragile hand-rolled regex pass that missed HTML-entity / unquoted variants.
const EMAIL_ALLOWED_TAGS = [
  'p', 'a', 'img', 'h1', 'h2', 'h3', 'h4', 'strong', 'em', 'b', 'i', 'u',
  'br', 'hr', 'div', 'span', 'ul', 'ol', 'li', 'blockquote',
  'table', 'thead', 'tbody', 'tr', 'td', 'th', 'figure', 'figcaption',
]

const EMAIL_ALLOWED_ATTR = [
  'href', 'src', 'alt', 'style', 'class', 'width', 'height', 'align',
  'target', 'rel',
]

function escapeVmlAttr(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

/** Compress juice-expanded inline styles: `color: red; margin: 0` → `color:red;margin:0` */
function compressDeclarations(declarations: string): string {
  return declarations
    .split(';')
    .map((decl) => {
      const colonIdx = decl.indexOf(':')
      if (colonIdx === -1) return decl.trim()
      const prop = decl.slice(0, colonIdx).trim()
      const val = decl.slice(colonIdx + 1).trim()
      return prop && val ? `${prop}:${val}` : ''
    })
    .filter(Boolean)
    .join(';')
}

/**
 * Markup of a button label for the inside of an Outlook conditional comment.
 * Comment data is not escaped on serialization, so attribute values lose `<`
 * and `>` there: nothing in them can close the comment.
 */
function commentSafeMarkup(anchor: Element): string {
  const clone = anchor.cloneNode(true) as Element
  for (const el of Array.from(clone.querySelectorAll('*'))) {
    for (const attr of Array.from(el.attributes)) {
      attr.value = attr.value.replace(/[<>]/g, '')
    }
  }
  return clone.innerHTML
}

/** Wrap a CTA button with its Outlook VML twin, as comment nodes around it. */
function wrapCtaForOutlook(anchor: Element, typeColor: string): void {
  const doc = anchor.ownerDocument
  const href = escapeVmlAttr(anchor.getAttribute('href') ?? '#')
  const background = /background:([^;"]+)/.exec(anchor.getAttribute('style') ?? '')
  const bg = escapeVmlAttr((background?.[1] ?? typeColor).trim())
  const vml = [
    `[if mso]>`,
    `<v:roundrect xmlns:v="urn:schemas-microsoft-com:vml" xmlns:w="urn:schemas-microsoft-com:office:word" href="${href}" style="height:44px;v-text-anchor:middle;width:200px;" arcsize="14%" strokecolor="${bg}" fillcolor="${bg}">`,
    `<w:anchorlock/>`,
    `<center style="color:#ffffff;font-family:Arial,sans-serif;font-size:16px;font-weight:bold;">${commentSafeMarkup(anchor)}</center>`,
    `</v:roundrect>`,
    `<![endif]`,
  ].join('')
  anchor.before(doc.createComment(vml), doc.createComment('[if !mso]><!'))
  anchor.after(doc.createComment('<![endif]'))
}

const PURIFY_OPTIONS = {
  ALLOWED_TAGS: EMAIL_ALLOWED_TAGS,
  ALLOWED_ATTR: EMAIL_ALLOWED_ATTR,
  // Keeps the `data-merge-tag` spans the templating relies on.
  ALLOW_DATA_ATTR: true,
}

const JUICE_OPTIONS = {
  applyStyleTags: false,
  removeStyleTags: false,
  preserveMediaQueries: false,
  preserveFontFaces: false,
}

/**
 * juice throws on some `style` values (`x`, `}`, `constructor:1`). Only when it
 * does: drop the values it cannot inline and try again, never failing the
 * preview or the send over a style.
 */
function inlineStyles(html: string, css: string): string {
  const inline = (input: string) => juice.inlineContent(input, css, JUICE_OPTIONS)
  try {
    return inline(html)
  } catch {
    const body = DOMPurify.sanitize(html, { ...PURIFY_OPTIONS, RETURN_DOM: true }) as unknown as Element
    for (const el of Array.from(body.querySelectorAll('[style]'))) {
      const probe = el.cloneNode(false) as Element
      try {
        inline(probe.outerHTML)
      } catch {
        el.removeAttribute('style')
      }
    }
    try {
      return inline(body.innerHTML)
    } catch {
      return body.innerHTML
    }
  }
}

export function sanitizeForEmail(html: string, typeColor: string): string {
  if (!html) return ''

  // 1. CSS inlining via juice, over an already sanitized input.
  const inlined = inlineStyles(
    DOMPurify.sanitize(html, PURIFY_OPTIONS),
    getEmailStylesheet(typeColor),
  )

  // 2. Last cleaning, returning the tree. Everything below edits nodes and
  //    attributes only: never rewrite the serialized HTML as text, a match
  //    inside an attribute value turns that value into new markup.
  const body = DOMPurify.sanitize(inlined, { ...PURIFY_OPTIONS, RETURN_DOM: true }) as unknown as Element

  for (const el of Array.from(body.querySelectorAll('[style]'))) {
    el.setAttribute('style', compressDeclarations(el.getAttribute('style') ?? ''))
  }

  // 3. Image safety: alt="" on images missing it
  for (const img of Array.from(body.querySelectorAll('img:not([alt])'))) {
    img.setAttribute('alt', '')
  }

  // 4. CTA button Outlook VML wrap
  for (const anchor of Array.from(body.querySelectorAll('a[class*="cta-button"]'))) {
    wrapCtaForOutlook(anchor, typeColor)
  }

  return body.innerHTML
}
