import type { Kalender } from './kalender'
import type { Farbe } from './kopf'

export const N = 400
export const A = 1.14

export interface Lampe {
  x: number
  y: number
  z: number
  s: number
  l: number
  danach?: number
  k?: number
  j?: number
  q?: number
  st?: number
  kopf?: number
  kx?: number
  c?: Farbe
  v?: number
  w?: number
  rz?: number
}

export const ZIFFERN: Record<string, string> = {
  '0': '01110100011000110001100011000101110',
  '1': '00100011000010000100001000010001110',
  '2': '01110100010000100110010001000011111',
  '3': '11110000010000101110000010000111110',
  '4': '00010001100101010010111110001000010',
  '5': '11111100001111000001000011000101110',
  '6': '01110100001000011110100011000101110',
  '7': '11111000010001000100010000100001000',
  '8': '01110100011000101110100011000101110',
  '9': '01110100011000101111000010000101110',
}

const zufTab = (() => {
  const r: number[] = []
  let s = 7
  for (let i = 0; i < N * 6; i++) {
    s = (s * 16807) % 2147483647
    r.push(s / 2147483647)
  }
  return r
})()

export function zuf(i: number, k: number): number {
  return zufTab[(i * 6 + k) % zufTab.length]!
}

export function streu(i: number, r = 26): Lampe {
  return { x: (zuf(i, 0) - 0.5) * r * 2.4, y: (zuf(i, 1) - 0.35) * r * 1.1, z: -8 - zuf(i, 2) * r, s: 0.35 + zuf(i, 3) * 0.5, l: 0 }
}

function ausgeblendet(i: number): Lampe {
  return { x: (zuf(i, 0) - 0.5) * 40, y: -4, z: (zuf(i, 1) - 0.5) * 40, s: 0, l: 0 }
}

function fuell(liste: Lampe[], r = 34): Lampe[] {
  const out: Lampe[] = []
  for (let i = 0; i < N; i++) out.push(i < liste.length ? liste[i]! : streu(i, r))
  return out
}

export function zahlForm(n: number): Lampe[] {
  const text = String(Math.min(Math.round(n), 999_999))
  const c: [number, number][] = []
  const breite = text.length * 6 - 2
  ;[...text].forEach((q, n) => {
    const glyph = ZIFFERN[q]
    if (!glyph) return
    ;[...glyph].forEach((v, i) => {
      if (v === '1') c.push([(n * 6 + (i % 5) - breite / 2) * A, (7 - Math.floor(i / 5)) * A])
    })
  })
  return Array.from({ length: N }, (_, i) => (i < c.length ? { x: c[i]![0], y: c[i]![1], z: 0, s: 1, l: 1 } : streu(i)))
}

export function keimForm(): Lampe[] {
  return Array.from({ length: N }, (_, i) => (i === 0 ? { x: 0, y: 2.6, z: 0, s: 1, l: 0.5 } : { ...streu(i), x: (zuf(i, 0) - 0.5) * 30, y: (zuf(i, 1) - 0.35) * 12, z: -8 - zuf(i, 2) * 30 }))
}

export function kalenderForm(kal: Kalender): Lampe[] {
  const proReihe = 27
  const spalten = Math.min(kal.wochen, proReihe)
  return fuell(kal.zellen.map((z, i) => {
    const reihe = Math.floor(z.woche / proReihe)
    const spalte = z.woche % proReihe
    return {
      x: (spalte - (spalten - 1) / 2) * A,
      y: (7.6 - z.wt) * A - reihe * 9.4 * A + (kal.wochen > proReihe ? 4.7 * A : 0),
      z: 0,
      s: 1,
      l: z.n > 0 ? 0.22 + 0.78 * Math.sqrt(z.n / kal.hoechst) : 0,
      k: reihe,
      j: i,
      v: spalte * (spalten > 18 ? 0.11 : 0.2),
    }
  }))
}

function ziffernMuster(text: string): Set<string> {
  const an = new Set<string>()
  ;[...text].forEach((q, n) => [...(ZIFFERN[q] ?? '')].forEach((v, i) => {
    if (v === '1') an.add(`${n * 6 + (i % 5)}:${Math.floor(i / 5)}`)
  }))
  return an
}

export function jahresForm(jahr: number): Lampe[] {
  const alt = ziffernMuster(String(jahr))
  const neu = ziffernMuster(String(jahr + 1))
  const liste: Lampe[] = []
  for (let x = -1; x <= 23; x++) {
    for (let y = -1; y <= 7; y++) {
      const ort = `${x}:${y}`
      liste.push({ x: (x - 11) * A, y: (7.6 - y) * A, z: 0, s: 1, l: alt.has(ort) ? 1 : 0, danach: neu.has(ort) ? 1 : 0, v: (x + 1) * 0.045 })
    }
  }
  return fuell(liste)
}

export function bodenForm(kal: Kalender): Lampe[] {
  return fuell(kal.zellen.map((z, i) => ({ x: (z.woche - (kal.wochen - 1) / 2) * 1.5, y: 0.5, z: (z.wt - 3) * 1.5, s: 1, l: 0, j: i })))
}

export function balkenForm(werte: number[]): Lampe[] {
  const hoechst = Math.max(1, ...werte)
  const liste: Lampe[] = []
  werte.forEach((n, k) => {
    const x = (k - (werte.length - 1) / 2) * 3.8
    for (let j = 0; j < Math.max(1, Math.round((n / hoechst) * 32)); j++) {
      liste.push({ x: x + ((j % 2) - 0.5) * A, y: 0.5 + Math.floor(j / 4) * A, z: ((j >> 1) & 1) * A - A / 2, s: 1, l: n === hoechst ? 1 : 0.42, k, j })
    }
  })
  return fuell(liste)
}

export function turmForm(werte: number[]): Lampe[] {
  const hoechst = Math.max(1, ...werte)
  const liste: Lampe[] = []
  werte.forEach((n, k) => {
    const x = (k - (werte.length - 1) / 2) * 5.4
    for (let j = 0; j < Math.max(2, Math.round((n / hoechst) * 40)); j++) {
      const p = j % 4
      liste.push({ x: x + ((p % 2) - 0.5) * A, y: 0.5 + Math.floor(j / 4) * A, z: (Math.floor(p / 2) - 0.5) * A, s: 1, l: k === 0 ? 0.85 : 0.4, k, j })
    }
  })
  return fuell(liste)
}

export function wocheForm(tage: number[]): Lampe[] {
  const hoechst = Math.max(1, ...tage)
  const liste: Lampe[] = []
  tage.forEach((n, k) => {
    for (let j = 0; j < Math.max(1, Math.round((n / hoechst) * 12)); j++) {
      liste.push({ x: (k - 3) * 3.1 + ((j % 2) - 0.5) * A, y: 0.5 + Math.floor(j / 2) * A, z: 0, s: 1, l: n === hoechst ? 1 : 0.4, k, j })
    }
  })
  return Array.from({ length: N }, (_, i) => liste[i] ?? ausgeblendet(i))
}

export function uhrForm(stunden: number[]): Lampe[] {
  const m = Math.max(1, ...stunden)
  const liste: Lampe[] = []
  stunden.forEach((h, i) => {
    const w = -Math.PI / 2 + (i / 24) * Math.PI * 2
    for (let j = 0; j < Math.max(1, Math.round((h / m) * 9)); j++) {
      liste.push({ x: Math.cos(w) * 7.4, y: 0.5 + j * A, z: Math.sin(w) * 7.4, s: 1, l: h === m ? 1 : 0.25 + (0.5 * h) / m, w: -w, st: i })
    }
  })
  return fuell(liste)
}

export function ringForm(anzahl: number[]): Lampe[] {
  const summe = anzahl.reduce((a, n) => a + n, 0) || 1
  const werte = anzahl.map((n) => Math.max(n / summe, 0.06))
  const gesamt = werte.reduce((a, n) => a + n, 0)
  const liste: Lampe[] = []
  for (const [n, r] of [[38, 7], [44, 8.15]] as const) {
    for (let j = 0; j < n; j++) {
      const q = j / n
      let k = 0
      let a = 0
      while (k < werte.length - 1 && q >= (a + werte[k]!) / gesamt) a += werte[k++]!
      const w = Math.PI / 2 - q * 6.2832
      liste.push({ x: Math.cos(w) * r, y: 9.2 + Math.sin(w) * r, z: 0, s: 0.94, l: [0.95, 0.5, 0.36, 0.26][Math.min(k, 3)]!, q, k, rz: w })
    }
  }
  return fuell(liste)
}

export function koepfeForm(farben: Farbe[][]): Lampe[] {
  const oben = farben.length > 3 ? Math.ceil(farben.length / 2) : farben.length
  const liste: Lampe[] = []
  farben.forEach((kopf, k) => {
    const unten = k >= oben
    const inReihe = unten ? farben.length - oben : oben
    const kx = ((unten ? k - oben : k) - (inReihe - 1) / 2) * 11.5
    const hy = farben.length > oben && !unten ? 11.6 : 0
    for (let j = 0; j < 64; j++) {
      liste.push({ x: kx + ((j % 8) - 3.5), y: hy + 8.5 - Math.floor(j / 8), z: 0, s: 0.97, l: 0, kopf: k, kx, c: kopf[j], v: k * 0.3 + Math.floor(j / 8) * 0.035 })
    }
  })
  return fuell(liste, 34)
}

export function nachtForm(): Lampe[] {
  return Array.from({ length: N }, (_, i) => (i === 0 ? { x: 0, y: 0.5, z: 0, s: 1, l: 1 } : ausgeblendet(i)))
}
