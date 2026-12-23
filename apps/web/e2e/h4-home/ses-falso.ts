/** SES v2 falso: guarda os pedidos e responde MessageId. O SDK chega aqui por AWS_ENDPOINT_URL_SESV2. */
import { createServer } from 'node:http'

export type Enviado = { to: string[]; subject: string; html: string }

export async function subirSesFalso(port: number) {
  const enviados: Enviado[] = []
  const server = createServer((req, res) => {
    let body = ''
    req.on('data', (c) => (body += c))
    req.on('end', () => {
      const j = JSON.parse(body || '{}')
      enviados.push({
        to: j.Destination?.ToAddresses ?? [],
        subject: j.Content?.Simple?.Subject?.Data ?? '',
        html: j.Content?.Simple?.Body?.Html?.Data ?? '',
      })
      res.writeHead(200, { 'content-type': 'application/json' })
      res.end(JSON.stringify({ MessageId: `e2e-${enviados.length}` }))
    })
  })
  await new Promise<void>((ok, falha) => server.once('error', falha).listen(port, '127.0.0.1', ok))
  return { enviados, fechar: () => new Promise<void>((ok) => server.close(() => ok())) }
}
