// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react'
import { NewsletterJump } from '../../../src/components/layout/newsletter-jump'
import { MobileNavDrawer } from '../../../src/components/layout/mobile-nav-drawer'

vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(new Response())))

const scroll = vi.fn()
let reduced = false

function mountCarta(disabled = false) {
  const sec = document.createElement('section')
  sec.id = 'carta'
  sec.innerHTML = `<input type="email" ${disabled ? 'disabled' : ''}>`
  document.body.appendChild(sec)
  return sec.querySelector('input')!
}

/** true = o navegador ainda seguiria para o href. */
function click(el: Element, init: MouseEventInit = {}): boolean {
  let followed = false
  const stop = (e: Event) => {
    followed = !e.defaultPrevented
    e.preventDefault()
  }
  window.addEventListener('click', stop, { once: true })
  fireEvent.click(el, init)
  return followed
}

beforeEach(() => {
  reduced = false
  scroll.mockClear()
  Element.prototype.scrollIntoView = scroll
  window.matchMedia = vi.fn((q: string) => ({ matches: reduced && q.includes('reduce') })) as unknown as typeof window.matchMedia
})
afterEach(() => {
  cleanup()
  document.body.innerHTML = ''
})

const link = (onJump?: () => void) => {
  render(<NewsletterJump href="/newsletters" onJump={onJump}>Newsletter</NewsletterJump>)
  return screen.getByText('Newsletter')
}

describe('NewsletterJump', () => {
  it('com o campo na página: cancela o href, avisa, rola e foca', async () => {
    const input = mountCarta()
    const onJump = vi.fn()
    const a = link(onJump)
    expect(a.getAttribute('href')).toBe('/newsletters')
    expect(click(a)).toBe(false)
    expect(onJump).toHaveBeenCalledOnce()
    await waitFor(() => expect(document.activeElement).toBe(input))
    expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
  })
  it('sem onJump foca na hora', () => {
    const input = mountCarta()
    click(link())
    expect(document.activeElement).toBe(input)
  })
  it('sem #carta ou com o campo desabilitado, segue o href', () => {
    const onJump = vi.fn()
    const a = link(onJump)
    expect(click(a)).toBe(true)
    mountCarta(true)
    expect(click(a)).toBe(true)
    expect(onJump).not.toHaveBeenCalled()
    expect(scroll).not.toHaveBeenCalled()
  })
  it('ctrl, cmd ou shift seguem o href', () => {
    mountCarta()
    const a = link()
    for (const k of ['ctrlKey', 'metaKey', 'shiftKey']) expect(click(a, { [k]: true }), k).toBe(true)
    expect(scroll).not.toHaveBeenCalled()
  })
  it('prefers-reduced-motion: rola sem animação', () => {
    reduced = true
    mountCarta()
    click(link())
    expect(scroll).toHaveBeenCalledWith({ behavior: 'instant', block: 'start' })
  })
})

describe('MobileNavDrawer: pular para o formulário', () => {
  it('a gaveta fecha e o foco termina no campo, não no botão do menu', async () => {
    const input = mountCarta()
    render(<MobileNavDrawer locale="pt-BR" currentTheme="dark" variant="full" ctas="home" t={{}} />)
    fireEvent.click(screen.getByLabelText('Open menu'))
    click(screen.getByText(/Newsletter$/, { selector: 'a[href="/pt/newsletters"]:not([data-active])' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    await waitFor(() => expect(document.activeElement).toBe(input))
  })
})
