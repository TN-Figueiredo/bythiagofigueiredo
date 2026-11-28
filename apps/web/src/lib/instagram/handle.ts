export function extractUsername(handle: string): string {
  const stripped = handle.replace(/^@/, '').trim()
  try {
    const url = new URL(stripped.startsWith('http') ? stripped : `https://${stripped}`)
    if (url.hostname.includes('instagram.com')) {
      return url.pathname.replace(/^\//, '').replace(/\/$/, '')
    }
  } catch { /* not a URL */ }
  return stripped
}
