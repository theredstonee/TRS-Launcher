import { PAL, XSPR, type XSpriteName } from '#shared/christmas-art'
import { rng } from '#shared/halloween-art'

export const SCENE_W = 320
export const SCENE_H = 180

function layer(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}

function ctx2d(c: HTMLCanvasElement): CanvasRenderingContext2D {
  const g = c.getContext('2d')
  if (!g) throw new Error('canvas 2d unavailable')
  return g
}

export function drawXSprite(cv: HTMLCanvasElement, name: XSpriteName, over: Record<string, string> = {}): void {
  const s = XSPR[name] as { pal: Record<string, string>, m: readonly string[] }
  cv.width = s.m[0]!.length
  cv.height = s.m.length
  const g = ctx2d(cv)
  g.clearRect(0, 0, cv.width, cv.height)
  const pal = { ...PAL, ...over }
  s.m.forEach((row, y) => [...row].forEach((ch, x) => {
    const c = pal[ch]
    if (c && ch !== '.') {
      g.fillStyle = c
      g.fillRect(x, y, 1, 1)
    }
  }))
}

export interface ChristmasSceneInfo {
  garland: { x: number, y: number }[]
}

interface Flake {
  x: number
  y: number
  v: number
  p: number
  s: number
  a: number
}

interface Tree {
  breite: (y: number) => number
  top: number
  h: number
}

// Dorf-Szene 320×180: Hütte mit Kranz, Lichterkette, Baum, Geschenke, ab und zu eine Lore. `frame(t)` zeichnet Zeit t (s).
export function makeChristmasScene(cv: HTMLCanvasElement, seed = 11): { frame: (t: number) => void, info: ChristmasSceneInfo } {
  const W = SCENE_W
  const H = SCENE_H
  cv.width = W
  cv.height = H
  const g = ctx2d(cv)
  const bg = layer(W, H)
  const b = ctx2d(bg)
  const R = rng(seed)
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
  const gy = 142

  function fichte(ctx: CanvasRenderingContext2D, cx: number, by: number, h: number, cols: [string, string], snow: string): Tree {
    const tiers = Math.max(3, Math.round(h / 9))
    const tw = h * 0.34
    const trunk = Math.max(2, Math.round(h * 0.08))
    const breite = (y: number) => {
      const t = y / (h - trunk)
      const tier = Math.min(tiers - 1, Math.floor(t * tiers))
      const tt = t * tiers - tier
      const base = (tier + 1) / tiers
      return Math.max(1, Math.round(tw * (base * 0.55 + tt * base * 0.45)))
    }
    for (let y = 0; y < h - trunk; y++) {
      const half = breite(y)
      const t = y / (h - trunk)
      const tt = t * tiers - Math.floor(t * tiers)
      const top = by - h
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
    return { breite, top: by - h, h: h - trunk }
  }

  // Himmel
  const bands = ['#06121a', '#08171d', '#0b1f24', '#0f2a2b', '#143633', '#1b4439']
  bands.forEach((c, i) => P(c, 0, i * 20, W, 20))
  for (let i = 1; i < bands.length; i++) {
    const y = i * 20
    for (let x = 0; x < W; x++) {
      if (x % 2 === 0) P(bands[i]!, x, y - 1)
      if (x % 4 === 0) P(bands[i]!, x, y - 2)
    }
  }
  const stars: { x: number, y: number, t: number, big: boolean }[] = []
  for (let i = 0; i < 64; i++) {
    const s = { x: (R() * W) | 0, y: (R() * 86) | 0, t: R() * 6.28, big: R() < 0.14 }
    stars.push(s)
    P('#cfe6dc', s.x, s.y, 1, 1, 0.35 + R() * 0.5)
  }
  for (let y = -24; y <= 24; y++) {
    for (let x = -24; x <= 24; x++) {
      const d = x * x + y * y
      if (d > 100 && d <= 560) P('#f3edcf', 262 + x, 30 + y, 1, 1, 0.022)
    }
  }
  for (let y = -12; y <= 12; y++) {
    for (let x = -12; x <= 12; x++) {
      const d = x * x + y * y
      const d2 = (x - 5) * (x - 5) + (y + 2) * (y + 2)
      if (d <= 100 && d2 > 81) P('#f3edcf', 262 + x, 30 + y)
    }
  }
  // Hügel
  const ridge = (x: number) => 100 + 7 * Math.sin(x * 0.028 + 1) + 4 * Math.sin(x * 0.07) + (x < 140 ? (140 - x) * 0.04 : 0)
  for (let x = 0; x < W; x++) {
    const y = Math.round(ridge(x))
    P('#16403a', x, y, 1, H - y)
    P('#35665f', x, y, 1, 1)
  }
  for (let x = 2; x < W; x += 6 + R() * 7) {
    const h = (14 + R() * 14) | 0
    fichte(b, x | 0, Math.round(ridge(x)) + 2, h, ['#0c2824', '#12332e'], '#35665f')
  }
  for (let x = 0; x < W; x++) {
    const y0 = Math.round(ridge(x)) + 2
    for (const [a, c, col] of [[0, 118, '#244d48'], [118, 130, '#33605a'], [130, gy, '#4b7b77']] as const) {
      const s = Math.max(y0, a)
      const e = Math.min(c, gy)
      if (e > s) P(col, x, s, 1, e - s)
    }
  }
  P('#9db4b5', 0, gy, W, H - gy)
  P('#b4c7c6', 0, gy + 3, W, H - gy - 3)
  P('#c9d9d6', 0, gy + 13, W, H - gy - 13)
  for (let x = 0; x < W; x++) {
    const y = 174 + Math.round(1.6 * Math.sin(x * 0.05))
    P('#e2ece8', x, y, 1, H - y)
    P('#f3f8f5', x, y, 1, 1)
  }
  // Lichtpfützen
  const pfuetze = (cx: number, cy: number, rx: number, ry: number) => {
    for (let k = 0; k < 3; k++) {
      const sc = 1 - k * 0.25
      for (let dy = -ry * sc; dy <= ry * sc; dy++) {
        const hw = rx * sc * Math.sqrt(Math.max(0, 1 - (dy / (ry * sc)) ** 2))
        P('#ffb650', cx - hw, cy + dy, hw * 2, 1, 0.07)
      }
    }
  }
  for (const a of [[74, 148, 20, 5], [57, 147, 9, 3], [93, 147, 9, 3], [124, 146, 15, 4], [164, 146, 15, 4], [224, 150, 44, 6]] as const) pfuetze(a[0], a[1], a[2], a[3])
  // Gleis
  P('#a5b0b6', 0, 165, W, 1)
  P('#6b757c', 0, 166, W, 1)
  for (let x = 2; x < W; x += 10) P('#4a2c1c', x, 167, 4, 2)
  // Hütte
  const cx0 = 44
  const cw = 60
  const wt = 118
  P('#4a2c1c', cx0, wt, cw, gy - wt)
  for (let y = wt + 2; y < gy; y += 3) P('#2e180d', cx0, y, cw, 1)
  for (let y = wt; y < gy; y += 3) {
    P('#6b4027', cx0 - 1, y, 2, 2)
    P('#6b4027', cx0 + cw - 1, y, 2, 2)
  }
  for (let i = 0; i <= 21; i++) {
    const h = Math.round(i * 1.75)
    P('#8fa6a6', 74 - h, 97 + i, h * 2 + 1, 1)
  }
  for (let i = 0; i <= 19; i++) {
    const h = Math.round(i * 1.75)
    P('#d5e2de', 74 - h + 1, 97 + i, Math.max(1, h * 2 - 1), 1)
  }
  P('#3a2113', 37, 118, 75, 1)
  for (let x = 40; x < 108; x += 4 + ((R() * 3) | 0)) P('#e8f1f0', x, 119, 1, 2 + ((R() * 3) | 0))
  P('#3d2b26', 90, 96, 7, 13)
  P('#d5e2de', 89, 94, 9, 2)
  P('#2d1809', 70, 130, 9, 12)
  P('#ffb650', 77, 136, 1, 1)
  // Kranz
  P('#2a8a64', 72, 132, 5, 5)
  P('#2d1809', 73, 133, 3, 3)
  P('#ff4a38', 72, 132, 1, 1)
  P('#ff4a38', 76, 136, 1, 1)
  P('#ff4a38', 74, 131, 1, 1)
  for (const [x, y] of [[51, 124], [88, 124]] as const) {
    P('#2a1608', x - 1, y - 1, 11, 9)
    P('#d5e2de', x - 2, y + 8, 13, 1)
  }
  // Laternen
  for (const x of [124, 164]) {
    P('#2a1608', x, 122, 2, 20)
    P('#2a1608', x - 2, 114, 6, 8)
    P('#d5e2de', x - 3, 112, 8, 2)
    P('#d5e2de', x - 2, 141, 6, 2)
  }
  // Girlande
  const kette = [[108, 118, 124, 115, 2], [124, 115, 164, 115, 6], [164, 115, 200, 128, 5]] as const
  const girl: { x: number, y: number, i: number }[] = []
  for (const [x1, y1, x2, y2, sag] of kette) {
    const n = Math.round(Math.hypot(x2 - x1, y2 - y1))
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const x = x1 + (x2 - x1) * t
      const y = y1 + (y2 - y1) * t + sag * 4 * t * (1 - t)
      P('#150b05', x, y)
      if (i % 6 === 3) girl.push({ x: Math.round(x), y: Math.round(y) + 1, i: girl.length })
    }
  }
  // Baum
  const tx = 224
  const ty = 146
  const th = 94
  const baum = fichte(b, tx, ty, th, ['#0f4a38', '#1a6a50'], '#dbe8e3')
  const lampen: { x: number, y: number, c: number, i: number }[] = []
  for (let k = 0; k < 26; k++) {
    const y = baum.top + 8 + ((k + 1) / 27) * (baum.h - 14)
    const w = baum.breite(y - baum.top)
    lampen.push({ x: Math.round(tx + Math.sin(k * 1.15) * w * 0.8), y: Math.round(y), c: k % 3, i: k })
  }
  P('#ffb650', tx - 1, baum.top - 7, 3, 7)
  P('#ffb650', tx - 4, baum.top - 4, 9, 3)
  P('#ffe3a0', tx - 1, baum.top - 5, 3, 3)
  for (const [x, w, h, c, r] of [[203, 9, 7, '#ff4a38', '#ffe3a0'], [213, 7, 5, '#eceee4', '#ff4a38'], [236, 10, 8, '#ffb650', '#ff4a38'], [247, 7, 5, '#2a8a64', '#ffe3a0']] as const) {
    P(c, x, 147 - h, w, h)
    P(r, x + ((w / 2) | 0), 147 - h, 1, h)
    P(r, x, 147 - ((h / 2) | 0) - 1, w, 1)
  }

  const snow: Flake[] = []
  const S = rng(3)
  for (let i = 0; i < 90; i++) snow.push({ x: S() * W, y: S() * H, v: 6 + S() * 14, p: S() * 6.28, s: S() < 0.2 ? 2 : 1, a: 0.4 + S() * 0.5 })

  const farben = [['#ff4a38', '#6e1b16'], ['#ffb650', '#6b4818'], ['#fff1c4', '#5d5640']] as const

  function frame(t: number) {
    g.drawImage(bg, 0, 0)
    for (const s of stars) if (s.big) D('#ffffff', s.x, s.y, 1, 1, 0.5 + 0.5 * Math.sin(t * 2 + s.t))
    const fl = 0.5 + 0.5 * Math.sin(t * 5) * Math.sin(t * 3.1)
    for (const [x, y] of [[51, 124], [88, 124]] as const) {
      D('#ffb650', x, y, 9, 7)
      D('#ffd98a', x, y, 9, 7, 0.3 + 0.2 * fl)
      D('#2a1608', x + 4, y, 1, 7)
      D('#2a1608', x, y + 3, 9, 1)
    }
    for (const x of [124, 164]) {
      D('#ffb650', x - 1, 115, 4, 6)
      D('#ffd98a', x - 1, 115, 4, 6, 0.25 + 0.2 * fl)
      D('#ffb650', x - 5, 111, 12, 14, 0.09)
    }
    for (let i = 0; i < 7; i++) {
      const ph = (t * 0.22 + i / 7) % 1
      const y = 93 - ph * 34
      const x = 93 + Math.sin(ph * 6 + i) * 3 + ph * 8
      const s = 2 + ((ph * 4) | 0)
      D('#b7c7c7', x, y, s, s, 0.5 * (1 - ph))
    }
    const puls = 0.5 + 0.5 * Math.sin(t * 2.4)
    D('#ffe3a0', tx - 2, baum.top - 6, 5, 5, 0.4 + 0.4 * puls)
    D('#ffb650', tx - 5, baum.top - 9, 11, 11, 0.1 + 0.12 * puls)
    for (const L of lampen) {
      const an = (Math.floor(t * 3) + L.i) % 4 !== 0
      const c = farben[L.c]![an ? 0 : 1]
      D(c, L.x, L.y, 2, 2)
      if (an) D(farben[L.c]![0], L.x - 1, L.y - 1, 4, 4, 0.22)
    }
    for (const L of girl) {
      const an = (Math.floor(t * 2.4) + L.i) % 3 !== 0
      const c = farben[L.i % 3]![an ? 0 : 1]
      D(c, L.x, L.y, 2, 2)
      if (an) D(farben[L.i % 3]![0], L.x - 1, L.y - 1, 4, 4, 0.22)
    }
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
    for (const f of snow) {
      const y = (f.y + t * f.v) % H
      const x = (f.x + Math.sin(y * 0.05 + f.p) * 3 + W) % W
      D('#eef6f3', x, y, f.s, f.s, f.a)
    }
  }

  return { frame, info: { garland: girl.map((p) => ({ x: p.x, y: p.y })) } }
}

interface Rocket {
  x: number
  y: number
  vy: number
  ziel: number
  c: string
}
interface Spark {
  x: number
  y: number
  vx: number
  vy: number
  l: number
  c: string
}

const FW_W = 320
const FW_H = 120
const FW_COLORS = ['#ff4a38', '#ffb650', '#ffe3a0', '#eceee4', '#2fd29a']

// Silvester-Feuerwerk über den Tannen. `shoot(x)` schickt eine Rakete (x in 0…1), `still()` zeichnet ein Standbild.
export function makeFireworks(cv: HTMLCanvasElement): { frame: (t: number) => void, shoot: (xFrac: number) => void, still: () => void } {
  cv.width = FW_W
  cv.height = FW_H
  const g = ctx2d(cv)
  const rockets: Rocket[] = []
  const sparks: Spark[] = []
  let last = 0
  let auto = 0

  function silhouette() {
    g.fillStyle = '#0a1c22'
    for (const [x, h] of [[10, 38], [40, 26], [70, 34], [250, 30], [290, 40], [308, 24]] as const) {
      for (let y = 0; y < h; y++) {
        const w = Math.round(1 + y * 0.28)
        g.fillRect(x - w, FW_H - 12 - h + y, w * 2 + 1, 1)
      }
    }
    g.fillRect(0, FW_H - 12, FW_W, 12)
    g.fillStyle = '#0f2a2b'
    g.fillRect(100, FW_H - 34, 40, 22)
    g.beginPath()
    g.moveTo(94, FW_H - 34)
    g.lineTo(120, FW_H - 52)
    g.lineTo(146, FW_H - 34)
    g.fill()
    g.fillStyle = '#ffb650'
    g.fillRect(108, FW_H - 28, 6, 5)
    g.fillRect(124, FW_H - 28, 6, 5)
  }

  function burst(x: number, y: number, c: string, n = 44) {
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2
      const v = 18 + Math.random() * 26
      sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, l: 1, c })
    }
  }

  function shoot(xFrac: number) {
    rockets.push({
      x: Math.max(8, Math.min(FW_W - 8, xFrac * FW_W)),
      y: FW_H - 14,
      vy: -(62 + Math.random() * 26),
      ziel: 18 + Math.random() * 46,
      c: FW_COLORS[(Math.random() * FW_COLORS.length) | 0]!,
    })
  }

  function frame(t: number) {
    const dt = Math.min(0.1, t - last || 0.07)
    last = t
    g.fillStyle = 'rgba(6,18,26,.3)'
    g.fillRect(0, 0, FW_W, FW_H)
    if (t > auto) {
      shoot((40 + Math.random() * (FW_W - 80)) / FW_W)
      auto = t + 1.2 + Math.random() * 1.2
    }
    for (let i = rockets.length - 1; i >= 0; i--) {
      const r = rockets[i]!
      r.y += r.vy * dt
      g.fillStyle = '#ffe3a0'
      g.fillRect(r.x | 0, r.y | 0, 1, 2)
      if (r.y < r.ziel) {
        burst(r.x, r.y, r.c)
        rockets.splice(i, 1)
      }
    }
    for (let i = sparks.length - 1; i >= 0; i--) {
      const p = sparks[i]!
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 22 * dt
      p.l -= dt * 0.7
      if (p.l <= 0) {
        sparks.splice(i, 1)
        continue
      }
      g.globalAlpha = p.l
      g.fillStyle = p.c
      g.fillRect(p.x | 0, p.y | 0, 2, 2)
      g.globalAlpha = 1
    }
    silhouette()
  }

  function still() {
    g.fillStyle = '#06121a'
    g.fillRect(0, 0, FW_W, FW_H)
    const R = rng(7)
    for (const [x, y, c] of [[70, 40, 0], [160, 28, 1], [250, 46, 2]] as const) {
      for (let k = 0; k < 36; k++) {
        const a = (k / 36) * Math.PI * 2
        const v = 8 + R() * 14
        g.fillStyle = FW_COLORS[c]!
        g.globalAlpha = 0.9
        g.fillRect((x + Math.cos(a) * v) | 0, (y + Math.sin(a) * v) | 0, 2, 2)
      }
    }
    g.globalAlpha = 1
    silhouette()
  }

  return { frame, shoot, still }
}
