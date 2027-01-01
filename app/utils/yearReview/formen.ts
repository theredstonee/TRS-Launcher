import { tagNummer, wochentag, type Kalender } from './daten'
import type { SzenenArt } from './plan'
import type { YearReview } from './schema'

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
  w?: number
  kopf?: number
  c?: [number, number, number]
  v?: number
}

export interface FormKontext {
  daten: YearReview
  kal: Kalender
  kopfFarben: [number, number, number][][]
  serieTage: Set<string>
  sturzIndex: number[]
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

/** Deterministischer Zufall je Lampe und Kanal. */
export function zuf(i: number, k: number): number {
  return zufTab[(i * 6 + k) % zufTab.length]
}

export function streu(i: number, r = 26): Lampe {
  return { x: (zuf(i, 0) - 0.5) * r * 2.4, y: (zuf(i, 1) - 0.35) * r * 1.1, z: -8 - zuf(i, 2) * r, s: 0.35 + zuf(i, 3) * 0.5, l: 0 }
}

function fuell(liste: Lampe[], r = 34): Lampe[] {
  const out: Lampe[] = []
  for (let i = 0; i < N; i++) out.push(i < liste.length ? liste[i] : streu(i, r))
  return out
}

function ausgeblendet(i: number): Lampe {
  return { x: (zuf(i, 0) - 0.5) * 40, y: -4, z: (zuf(i, 1) - 0.5) * 40, s: 0, l: 0 }
}

/** Zahl als 5×7-Pixel-Schrift, höchstens N Lampen. */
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
  return Array.from({ length: N }, (_, i) => (i < c.length ? { x: c[i][0], y: c[i][1], z: 0, s: 1, l: 1 } : streu(i)))
}

/** Kalender: Spalten = Wochen, je zwei Halbjahres-Reihen ab 27 Wochen. */
export function kalenderForm(kal: Kalender): Lampe[] {
  const spalten = Math.min(kal.wochen, 27)
  const reihe = (w: number) => Math.floor(w / 27)
  const liste = kal.zellen.map((z, i) => {
    const row = reihe(z.woche)
    const col = z.woche % 27
    return {
      x: (col - (spalten - 1) / 2) * A,
      y: (7.6 - z.wt) * A - row * 9.4 * A + (kal.wochen > 27 ? 4.7 * A : 0),
      z: 0,
      s: 1,
      l: z.seconds > 0 ? 0.16 + 0.84 * Math.min(1, z.seconds / 36000) : 0,
      k: row,
      j: i,
    } as Lampe
  })
  return fuell(liste)
}

/** Kalender als Boden für die Serie. */
export function bodenForm(kal: Kalender): Lampe[] {
  return fuell(
    kal.zellen.map((z, i) => ({ x: (z.woche - kal.wochen / 2) * 1.5, y: 0.5, z: (z.wt - 3) * 1.5, s: 1, l: 0, j: i })),
  )
}

/** Monatssäulen. */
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

/** Instanz-Türme, bis zu acht nebeneinander. */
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
      while (k < server.length - 1 && q >= (a + server[k].seconds) / gesamt) a += server[k++].seconds
      const w = Math.PI / 2 - q * 6.2832
      liste.push({ x: Math.cos(w) * r, y: 9.2 + Math.sin(w) * r, z: 0, s: 0.94, l: [0.95, 0.5, 0.36, 0.26][Math.min(k, 3)], q, k, w })
    }
  }
  return fuell(liste)
}

/** Freunde: Köpfe in Dreier-Reihen, 8×8 Pixel je Kopf. */
export function freundeForm(farben: [number, number, number][][]): Lampe[] {
  const liste: Lampe[] = []
  farben.forEach((kopf, k) => {
    const hx = (k % 3) * 11.5 - 11.5
    const hy = k < 3 ? 11.6 : 0
    for (let j = 0; j < 64; j++) {
      liste.push({
        x: hx + ((j % 8) - 3.5),
        y: hy + 8.5 - Math.floor(j / 8),
        z: 0,
        s: 0.97,
        l: 0,
        kopf: k,
        c: kopf[j],
        v: k * 0.9 + Math.floor(j / 8) * 0.035,
      })
    }
  })
  return fuell(liste, 34)
}

/** Nacht: eine Lampe als Sonne in der Mitte. */
export function nachtForm(): Lampe[] {
  return Array.from({ length: N }, (_, i) => (i === 0 ? { x: 0, y: 0.5, z: 0, s: 1, l: 1 } : ausgeblendet(i)))
}

/** Sitzungen: einzelne Lampen je Sitzung, gleichmäßig verteilt. */
export function sitzungForm(sitzungen: number): Lampe[] {
  const n = Math.min(N, Math.max(1, Math.round(Math.sqrt(sitzungen) * 4)))
  return Array.from({ length: N }, (_, i) =>
    i < n ? { x: ((i % 10) - 4.5) * A, y: 0.5 + Math.floor(i / 10) * A, z: 0, s: 1, l: 1 } : ausgeblendet(i),
  )
}

/** Zahl in der Mitte, fällt weg und zurück. */
export function zahlForm(text: string): Lampe[] {
  return ziffern(text)
}

/** Absturz-Blöcke: Kalender, einige Zellen fallen. */
export function sturzForm(kal: Kalender): Lampe[] {
  return kalenderForm(kal)
}

/** Schritt-Plan: Kopf-Zuordnung aus Freunde-Daten. */
export function kopfFarbenAus(hex: string): [number, number, number][] {
  const farben: [number, number, number][] = []
  for (let j = 0; j < 64; j++) {
    const s = hex.slice(j * 6, j * 6 + 6)
    farben.push([0, 2, 4].map((o) => parseInt(s.slice(o, o + 2) || '00', 16) / 255) as [number, number, number])
  }
  return farben
}

export function wochentagSerie(kal: Kalender, serieTage: Set<string>): number[] {
  return kal.zellen.map((z, i) => (serieTage.has(z.iso) ? i : -1)).filter((i) => i >= 0)
}

export { tagNummer, wochentag }
export type Art = SzenenArt
