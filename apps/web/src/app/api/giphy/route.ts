import { NextRequest, NextResponse } from 'next/server'
import { requireSiteScope } from '@tn-figueiredo/auth-nextjs/server'
import { getSiteContext } from '@/lib/cms/site-context'

const GIPHY_KEY = 'GlVGYHkr3WSBnllca54iNt0yFbjz7L65'

async function canEdit(): Promise<boolean> {
  try {
    const { siteId } = await getSiteContext()
    return (await requireSiteScope({ area: 'cms', siteId, mode: 'edit' })).ok
  } catch {
    return false
  }
}

export async function GET(request: NextRequest) {
  if (!(await canEdit())) return NextResponse.json({ error: 'unauthorized' }, { status: 401 })

  const q = request.nextUrl.searchParams.get('q') ?? ''
  const requested = Math.trunc(Number(request.nextUrl.searchParams.get('limit'))) || 12
  const limit = Math.min(Math.max(requested, 1), 50)
  const apiKey = process.env.GIPHY_API_KEY || GIPHY_KEY

  const endpoint = q.trim()
    ? `https://api.giphy.com/v1/gifs/search?api_key=${apiKey}&q=${encodeURIComponent(q)}&limit=${limit}&rating=g`
    : `https://api.giphy.com/v1/gifs/trending?api_key=${apiKey}&limit=${limit}&rating=g`

  const res = await fetch(endpoint)
  const json = await res.json()

  return NextResponse.json(json)
}
