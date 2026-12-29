import { describe, it, expect } from 'vitest'
import { channelNote, describeCronCause, joinNotes, MAX_NOTE_LENGTH } from '@/lib/cron/failure-note'

describe('failure-note', () => {
  it('rótulo de canal: uma linha, recortado em 80 caracteres', () => {
    const note = channelNote('Canal\ncom\nquebras ' + 'x'.repeat(200), 'causa')
    expect(note).not.toContain('\n')
    expect(note.split(': ')[0]!.length).toBeLessThanOrEqual(80)
    expect(note.endsWith(': causa')).toBe(true)
  })

  it('joinNotes: ≤ 500 chars com "…and K more" quando não cabem', () => {
    const notes = Array.from({ length: 40 }, (_, i) => channelNote(`Canal ${i}`, 'Google token refresh failed (HTTP 500)'))
    const out = joinNotes(notes, '40 cycle(s) failed')
    expect(out.length).toBeLessThanOrEqual(MAX_NOTE_LENGTH)
    expect(out).toMatch(/…and \d+ more$/)
    expect(out).toContain('Canal 0')
  })

  it('joinNotes: poucas notas entram inteiras e duplicatas somem', () => {
    expect(joinNotes(['a: x', 'a: x', 'b: y'], 'P')).toBe('P — a: x; b: y')
  })

  it.each([['com prefixo', '3 cycle(s) failed'], ['sem prefixo', '']])('joinNotes: uma nota de 900 caracteres entra cortada (%s)', (_, prefix) => {
    const out = joinNotes(['inicio ' + 'x'.repeat(900)], prefix)
    expect(out.length).toBe(MAX_NOTE_LENGTH)
    expect(out.startsWith(prefix ? `${prefix} — inicio x` : 'inicio x')).toBe(true)
    expect(out.endsWith('x…')).toBe(true)
  })

  it.each([['com prefixo', '3 cycle(s) failed'], ['sem prefixo', '']])('joinNotes: nota longa seguida de curta mantém o começo da longa (%s)', (_, prefix) => {
    const out = joinNotes(['inicio ' + 'x'.repeat(900), 'b: curta'], prefix)
    expect(out.length).toBeLessThanOrEqual(MAX_NOTE_LENGTH)
    expect(out.startsWith(prefix ? `${prefix} — inicio x` : 'inicio x')).toBe(true)
    expect(out.endsWith('x…; b: curta')).toBe(true) // a curta cabe na reserva do "…and 1 more"
  })

  it('joinNotes: com menos de 40 caracteres de espaço, só a contagem', () => {
    const prefix = 'p'.repeat(470)
    expect(joinNotes(['x'.repeat(900), 'b'], prefix)).toBe(`${prefix} — …and 2 more`)
  })

  it('joinNotes: a fronteira é 40 caracteres de espaço', () => {
    expect(joinNotes(['x'.repeat(900), 'b'], 'p'.repeat(445))).toContain('x…')
    expect(joinNotes(['x'.repeat(900), 'b'], 'p'.repeat(446))).toBe(`${'p'.repeat(446)} — …and 2 more`)
  })

  it('leitura da conexão: a nota traz o código do erro quando existe', () => {
    const com = new Error('Could not read the youtube connection for site s-1 [57014]: statement timeout')
    expect(describeCronCause(com)).toBe('database error reading the connection (57014)')
    const sem = new Error('Could not read the youtube connection for site s-1: boom')
    expect(describeCronCause(sem)).toBe('database error reading the connection')
  })
})
