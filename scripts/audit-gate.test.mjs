// Testes do audit-gate.mjs (node --test scripts/audit-gate.test.mjs). Sem rede: usa AUDIT_GATE_INPUT.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const GATE = join(dirname(fileURLToPath(import.meta.url)), 'audit-gate.mjs')
delete process.env.AUDIT_GATE_INPUT
const dir = mkdtempSync(join(tmpdir(), 'audit-gate-'))
const ID = 'GHSA-mrhx-c7xc-m3w5'
const adv = (id) => ({ url: `https://github.com/advisories/${id}` })

function run(vulns, today = '2026-10-24') {
  const f = join(dir, `a-${Math.random().toString(36).slice(2)}.json`)
  writeFileSync(f, JSON.stringify({ vulnerabilities: vulns }))
  const r = spawnSync('node', [GATE, f], { encoding: 'utf8', env: { ...process.env, AUDIT_GATE_TODAY: today } })
  return { code: r.status, out: r.stdout + r.stderr }
}

// Exceções de domutils e parse5 (dono 23/12/2026)
const DOMUTILS_IDS = [
  'GHSA-42h4-gpjh-8xhf',
  'GHSA-qx47-vpjg-465w',
  'GHSA-f3vc-4w2g-4762',
  'GHSA-5pwf-qwq7-cwxj',
  'GHSA-pvqx-4ghw-x6gp',
  'GHSA-67qx-9g9r-35qr',
]
const PARSE5_ID = 'GHSA-wp8c-jm64-5g84'

const baseline = {
  zod: { severity: 'high', via: [adv(ID)] },
  'cms-pkg': { severity: 'high', via: ['zod'] },
  domutils: { severity: 'high', via: DOMUTILS_IDS.map(adv) },
  cheerio: { severity: 'high', via: ['domutils', 'parse5'] },
  parse5: { severity: 'high', via: [adv(PARSE5_ID)] },
}

test('passa com a baseline atual', () => {
  const r = run(baseline)
  assert.equal(r.code, 0, r.out)
})

test('falha com outro high fora da allowlist', () => {
  const r = run({ ...baseline, outro: { severity: 'high', via: [adv('GHSA-aaaa-bbbb-cccc')] } })
  assert.equal(r.code, 1)
  assert.match(r.out, /GHSA-aaaa-bbbb-cccc/)
})

test('falha quando o id da baseline sumiu (exceção morta)', () => {
  const r = run({ x: { severity: 'low', via: [adv('GHSA-aaaa-bbbb-cccc')] } })
  assert.equal(r.code, 1)
  assert.match(r.out, /não aparece mais/)
})

test('falha com a exceção vencida', () => {
  const r = run(baseline, '2027-05-01')
  assert.equal(r.code, 1)
  assert.match(r.out, /venceu/)
})

test('renovada (dono 04/11/2026): ainda vale em 2027-02-01 e no último dia', () => {
  assert.equal(run(baseline, '2027-02-01').code, 0)
  assert.equal(run(baseline, '2027-04-30').code, 0)
})

test('domutils e parse5: passam em 2027-04-30 e vencem em 2027-05-01', () => {
  const ok = run(baseline, '2027-04-30')
  assert.equal(ok.code, 0, ok.out)
  const r = run(baseline, '2027-05-01')
  assert.equal(r.code, 1)
  for (const id of [...DOMUTILS_IDS, PARSE5_ID]) assert.match(r.out, new RegExp(`${id} venceu em 2027-04-30`))
})

test('high novo de outro id falha mesmo dentro da validade das exceções', () => {
  const r = run(
    { ...baseline, domutils: { severity: 'high', via: [...DOMUTILS_IDS, 'GHSA-zzzz-zzzz-zzzz'].map(adv) } },
    '2027-04-30',
  )
  assert.equal(r.code, 1)
  assert.match(r.out, /GHSA-zzzz-zzzz-zzzz/)
})

test('falha sem vulnerabilities no JSON (fecha em falha)', () => {
  const f = join(dir, 'vazio.json')
  writeFileSync(f, '{}')
  const r = spawnSync('node', [GATE, f], { encoding: 'utf8' })
  assert.equal(r.status, 1)
})
