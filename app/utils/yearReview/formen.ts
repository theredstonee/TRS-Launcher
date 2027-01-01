import type { Kalender } from './daten'

export const N = 400
export const A = 1.14

export interface Lampe {
  x: number
  y: number
  z: number
  s: number
  l: number
  k?: number
  j?: number
  q?: number
  st?: number
  kopf?: number
  c?: [number, number, number]
  v?: number
  w?: number
  rz?: number
}

const ZIFFERN: Record<string, string> = {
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

/** Fester Zufall je Lampe und Kanal, damit Szenen gleich aussehen. */
export function zuf(i: number, k: number): number {
  return zufTab[(i * 6 + k) % zufTab.length]!
}

export function streu(i: number, r = 26): Lampe {
  return { x: (zuf(i, 0) - 0.5) * r * 2.4, y: (zuf(i, 1) - 0.35) * r * 1.1, z: -8 - zuf(i, 2) * r, s: 0.35 + zuf(i, 3) * 0.5, l: 0 }
}

function ausgeblendet(i: number): Lampe {
  return { x: (zuf(i, 0) - 0.5) * 40, y: -4, z: (zuf(i, 1) - 0.5) * 40, s: 0, l: 0 }
}

/** Auf N Lampen auffüllen; übrige Plätze stehen im Dunkeln. */
function fuell(liste: Lampe[], r = 34): Lampe[] {
  const out: Lampe[] = []
  for (let i = 0; i < N; i++) out.push(i < liste.length ? liste[i]! : streu(i, r))
  return out
}

/** Zahl als 5×7-Pixel-Schrift. */
export function ziffern(text: string): Lampe[] {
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

/** Kalender: Spalten sind Wochen, ab 27 Wochen zweite Reihe. Lampe i = Zelle i. */
export function kalenderForm(kal: Kalender): Lampe[] {
  const spalten = Math.min(kal.wochen, 27)
  const liste = kal.zellen.map((z, i) => {
    const reihe = Math.floor(z.woche / 27)
    const spalte = z.woche % 27
    return {
      x: (spalte - (spalten - 1) / 2) * A,
      y: (7.6 - z.wt) * A - reihe * 9.4 * A + (kal.wochen > 27 ? 4.7 * A : 0),
      z: 0,
      s: 1,
      l: z.seconds > 0 ? 0.16 + 0.84 * Math.min(1, z.seconds / 36000) : 0,
      k: reihe,
      j: i,
      v: spalte * 0.11,
    }
  })
  return fuell(liste)
}

/** Kalender als Boden, Lampe i = Zelle i. */
export function bodenForm(kal: Kalender): Lampe[] {
  return fuell(kal.zellen.map((z, i) => ({ x: (z.woche - kal.wochen / 2) * 1.5, y: 0.5, z: (z.wt - 3) * 1.5, s: 1, l: 0, j: i })))
}

/** Monatssäulen, Höhe nach Spielzeit. */
export function monatForm(monate: { monat: number; seconds: number }[]): Lampe[] {
  const hoechst = Math.max(1, ...monate.map((m) => m.seconds))
  const liste: Lampe[] = []
  monate.forEach((m, k) => {
    const n = Math.max(1, Math.round((m.seconds / hoechst) * 36))
    const x = (k - (monate.length - 1) / 2) * 3.2
    for (let j = 0; j < n; j++) {
      liste.push({ x: x + ((j % 2) - 0.5) * A, y: 0.5 + Math.floor(j / 4) * A, z: ((j >> 1) & 1) * A - A / 2, s: 1, l: m.seconds === hoechst ? 1 : 0.42, k, j })
    }
  })
  return fuell(liste)
}

/** Instanz-Türme nebeneinander, höchstens acht. */
export function turmForm(instanzen: { seconds: number }[]): Lampe[] {
  const hoechst = Math.max(1, ...instanzen.map((i) => i.seconds))
  const liste: Lampe[] = []
  instanzen.forEach((inst, k) => {
    const n = Math.max(2, Math.round((inst.seconds / hoechst) * 40))
    const x = (k - (instanzen.length - 1) / 2) * 5.2
    for (let j = 0; j < n; j++) {
      const p = j % 4
      liste.push({ x: x + ((p % 2) - 0.5) * A, y: 0.5 + Math.floor(j / 4) * A, z: (Math.floor(p / 2) - 0.5) * A, s: 1, l: k === 0 ? 0.85 : 0.4, k, j })
    }
  })
  return fuell(liste)
}

/** Wochentage als Säulen, Montag links. */
export function wocheForm(tage: number[]): Lampe[] {
  const hoechst = Math.max(1, ...tage)
  const liste: Lampe[] = []
  tage.forEach((s, k) => {
    const n = Math.round((s / hoechst) * 12)
    for (let j = 0; j < n; j++) liste.push({ x: (k - 3) * 3.1 + ((j % 2) - 0.5) * A, y: 0.5 + Math.floor(j / 2) * A, z: 0, s: 1, l: k > 4 ? 1 : 0.4, k, j })
  })
  return Array.from({ length: N }, (_, i) => liste[i] ?? ausgeblendet(i))
}

/** Stundenring: 24 Säulen, Höhe nach Spielzeit. */
export function uhrForm(stunden: number[]): Lampe[] {
  const m = Math.max(1, ...stunden)
  const liste: Lampe[] = []
  stunden.forEach((h, i) => {
    const n = Math.max(1, Math.round((h / m) * 9))
    const w = -Math.PI / 2 + (i / 24) * Math.PI * 2
    for (let j = 0; j < n; j++) {
      liste.push({ x: Math.cos(w) * 7.4, y: 0.5 + j * A, z: Math.sin(w) * 7.4, s: 1, l: h === m ? 1 : 0.25 + (0.5 * h) / m, w: -w, st: i })
    }
  })
  return fuell(liste)
}

/** Server als Ring, Bögen nach Spielzeit. */
export function serverForm(server: { seconds: number }[]): Lampe[] {
  const gesamt = server.reduce((a, s) => a + s.seconds, 0) || 1
  const liste: Lampe[] = []
  for (const [n, r] of [
    [38, 7],
    [44, 8.15],
  ] as const) {
    for (let j = 0; j < n; j++) {
      const q = j / n
      let k = 0
      let a = 0
      while (k < server.length - 1 && q >= (a + server[k]!.seconds) / gesamt) a += server[k++]!.seconds
      const w = Math.PI / 2 - q * 6.2832
      liste.push({ x: Math.cos(w) * r, y: 9.2 + Math.sin(w) * r, z: 0, s: 0.94, l: [0.95, 0.5, 0.36, 0.26][Math.min(k, 3)]!, q, k, w })
    }
  }
  return fuell(liste)
}

/** Freunde: 8×8-Köpfe in Dreier-Reihen. */
export function freundeForm(farben: [number, number, number][][]): Lampe[] {
  const liste: Lampe[] = []
  farben.forEach((kopf, k) => {
    const hx = (k % 3) * 11.5 - 11.5
    const hy = k < 3 ? 11.6 : 0
    for (let j = 0; j < 64; j++) {
      liste.push({ x: hx + ((j % 8) - 3.5), y: hy + 8.5 - Math.floor(j / 8), z: 0, s: 0.97, l: 0, kopf: k, c: kopf[j], v: k * 0.9 + Math.floor(j / 8) * 0.035 })
    }
  })
  return fuell(liste, 34)
}

/** Nacht: eine Lampe als Sonne in der Mitte (Lampe 0). */
export function nachtForm(): Lampe[] {
  return Array.from({ length: N }, (_, i) => (i === 0 ? { x: 0, y: 0.5, z: 0, s: 1, l: 1 } : ausgeblendet(i)))
}

/** Sitzungen als gleichmäßiges Feld. */
export function sitzungForm(sitzungen: number): Lampe[] {
  const n = Math.min(N, Math.max(1, Math.round(Math.sqrt(sitzungen) * 4)))
  return Array.from({ length: N }, (_, i) => (i < n ? { x: ((i % 10) - 4.5) * A, y: 0.5 + Math.floor(i / 10) * A, z: 0, s: 1, l: 1 } : ausgeblendet(i)))
}
