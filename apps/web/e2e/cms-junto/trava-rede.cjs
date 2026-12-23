/** Carregado por NODE_OPTIONS=--require: recusa toda conexão do Node para fora da máquina e anota a tentativa.
 *  Única exceção: a verificação do Turnstile (chave de TESTE), sem a qual o login local não funciona. */
const net = require('node:net')
const fs = require('node:fs')
const LOG = process.env.TRAVA_LOG || '/tmp/trava-rede.log'
const LOCAL = /^(localhost|.+\.localhost|127\.\d+\.\d+\.\d+|::1|::|0\.0\.0\.0)$/
const PERMITIDO = new Set(['challenges.cloudflare.com'])
const original = net.Socket.prototype.connect
fs.appendFileSync(LOG, `carregada pid=${process.pid} ${process.argv.slice(1).join(' ')}\n`)
net.Socket.prototype.connect = function (...args) {
  let a = args[0]
  if (Array.isArray(a)) a = a[0] // forma normalizada usada por net.connect/tls.connect
  let host
  if (typeof a === 'object' && a !== null) { if (!a.path) host = a.host || 'localhost' }
  else if (typeof a === 'number' || /^\d+$/.test(String(a))) host = typeof args[1] === 'string' ? args[1] : 'localhost'
  if (host !== undefined && !LOCAL.test(host)) {
    const liberado = PERMITIDO.has(host)
    fs.appendFileSync(LOG, `${liberado ? 'PERMITIDO' : 'BLOQUEADO'} ${host}\n`)
    if (!liberado) {
      process.nextTick(() => this.destroy(new Error(`trava-rede: ${host} bloqueado`)))
      return this
    }
  }
  return original.apply(this, args)
}
