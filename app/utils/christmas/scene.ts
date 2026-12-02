import { ref } from 'vue'
import { rng } from '../moonnight/pixel'

export const SCENE_H = 180
/** Lage des Dorf-Fensters in Anteilen der Startseiten-Szene (für das versteckte Geschenk). */
export const villageWindow = ref<{ x: number; y: number } | null>(null)
const GROUND = 142

/** Lage der Dorf-Bauten in Texeln; alles rechnet sich vom Hütten-Versatz `dx`. */
export function sceneGeometry(w: number) {
  const dx = Math.min(Math.round(w * 0.46) - 44, w - 280)
  return {
    dx,
    windowFraction: { x: (dx + 92.5) / w, y: 127.5 / SCENE_H },
  }
}

export interface ChristmasFrameState {
  lit: number
  still: boolean
}

export type ChristmasFrame = (t: number, state?: Partial<ChristmasFrameState>) => void

interface Light {
  x: number
  y: number
  c: number
  i: number
}

const LAMP_COLORS: [string, string][] = [
  ['#ff4a38', '#6e1b16'],
  ['#ffb650', '#6b4818'],
  ['#fff1c4', '#5d5640'],
]

function fir(
  ctx: CanvasRenderingContext2D,
  cx: number,
  by: number,
  h: number,
  cols: [string, string],
  snow?: string,
) {
  const tiers = Math.max(3, Math.round(h / 9))
  const tw = h * 0.34
  const trunk = Math.max(2, Math.round(h * 0.08))
  const width = (y: number) => {
    const t = y / (h - trunk)
    const tier = Math.min(tiers - 1, Math.floor(t * tiers))
    const tt = t * tiers - tier
    const base = (tier + 1) / tiers
    return Math.max(1, Math.round(tw * (base * 0.55 + tt * base * 0.45)))
  }
  const top = by - h
  for (let y = 0; y < h - trunk; y++) {
    const half = width(y)
    const t = y / (h - trunk)
    const tt = t * tiers - Math.floor(t * tiers)
    ctx.fillStyle = cols[0]
    ctx.fillRect(cx - half, top + y, half * 2 + 1, 1)
    if (y % 3 !== 0) {
      ctx.fillStyle = cols[1]
      ctx.fillRect(cx - half + 1, top + y, Math.max(1, Math.round(half * 0.5)), 1)
    }
    if (snow && tt < 0.17) {
      ctx.fillStyle = snow
      ctx.fillRect(cx - half, top + y, half * 2 + 1, 1)
    }
  }
  ctx.fillStyle = '#3a2113'
  ctx.fillRect(cx - 1, by - trunk, 3, trunk)
  return { width, top, h: h - trunk }
}

/**
 * Winterdorf in Pixel-Art: Hügel, Hütte mit Kranz, Lichterkette, geschmückter Baum,
 * Geschenke, Schnee und ab und zu eine Lore. Gibt die Bildfunktion zurück (t in Sekunden);
 * `null` ohne 2D-Kontext.
 */
export function makeChristmasScene(cv: HTMLCanvasElement, seed: number): ChristmasFrame | null {
  const W = cv.width
  const H = cv.height
  const g = cv.getContext('2d')
  if (!g) return null
  const bg = document.createElement('canvas')
  bg.width = W
  bg.height = H
  const b = bg.getContext('2d')
  if (!b) return null
  const R = rng(seed)
  const geo = sceneGeometry(W)
  const dx = geo.dx
  const P = (c: string, x: number, y: number, w = 1, h = 1, a = 1) => {
    b.globalAlpha = a
    b.fillStyle = c
    b.fillRect(Math.round(x), Math.round(y), w, h)
    b.globalAlpha = 1
  }
  const D = (c: string, x: number, y: number, w = 1, h = 1, a = 1) => {
    g.globalAlpha = a
    g.fillStyle = c
    g.fillRect(Math.round(x), Math.round(y), w, h)
    g.globalAlpha = 1
  }

  // Himmel
  const bands = ['#06121a', '#08171d', '#0b1f24', '#0f2a2b', '#143633', '#1b4439']
  bands.forEach((c, i) => P(c, 0, i * 20, W, 20))
  for (let i = 1; i < bands.length; i++) {
    const y = i * 20
    for (let x = 0; x < W; x++) {
      if (x % 2 === 0) P(bands[i] as string, x, y - 1)
      if (x % 4 === 0) P(bands[i] as string, x, y - 2)
    }
  }
  const stars: { x: number; y: number; t: number; big: boolean }[] = []
  const starCount = Math.round((W / 320) * 64)
  for (let i = 0; i < starCount; i++) {
    const s = { x: (R() * W) | 0, y: (R() * 86) | 0, t: R() * 6.28, big: R() < 0.14 }
    stars.push(s)
    P('#cfe6dc', s.x, s.y, 1, 1, 0.35 + R() * 0.5)
  }
  const mx = dx + 262
  for (let y = -24; y <= 24; y++) {
    for (let x = -24; x <= 24; x++) {
      const d = x * x + y * y
      if (d > 100 && d <= 560) P('#f3edcf', mx + x, 30 + y, 1, 1, 0.022)
    }
  }
  for (let y = -12; y <= 12; y++) {
    for (let x = -12; x <= 12; x++) {
      const d = x * x + y * y
      const d2 = (x - 5) * (x - 5) + (y + 2) * (y + 2)
      if (d <= 100 && d2 > 81) P('#f3edcf', mx + x, 30 + y)
    }
  }

  // Hügel
  const phase = (seed % 7) * 0.4
  const ridge = (x: number) => 100 + 7 * Math.sin(x * 0.028 + 1 + phase) + 4 * Math.sin(x * 0.07 + phase)
  for (let x = 0; x < W; x++) {
    const y = Math.round(ridge(x))
    P('#16403a', x, y, 1, H - y)
    P('#35665f', x, y, 1, 1)
  }
  for (let x = 2; x < W; x += 6 + R() * 7) {
    const h = (14 + R() * 14) | 0
    fir(b, x | 0, Math.round(ridge(x)) + 2, h, ['#0c2824', '#12332e'], '#35665f')
  }
  for (let x = 0; x < W; x++) {
    const y0 = Math.round(ridge(x)) + 2
    for (const [a, c, col] of [[0, 118, '#244d48'], [118, 130, '#33605a'], [130, GROUND, '#4b7b77']] as const) {
      const s = Math.max(y0, a)
      const e = Math.min(c, GROUND)
      if (e > s) P(col, x, s, 1, e - s)
    }
  }
  P('#9db4b5', 0, GROUND, W, H - GROUND)
  P('#b4c7c6', 0, GROUND + 3, W, H - GROUND - 3)
  P('#c9d9d6', 0, GROUND + 13, W, H - GROUND - 13)
  for (let x = 0; x < W; x++) {
    const y = 174 + Math.round(1.6 * Math.sin(x * 0.05))
    P('#e2ece8', x, y, 1, H - y)
    P('#f3f8f5', x, y, 1, 1)
  }

  // Ferne Häuschen
  const far: [number, number][] = [[Math.round(dx * 0.35), 0], [Math.round(dx * 0.7), 1]]
  far.forEach(([x, k]) => {
    const y = Math.round(ridge(x)) + 6
    P('#0d2420', x, y, 9, 6)
    for (let i = 0; i < 5; i++) P('#0d2420', x + 4 - i, y - i, 1 + i * 2, 1)
    P('#d5e2de', x + 2 - 1, y - 3, 6, 1, 0.6)
    P(k ? '#ffb650' : '#ffd98a', x + 3, y + 2, 2, 2)
  })

  // Lichtpfützen
  const pool = (cx: number, cy: number, rx: number, ry: number) => {
    for (let k = 0; k < 3; k++) {
      const sc = 1 - k * 0.25
      for (let dy = -ry * sc; dy <= ry * sc; dy++) {
        const hw = rx * sc * Math.sqrt(Math.max(0, 1 - (dy / (ry * sc)) ** 2))
        P('#ffb650', cx - hw, cy + dy, hw * 2, 1, 0.07)
      }
    }
  }
  ;([[74, 148, 20, 5], [57, 147, 9, 3], [93, 147, 9, 3], [124, 146, 15, 4], [164, 146, 15, 4], [224, 150, 44, 6]] as const).forEach(([x, y, rx, ry]) => pool(x + dx, y, rx, ry))

  // Gleis
  P('#a5b0b6', 0, 165, W, 1)
  P('#6b757c', 0, 166, W, 1)
  for (let x = 2; x < W; x += 10) P('#4a2c1c', x, 167, 4, 2)

  // Hütte
  const cx0 = 44 + dx
  const cw = 60
  const wt = 118
  P('#4a2c1c', cx0, wt, cw, GROUND - wt)
  for (let y = wt + 2; y < GROUND; y += 3) P('#2e180d', cx0, y, cw, 1)
  for (let y = wt; y < GROUND; y += 3) {
    P('#6b4027', cx0 - 1, y, 2, 2)
    P('#6b4027', cx0 + cw - 1, y, 2, 2)
  }
  for (let i = 0; i <= 21; i++) {
    const h = Math.round(i * 1.75)
    P('#8fa6a6', 74 + dx - h, 97 + i, h * 2 + 1, 1)
  }
  for (let i = 0; i <= 19; i++) {
    const h = Math.round(i * 1.75)
    P('#d5e2de', 74 + dx - h + 1, 97 + i, Math.max(1, h * 2 - 1), 1)
  }
  P('#3a2113', 37 + dx, 118, 75, 1)
  for (let x = 40; x < 108; x += 4 + ((R() * 3) | 0)) P('#e8f1f0', x + dx, 119, 1, 2 + ((R() * 3) | 0))
  P('#3d2b26', 90 + dx, 96, 7, 13)
  P('#d5e2de', 89 + dx, 94, 9, 2)
  P('#2d1809', 70 + dx, 130, 9, 12)
  P('#ffb650', 77 + dx, 136, 1, 1)
  // Kranz
  P('#2a8a64', 72 + dx, 132, 5, 5)
  P('#2d1809', 73 + dx, 133, 3, 3)
  P('#ff4a38', 72 + dx, 132, 1, 1)
  P('#ff4a38', 76 + dx, 136, 1, 1)
  P('#ff4a38', 74 + dx, 131, 1, 1)
  const windows: [number, number][] = [[51 + dx, 124], [88 + dx, 124]]
  windows.forEach(([x, y]) => {
    P('#2a1608', x - 1, y - 1, 11, 9)
    P('#d5e2de', x - 2, y + 8, 13, 1)
  })

  // Laternen
  const lanterns = [124 + dx, 164 + dx]
  lanterns.forEach((x) => {
    P('#2a1608', x, 122, 2, 20)
    P('#2a1608', x - 2, 114, 6, 8)
    P('#d5e2de', x - 3, 112, 8, 2)
    P('#d5e2de', x - 2, 141, 6, 2)
  })

  // Girlande
  const strand: [number, number, number, number, number][] = [
    [108 + dx, 118, 124 + dx, 115, 2],
    [124 + dx, 115, 164 + dx, 115, 6],
    [164 + dx, 115, 200 + dx, 128, 5],
  ]
  const garland: Light[] = []
  strand.forEach(([x1, y1, x2, y2, sag]) => {
    const n = Math.round(Math.hypot(x2 - x1, y2 - y1))
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const x = x1 + (x2 - x1) * t
      const y = y1 + (y2 - y1) * t + sag * 4 * t * (1 - t)
      P('#150b05', x, y)
      if (i % 6 === 3) garland.push({ x: Math.round(x), y: Math.round(y) + 1, i: garland.length, c: garland.length % 3 })
    }
  })

  // Baum
  const tx = 224 + dx
  const ty = 146
  const tree = fir(b, tx, ty, 94, ['#0f4a38', '#1a6a50'], '#dbe8e3')
  const bulbs: Light[] = []
  for (let k = 0; k < 26; k++) {
    const y = tree.top + 8 + ((k + 1) / 27) * (tree.h - 14)
    const w = tree.width(y - tree.top)
    bulbs.push({ x: Math.round(tx + Math.sin(k * 1.15) * w * 0.8), y: Math.round(y), c: k % 3, i: k })
  }
  P('#ffb650', tx - 1, tree.top - 7, 3, 7)
  P('#ffb650', tx - 4, tree.top - 4, 9, 3)
  P('#ffe3a0', tx - 1, tree.top - 5, 3, 3)
  ;([[203, 9, 7, '#ff4a38', '#ffe3a0'], [213, 7, 5, '#eceee4', '#ff4a38'], [236, 10, 8, '#ffb650', '#ff4a38'], [247, 7, 5, '#2a8a64', '#ffe3a0']] as const).forEach(([x, w, h, c, r]) => {
    P(c, x + dx, 147 - h, w, h)
    P(r, x + dx + ((w / 2) | 0), 147 - h, 1, h)
    P(r, x + dx, 147 - ((h / 2) | 0) - 1, w, 1)
  })

  const flakes: { x: number; y: number; v: number; p: number; s: number; a: number }[] = []
  const S = rng(seed + 3)
  const flakeCount = Math.round((W / 320) * 90)
  for (let i = 0; i < flakeCount; i++) flakes.push({ x: S() * W, y: S() * H, v: 6 + S() * 14, p: S() * 6.28, s: S() < 0.2 ? 2 : 1, a: 0.4 + S() * 0.5 })

  const bulbOn = (l: Light, t: number, speed: number, mod: number, lit: number, count: number) => l.i < lit * count && (Math.floor(t * speed) + l.i) % mod !== 0
  const paintLight = (l: Light, on: boolean) => {
    const pair = LAMP_COLORS[l.c] as [string, string]
    D(on ? pair[0] : pair[1], l.x, l.y, 2, 2)
    if (on) D(pair[0], l.x - 1, l.y - 1, 4, 4, 0.22)
  }

  return (t, state = {}) => {
    const lit = state.lit ?? 1
    const still = state.still ?? false
    g.drawImage(bg, 0, 0)
    if (!still) {
      stars.forEach((s) => {
        if (s.big) D('#ffffff', s.x, s.y, 1, 1, 0.5 + 0.5 * Math.sin(t * 2 + s.t))
      })
    }
    const fl = still ? 0.6 : 0.5 + 0.5 * Math.sin(t * 5) * Math.sin(t * 3.1)
    windows.forEach(([x, y]) => {
      D('#ffb650', x, y, 9, 7)
      D('#ffd98a', x, y, 9, 7, 0.3 + 0.2 * fl)
      D('#2a1608', x + 4, y, 1, 7)
      D('#2a1608', x, y + 3, 9, 1)
    })
    lanterns.forEach((x) => {
      D('#ffb650', x - 1, 115, 4, 6)
      D('#ffd98a', x - 1, 115, 4, 6, 0.25 + 0.2 * fl)
      D('#ffb650', x - 5, 111, 12, 14, 0.09)
    })
    if (!still) {
      for (let i = 0; i < 7; i++) {
        const ph = (t * 0.22 + i / 7) % 1
        const y = 93 - ph * 34
        const x = 74 + dx + 19 + Math.sin(ph * 6 + i) * 3 + ph * 8
        const s = 2 + ((ph * 4) | 0)
        D('#b7c7c7', x, y, s, s, 0.5 * (1 - ph))
      }
    }
    const pulse = still ? 0.8 : 0.5 + 0.5 * Math.sin(t * 2.4)
    D('#ffe3a0', tx - 2, tree.top - 6, 5, 5, 0.4 + 0.4 * pulse)
    D('#ffb650', tx - 5, tree.top - 9, 11, 11, 0.1 + 0.12 * pulse)
    bulbs.forEach((l) => paintLight(l, still ? l.i < lit * bulbs.length && l.i % 4 !== 0 : bulbOn(l, t, 3, 4, lit, bulbs.length)))
    garland.forEach((l) => paintLight(l, still ? l.i < lit * garland.length && l.i % 3 !== 0 : bulbOn(l, t, 2.4, 3, lit, garland.length)))
    if (!still) {
      const ph = t % 26
      if (ph < 13) {
        const x = -30 + (ph / 13) * (W + 60)
        D('#5f6c76', x, 156, 18, 7)
        D('#7d8a94', x, 156, 18, 1)
        D('#46535c', x + 1, 163, 16, 1)
        D('#1c2328', x + 2, 164, 4, 3)
        D('#1c2328', x + 12, 164, 4, 3)
        D('#ff4a38', x + 3, 152, 5, 4)
        D('#ffe3a0', x + 5, 152, 1, 4)
        D('#eceee4', x + 9, 153, 5, 3)
        D('#2a8a64', x + 13, 154, 4, 2)
      }
    }
    flakes.forEach((f) => {
      const y = still ? f.y : (f.y + t * f.v) % H
      const x = still ? f.x : (f.x + Math.sin(y * 0.05 + f.p) * 3 + W) % W
      D('#eef6f3', x, y, f.s, f.s, f.a)
    })
  }
}
