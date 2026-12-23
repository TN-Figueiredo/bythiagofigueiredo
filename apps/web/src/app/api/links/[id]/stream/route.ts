import { denyUnlessLinkViewer } from '@/lib/links/route-auth'
import { getSupabaseServiceClient } from '../../../../../../lib/supabase/service'

export const runtime = 'nodejs'
export const maxDuration = 300

const POLL_INTERVAL_MS = 2_000
const MAX_INACTIVITY_MS = 5 * 60 * 1000 // 5 minutes
// Teto absoluto: a permissão só é conferida na abertura. O EventSource reconecta
// sozinho e a reconexão confere de novo.
// Menor que maxDuration, para a função fechar antes de a plataforma matar.
const MAX_CONNECTION_MS = 4 * 60 * 1000

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const { id: linkId } = await params

  const denied = await denyUnlessLinkViewer(linkId)
  if (denied) return denied

  const supabase = getSupabaseServiceClient()

  let lastSeenAt = new Date().toISOString()
  const openedAt = Date.now()
  let lastActivityAt = openedAt
  let closed = false

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder()

      const poll = async () => {
        if (closed) return

        // Check inactivity timeout and connection age
        const now = Date.now()
        if (now - lastActivityAt > MAX_INACTIVITY_MS || now - openedAt >= MAX_CONNECTION_MS) {
          controller.enqueue(encoder.encode('event: timeout\ndata: {}\n\n'))
          controller.close()
          closed = true
          return
        }

        try {
          const { data: clicks } = await supabase
            .from('link_clicks')
            .select('id, clicked_at, country, city, referrer_domain, is_bot, visitor_id')
            .eq('link_id', linkId)
            .gt('clicked_at', lastSeenAt)
            .order('clicked_at', { ascending: true })
            .limit(50)

          if (clicks && clicks.length > 0) {
            lastActivityAt = Date.now()
            for (const click of clicks) {
              const msg = `data: ${JSON.stringify(click)}\n\n`
              controller.enqueue(encoder.encode(msg))
            }
            const lastClick = clicks[clicks.length - 1]
            if (lastClick) lastSeenAt = lastClick.clicked_at
          }
        } catch {
          // Non-fatal polling error -- skip this tick
        }

        if (!closed) {
          setTimeout(poll, POLL_INTERVAL_MS)
        }
      }

      // Start polling
      await poll()
    },
    cancel() {
      closed = true
    },
  })

  return new Response(stream, {
    headers: {
      'content-type': 'text/event-stream',
      'cache-control': 'no-cache',
      connection: 'keep-alive',
    },
  })
}
