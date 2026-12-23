import { denyUnlessLinkViewer } from '@/lib/links/route-auth'

export const runtime = 'nodejs'
export const maxDuration = 300

// Teto da conexão, como no stream: a permissão só é conferida na abertura.
const MAX_CONNECTION_MS = 4 * 60 * 1000

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params

  const denied = await denyUnlessLinkViewer(id)
  if (denied) return denied

  const encoder = new TextEncoder()
  let heartbeat: ReturnType<typeof setInterval> | undefined
  let ceiling: ReturnType<typeof setTimeout> | undefined
  const stop = () => {
    clearInterval(heartbeat)
    clearTimeout(ceiling)
  }

  const stream = new ReadableStream({
    start(controller) {
      // Heartbeat every 30s to keep the connection alive
      heartbeat = setInterval(() => {
        controller.enqueue(encoder.encode(': heartbeat\n\n'))
      }, 30_000)

      ceiling = setTimeout(() => {
        stop()
        controller.enqueue(encoder.encode('event: timeout\ndata: {}\n\n'))
        controller.close()
      }, MAX_CONNECTION_MS)

      // Initial data event
      controller.enqueue(
        encoder.encode(`data: ${JSON.stringify({ linkId: id, clicks: 0, ts: Date.now() })}\n\n`),
      )

      // In production, wire a Supabase Realtime channel here to push live events.
      // For now this is a scaffold -- the package UI handles the EventSource.
    },
    cancel: stop,
  })

  return new Response(stream, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    },
  })
}
