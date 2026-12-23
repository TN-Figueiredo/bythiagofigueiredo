/**
 * BTF-089b — Content-Security-Policy builders.
 *
 * The global CSP used to live in `next.config.ts` (`headers()` → `/:path*`).
 * It now lives here and is emitted by `src/middleware.ts` on every response,
 * which is what makes the nonce-based policy possible: the middleware
 * generates a fresh nonce per request, injects it into the *request* headers
 * (`x-nonce` + `content-security-policy`) so Next.js tags its own inline
 * bootstrap/hydration scripts with it, and mirrors the policy on the
 * *response* header for the browser.
 *
 * Rollout is staged behind two env flags (see `getCspMode()`):
 *
 * 1. default (both unset)          → legacy policy enforced (byte-identical
 *                                    to the pre-migration `next.config.ts`
 *                                    policy). Trivial rollback target.
 * 2. `CSP_NONCE_REPORT_ONLY=true`  → legacy policy stays enforced AND the
 *                                    nonce policy is emitted as
 *                                    `Content-Security-Policy-Report-Only`.
 *                                    Browsers report (but do not block)
 *                                    violations — the observation stage.
 * 3. `CSP_NONCE_ENABLED=true`      → nonce policy enforced, report-only off.
 *
 * NEVER emit two *enforced* CSPs at once: browsers apply the intersection,
 * so a stray legacy header alongside the nonce header would re-tighten the
 * policy unpredictably. The middleware sets the enforced header exactly once.
 *
 * KNOWN LIMITATION of stage 2 (report-only), verified empirically against
 * `next start` (Next 15.5): Next does NOT nonce-tag its own inline scripts in
 * this stage when self-hosted. The local router
 * (dist/server/lib/router-utils/resolve-routes.js) copies the middleware's
 * *response* headers into `req.headers` after applying the request-header
 * overrides, so the enforced legacy header (nonce-less) overwrites the nonce
 * request CSP; the renderer (app-render `parseRequestHeaders`) reads
 * `headers['content-security-policy'] || headers['content-security-policy-report-only']`
 * and finds no nonce. Result: every inline script raises a report-only
 * violation — 100% false positives locally. On Vercel the override is applied
 * by the edge proxy and middleware response headers do NOT leak into the
 * request, so tagging is expected to work there — but VERIFY on a preview
 * deployment (curl the HTML, check `nonce="..."` attributes match the
 * Report-Only header) before trusting report-only telemetry. If tagging is
 * absent there too, skip stage 2 and canary-enforce stage 3 on a preview
 * deployment instead. Stage 3 (enforced) has no such issue in either
 * environment: the enforced response header itself carries the nonce, and it
 * was verified end-to-end on `next start` (all inline/external scripts
 * tagged, single nonce matching the header, fresh nonce per request).
 */

export type CspMode = 'legacy' | 'report-only' | 'enforced'

/** Resolve the rollout stage from env. `CSP_NONCE_ENABLED` wins. */
export function getCspMode(): CspMode {
  if (process.env.CSP_NONCE_ENABLED === 'true') return 'enforced'
  if (process.env.CSP_NONCE_REPORT_ONLY === 'true') return 'report-only'
  return 'legacy'
}

/**
 * Directives shared verbatim by the legacy and nonce policies.
 * Order matters for the legacy byte-identity guarantee — do not reorder.
 */
function sharedDirectives(frameAncestors: string): string[] {
  return [
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.supabase.co https://*.supabase.in https://i.ytimg.com https://*.ggpht.com https://*.googleusercontent.com https://*.public.blob.vercel-storage.com https://*.giphy.com",
    "font-src 'self' data:",
    "connect-src 'self' https://*.supabase.co https://*.supabase.in https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://challenges.cloudflare.com https://cloudflareinsights.com https://*.public.blob.vercel-storage.com https://*.giphy.com",
    "media-src 'self' blob: https://*.public.blob.vercel-storage.com",
    "frame-src https://challenges.cloudflare.com https://www.youtube.com",
    // object-src 'none' blocks <object>/<embed>/<applet> — a classic XSS /
    // plugin vector. Zero hydration impact: Next never emits these.
    "object-src 'none'",
    // Path-aware: everything gets 'none' except /embed/waitlists/* (Surface 2 —
    // designed to be iframed by arbitrary third-party sites, so it gets '*';
    // the embedder set is open by definition. Clickjacking accepted there: the
    // page is only the public signup form, no authenticated actions). The
    // matching X-Frame-Options omission lives in next.config.ts (negative
    // lookahead) — XFO has no allow-all value.
    `frame-ancestors ${frameAncestors}`,
    "form-action 'self'",
    "base-uri 'self'",
  ]
}

/**
 * Pre-migration policy, byte-identical to the string `next.config.ts` used
 * to emit for `/:path*` (guarded by a unit test). Kept as the default and
 * as the trivially-safe rollback while the nonce policy is rolled out.
 *
 * `script-src` keeps `'unsafe-inline'` because without a nonce the Next.js
 * App Router inline bootstrap/hydration scripts would be blocked.
 * `'unsafe-eval'` is required by Next.js in development only (hot reload /
 * source maps) and MUST NOT ship to production.
 */
export function buildLegacyCsp(isDev: boolean, frameAncestors = "'none'"): string {
  const scriptSrc = isDev
    ? "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://static.cloudflareinsights.com"
    : "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com"
  return ["default-src 'self'", scriptSrc, ...sharedDirectives(frameAncestors)].join('; ')
}

/**
 * Nonce-based policy (BTF-089b).
 *
 * `script-src` notes:
 * - `'nonce-{n}'` — only scripts carrying this per-request nonce execute in
 *   CSP3 browsers. Next.js injects it into its own inline scripts because the
 *   middleware sets the policy on the *request* `content-security-policy`
 *   header before delegating.
 * - `'unsafe-inline'` — CSP1/2 fallback ONLY: per spec, browsers that
 *   understand nonces IGNORE 'unsafe-inline' when a nonce or hash source is
 *   present. Ancient browsers without nonce support keep working instead of
 *   hard-breaking hydration.
 * - `https://pagead2.googlesyndication.com` — Google AdSense loader
 *   (`<AdProviders>`). Its absence from the legacy policy was a pre-existing
 *   bug (the script would be blocked the day `AD_GOOGLE_ENABLED` ships);
 *   fixed here rather than back-ported to keep the legacy policy
 *   byte-identical for rollback comparison.
 * - dev additionally needs `'unsafe-eval'` (hot reload / source maps).
 */
export function buildCsp({ nonce, isDev, frameAncestors = "'none'" }: { nonce: string; isDev: boolean; frameAncestors?: string }): string {
  const scriptSrc = isDev
    ? `script-src 'self' 'nonce-${nonce}' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://static.cloudflareinsights.com https://pagead2.googlesyndication.com`
    : `script-src 'self' 'nonce-${nonce}' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com https://pagead2.googlesyndication.com`
  return ["default-src 'self'", scriptSrc, ...sharedDirectives(frameAncestors)].join('; ')
}

/**
 * Newsletter edition preview (`/api/newsletters/[id]/preview`): a staff-written
 * HTML document served on the CMS origin. Nothing may execute: no script source
 * (`default-src 'none'`) and a sandbox without allow-scripts/allow-same-origin.
 * Inline styles and remote images stay, so it looks like the sent email.
 *
 * Emitted by the route AND by the middleware: the middleware `set`s the global
 * CSP on every response, which would otherwise win over the route's header.
 */
export const NEWSLETTER_PREVIEW_CSP = [
  "default-src 'none'",
  "style-src 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self' data: https:",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
  'sandbox allow-popups allow-popups-to-escape-sandbox',
].join('; ')

/**
 * Matches on the request path as received, so it must accept every spelling
 * that lands on the route: locale prefix (`/pt/api/...` is rewritten) and
 * percent-encoding. Matching too much only gives a stricter policy.
 */
export function isNewsletterPreviewPath(pathname: string): boolean {
  const decoded = pathname.replace(/%([0-9a-f]{2})/gi, (_m, hex: string) => String.fromCharCode(parseInt(hex, 16)))
  return /^(?:\/pt)?\/api\/newsletters\/.+\/preview\/?$/.test(decoded)
}
