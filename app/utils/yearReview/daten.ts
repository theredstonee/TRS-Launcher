import type { YearReview, YearReviewDay } from './schema'

const TAG_MS = 86_400_000
const STUNDE = 3600
const MAX_WOCHEN = 53

export function tagNummer(iso: string): number {
  const [y = 0, m = 1, d = 1] = iso.split('-').map(Number)
  return Math.round(Date.UTC(y, m - 1, d) / TAG_MS)
}

export function tagIso(n: number): string {
  const d = new Date(n * TAG_MS)
  const p = (v: number) => String(v).padStart(2, '0')
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`
}

/** Montag = 0 … Sonntag = 6. */
export function wochentag(n: number): number {
  return (n + 3) % 7
}

export function monatVon(iso: string): number {
  return Number(iso.slice(5, 7))
}

export interface Serie {
  laenge: number
  start: string
  ende: string
}

export function laengsteSerie(days: YearReviewDay[]): Serie | null {
  const nummern = days
    .filter((d) => d.seconds > 0)
    .map((d) => tagNummer(d.day))
    .sort((a, b) => a - b)
  let best: Serie | null = null
  let laufStart = 0
  for (let i = 0; i < nummern.length; i++) {
    if (i > 0 && nummern[i] !== nummern[i - 1]! + 1) laufStart = i
    const laenge = i - laufStart + 1
    if (!best || laenge > best.laenge) {
      best = { laenge, start: tagIso(nummern[laufStart]!), ende: tagIso(nummern[i]!) }
    }
  }
  return best
}

export interface KalenderZelle {
  iso: string
  woche: number
  wt: number
  seconds: number
}

export interface Kalender {
  wochen: number
  zellen: KalenderZelle[]
}

/** Wochen von Montag bis Silvester, höchstens 53 (die letzten). Leere Tage stehen als 0 drin. */
export function kalender(review: YearReview): Kalender {
  const je = new Map(review.days.filter((d) => d.seconds > 0).map((d) => [d.day, d.seconds]))
  const ende = Math.max(tagNummer(`${review.year}-12-31`), ...review.days.map((d) => tagNummer(d.day)))
  let start = tagNummer(review.firstDay)
  start -= wochentag(start)
  const ersterMontag = ende - wochentag(ende) - (MAX_WOCHEN * 7 - 1)
  start = Math.max(start, ersterMontag)
  const wochen = Math.floor((ende - start) / 7) + 1
  const zellen: KalenderZelle[] = []
  for (let n = start; n <= ende; n++) {
    const iso = tagIso(n)
    zellen.push({ iso, woche: Math.floor((n - start) / 7), wt: wochentag(n), seconds: je.get(iso) ?? 0 })
  }
  return { wochen, zellen }
}

/** Sekunden je Monat (1–12), nur Monate mit Spielzeit. */
export function monate(review: YearReview): { monat: number; seconds: number }[] {
  const summe = new Array<number>(12).fill(0)
  for (const d of review.days) summe[monatVon(d.day) - 1]! += d.seconds
  return summe.map((seconds, i) => ({ monat: i + 1, seconds })).filter((m) => m.seconds > 0)
}

/** Sekunden je Wochentag, Montag zuerst. */
export function wochentage(review: YearReview): number[] {
  const summe = new Array<number>(7).fill(0)
  for (const d of review.days) summe[wochentag(tagNummer(d.day))]! += d.seconds
  return summe
}

/** Geht die Sitzung über 4:00 Uhr morgens hinaus? Prüft jeden 4-Uhr-Zeitpunkt im Zeitraum. */
export function ueberNacht(start: string, ende: string): boolean {
  const s = Date.parse(`${start}Z`)
  const e = Date.parse(`${ende}Z`)
  if (!(e > s)) return false
  const tag = Math.floor(s / TAG_MS)
  for (let d = tag - 1; d <= tag + 1; d++) {
    const vier = d * TAG_MS + 4 * STUNDE * 1000
    if (s < vier && e > vier) return true
  }
  return false
}

export interface Kennzahlen {
  tage: number
  serie: Serie | null
  monate: { monat: number; seconds: number }[]
  wochentage: number[]
  wochenendAnteil: number
  stundenBuckets: number
}

export function kennzahlen(review: YearReview): Kennzahlen {
  const wt = wochentage(review)
  const summe = wt.reduce((a, b) => a + b, 0)
  return {
    tage: review.days.filter((d) => d.seconds > 0).length,
    serie: laengsteSerie(review.days),
    monate: monate(review),
    wochentage: wt,
    wochenendAnteil: summe > 0 ? (wt[5]! + wt[6]!) / summe : 0,
    stundenBuckets: review.hours.filter((h) => h > 0).length,
  }
}
