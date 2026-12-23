import type { Page } from '@playwright/test'

export const CONTRAST_JS = `
  const cv = document.createElement('canvas'); cv.width = cv.height = 1;
  const cx = cv.getContext('2d', { willReadFrequently: true });
  const rgba = (c) => { cx.clearRect(0,0,1,1); cx.fillStyle = '#000'; cx.fillStyle = c; cx.fillRect(0,0,1,1); const d = cx.getImageData(0,0,1,1).data; return [d[0],d[1],d[2],d[3]/255]; };
  const over = (top, bot) => { const a = top[3]; return [0,1,2].map(i => top[i]*a + bot[i]*(1-a)).concat([1]); };
  const bgOf = (el) => { const stack = []; for (let e = el; e; e = e.parentElement) { stack.push(rgba(getComputedStyle(e).backgroundColor)); } let acc = [255,255,255,1]; for (let i = stack.length-1; i >= 0; i--) acc = over(stack[i], acc); return acc; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }; return 0.2126*f(c[0]) + 0.7152*f(c[1]) + 0.0722*f(c[2]); };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05); };
`

export async function ratioText(page: Page, sel: string, bgSel?: string): Promise<{ ratio: number; fg: string; bg: string } | null> {
  return page.evaluate(
    ({ code, sel, bgSel }) => {
      const run = new Function('sel', 'bgSel', `${code}
        const el = document.querySelector(sel); if (!el) return null;
        const bgEl = bgSel ? document.querySelector(bgSel) : el; if (!bgEl) return null;
        const bg = bgOf(bgEl); const fgRaw = rgba(getComputedStyle(el).color); const fg = over(fgRaw, bg);
        return { ratio: ratio(fg, bg), fg: fg.map(Math.round).join(','), bg: bg.map(Math.round).join(',') };`)
      return run(sel, bgSel) as { ratio: number; fg: string; bg: string } | null
    },
    { code: CONTRAST_JS, sel, bgSel },
  )
}
