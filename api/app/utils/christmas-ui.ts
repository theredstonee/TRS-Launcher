import { rng } from '#shared/halloween-art'

const DIGITS: Record<string, string[]> = {
  0: [' ### ', '#   #', '#  ##', '# # #', '##  #', '#   #', ' ### '],
  1: ['  #  ', ' ##  ', '  #  ', '  #  ', '  #  ', '  #  ', ' ### '],
  2: [' ### ', '#   #', '    #', '   # ', '  #  ', ' #   ', '#####'],
  3: [' ### ', '#   #', '    #', '  ## ', '    #', '#   #', ' ### '],
  4: ['   # ', '  ## ', ' # # ', '#  # ', '#####', '   # ', '   # '],
  5: ['#####', '#    ', '#### ', '    #', '    #', '#   #', ' ### '],
  6: ['  ## ', ' #   ', '#    ', '#### ', '#   #', '#   #', ' ### '],
  7: ['#####', '    #', '   # ', '  #  ', ' #   ', ' #   ', ' #   '],
  8: [' ### ', '#   #', '#   #', ' ### ', '#   #', '#   #', ' ### '],
  9: [' ### ', '#   #', '#   #', ' ####', '    #', '   # ', ' ##  '],
}

// Zahl als 5×7-Pixelschrift mit dunklem Schatten; Größe der Leinwand = Zahl der Pixel.
export function drawNumber(cv: HTMLCanvasElement, n: number, color: string, shadow = '#2a170a'): void {
  const text = String(n)
  const w = text.length * 6 - 1 + 1
  const h = 8
  cv.width = w
  cv.height = h
  const g = cv.getContext('2d')
  if (!g) return
  g.clearRect(0, 0, w, h)
  for (const [dx, dy, c] of [[1, 1, shadow], [0, 0, color]] as const) {
    g.fillStyle = c
    ;[...text].forEach((ch, i) => {
      DIGITS[ch]?.forEach((row, y) => [...row].forEach((p, x) => {
        if (p === '#') g.fillRect(i * 6 + x + dx, y + dy, 1, 1)
      }))
    })
  }
}

// Holzmaserung als Daten-URL (Brett und Türen), deterministisch je Startwert.
export function woodTexture(w: number, h: number, seed: number, base: string, line: string, grain: string, plank: number): string {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  if (!g) return ''
  const R = rng(seed)
  g.fillStyle = base
  g.fillRect(0, 0, w, h)
  for (let i = 0; i < w; i += plank) {
    g.fillStyle = line
    g.fillRect(i, 0, 1, h)
  }
  for (let k = 0; k < (w * h) / 9; k++) {
    g.fillStyle = grain
    g.fillRect((R() * w) | 0, (R() * h) | 0, 1 + ((R() * 2) | 0), 1)
  }
  return `url(${c.toDataURL()})`
}
