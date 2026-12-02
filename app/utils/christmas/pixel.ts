import { rng } from '../moonnight/pixel'

export const SPRITES = {
  gift: ['..yy..yy..', '.y..yy..y.', '..yyyyyy..', 'aaaayyaaaa', 'aaaayyaaaa', 'yyyyyyyyyy', 'aaaayyaaaa', 'aaaayyaaaa', 'AAAAyyAAAA', 'AAAAyyAAAA'],
  tree: ['....pp....', '...pppp...', '....gg....', '...gggg...', '..ggrggg..', '....gg....', '..gggggg..', '.gggyggGg.', '..gggggg..', '.gggggggg.', 'ggrgggGggg', '....bb....', '....bb....'],
  star: ['....yy....', '....yy....', '...pppp...', 'yyyppppyyy', '.yyppppyy.', '..yyppyy..', '..yy..yy..', '.yy....yy.'],
  candy: ['...rwrw...', '..rw..wr..', '..wr..rw..', '......wr..', '.....rw...', '.....wr...', '.....rw...', '.....wr...', '.....rw...', '.....wr...'],
  bell: ['....yy....', '...yyyy...', '..yyppyy..', '..yyppyy..', '.yyyppyyy.', '.yyyyyyyy.', 'yyyyyyyyyy', 'YYYYYYYYYY', '....YY....', '....YY....'],
} as const

export type SpriteName = keyof typeof SPRITES

export const PALETTE: Record<string, string> = {
  y: '#ffb650',
  Y: '#c97a1f',
  p: '#ffe3a0',
  r: '#ff4a38',
  R: '#a8211a',
  g: '#2a8a64',
  G: '#14503c',
  w: '#eceee4',
  b: '#6b4027',
  B: '#3a2113',
  a: '#ff4a38',
  A: '#a8211a',
}

export const PAPER_COLORS: Record<string, Record<string, string>> = {
  berry: { a: '#ff4a38', A: '#a8211a', y: '#ffe3a0' },
  fir: { a: '#2a8a64', A: '#14503c', y: '#ff4a38' },
  gold: { a: '#ffb650', A: '#c97a1f', y: '#ff4a38' },
}

export function spriteSize(name: SpriteName): { w: number; h: number } {
  const rows = SPRITES[name]
  return { w: rows[0].length, h: rows.length }
}

export function drawSprite(cv: HTMLCanvasElement, name: SpriteName, over: Record<string, string> = {}): void {
  const g = cv.getContext('2d')
  if (!g) return
  const pal = { ...PALETTE, ...over }
  g.clearRect(0, 0, cv.width, cv.height)
  SPRITES[name].forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = pal[row[x] as string]
      if (c) {
        g.fillStyle = c
        g.fillRect(x, y, 1, 1)
      }
    }
  })
}

/** Block mit Zipfelmütze, 20 × 20 Pixel als Rechtecke. */
export function logoRects(): { x: number; y: number; w: number; h: number; c: string }[] {
  const R = rng(5)
  const out: { x: number; y: number; w: number; h: number; c: string }[] = [{ x: 2, y: 5, w: 16, h: 15, c: '#3a0d08' }]
  for (let j = 6; j < 19; j++) {
    for (let i = 3; i < 17; i++) {
      const v = R()
      out.push({ x: i, y: j, w: 1, h: 1, c: v < 0.12 ? '#ff5a4a' : v < 0.4 ? '#a8211a' : '#d9261b' })
    }
  }
  for (const [x, y, w, h] of [[5, 2, 10, 1], [7, 1, 8, 1], [10, 0, 5, 1], [3, 3, 14, 2]] as const) out.push({ x, y, w, h, c: '#2a8a64' })
  out.push({ x: 2, y: 4, w: 16, h: 2, c: '#eceee4' }, { x: 14, y: 0, w: 3, h: 3, c: '#eceee4' })
  return out
}

let logo: string | null = null

/** Logo als SVG-Bild-URL (scharf in jeder Größe). */
export function logoUrl(): string {
  if (logo) return logo
  const body = logoRects()
    .map((r) => `<rect x="${r.x}" y="${r.y}" width="${r.w}" height="${r.h}" fill="${r.c}"/>`)
    .join('')
  logo = `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" shape-rendering="crispEdges">${body}</svg>`)}`
  return logo
}
