import { kennzahlen, ueberNacht, type Kennzahlen } from './daten'
import type { YearReview } from './schema'

export const T0 = 4.11
export const TAKT = 1.9717
export const SCHLAG = TAKT / 4
export const ENDE = 112.06
export const MIN_SERIE = 3
export const MIN_NACHT_SEKUNDEN = 8 * 3600
export const MAX_STURZ = 26

/** Einsatz-Raster der Musik (Original-Takte). Nach Einbau des Liedes nicht ändern. */
export function takt(n: number): number {
  return T0 + n * TAKT + (n >= 36 ? 0.04 : n >= 20 ? 0.02 : 0)
}

export type SzenenArt =
  | 'keim'
  | 'stunden'
  | 'wand'
  | 'monate'
  | 'turm'
  | 'serie'
  | 'woche'
  | 'uhr'
  | 'server'
  | 'freunde'
  | 'nachrichten'
  | 'mods'
  | 'clips'
  | 'screenshots'
  | 'nacht'
  | 'sitzungen'
  | 'sturz'
  | 'finale'

interface Block {
  art: SzenenArt
  von: number
  bis: number
}

/** Musikstellen (Sekunden im Lied), Szenen stehen immer auf Takt-Grenzen. */
const BLOECKE: Block[] = [
  { art: 'keim', von: 0, bis: takt(0) },
  { art: 'stunden', von: takt(0), bis: takt(2) },
  { art: 'wand', von: takt(2), bis: takt(5) },
  { art: 'monate', von: takt(5), bis: takt(8) },
  { art: 'turm', von: takt(8), bis: takt(12) },
  { art: 'serie', von: takt(12), bis: takt(16) },
  { art: 'woche', von: takt(16), bis: takt(19) },
  { art: 'uhr', von: takt(19), bis: takt(23) },
  { art: 'server', von: takt(23), bis: takt(27) },
  { art: 'freunde', von: takt(27), bis: takt(32) },
  { art: 'nachrichten', von: takt(32), bis: takt(33) },
  { art: 'mods', von: takt(33), bis: takt(34) },
  { art: 'clips', von: takt(34), bis: takt(35) },
  { art: 'screenshots', von: takt(35), bis: takt(36) },
  { art: 'nacht', von: takt(36), bis: takt(40) },
  { art: 'sturz', von: takt(40), bis: takt(45) },
  { art: 'finale', von: takt(45), bis: ENDE },
]

const RUHE_ERSATZ: SzenenArt = 'sitzungen'

export interface Szene {
  art: SzenenArt
  /** Filmzeit in Sekunden. */
  start: number
  ende: number
  /** Musikzeit der Szene (Beginn). */
  lied: number
}

export interface Schnitt {
  /** Musikzeit, ab der gespielt wird. */
  von: number
  /** Musikzeit, bis zu der gespielt wird. */
  bis: number
  /** Filmzeit, zu der dieses Stück beginnt. */
  tau: number
}

export interface Plan {
  szenen: Szene[]
  schnitte: Schnitt[]
  ende: number
  /** Sekunden zwischen zwei Tagen der Serie (Raffung, wenn die Serie länger als die Szene ist). */
  serieSchritt: number
  /** Filmzeiten der Abstürze (höchstens MAX_STURZ sichtbare Blöcke). */
  sturzZeiten: number[]
  kenn: Kennzahlen
}

export function verfuegbar(art: SzenenArt, daten: YearReview, kenn: Kennzahlen): boolean {
  switch (art) {
    case 'keim':
    case 'finale':
    case 'wand':
      return true
    case 'stunden':
      return daten.totalSeconds > 0
    case 'monate':
      return kenn.monate.length >= 2
    case 'turm':
      return daten.instances.length >= 2
    case 'serie':
      return (kenn.serie?.laenge ?? 0) >= MIN_SERIE
    case 'woche':
      return kenn.wochentage.filter((s) => s > 0).length >= 2
    case 'uhr':
      return kenn.stundenBuckets >= 2
    case 'server':
      return daten.servers.length >= 1
    case 'freunde':
      return daten.friends.length >= 1
    case 'nachrichten':
      return daten.messages > 0
    case 'mods':
      return daten.mods > 0
    case 'clips':
      return daten.clips > 0
    case 'screenshots':
      return daten.screenshots > 0
    case 'nacht':
      return (
        !!daten.longest &&
        daten.longest.seconds >= MIN_NACHT_SEKUNDEN &&
        ueberNacht(daten.longest.start, daten.longest.end)
      )
    case 'sitzungen':
      return daten.sessions > 0
    case 'sturz':
      return daten.crashes > 0
  }
}

/**
 * Zeitplan aus den Daten: welche Szenen laufen, wie lange, und welche Musikstücke dazu gespielt werden.
 * Entfallende Szenen nehmen ihre Takte mit; Nacht, Absturz und Finale bleiben auf ihren Musikstellen.
 */
export function planen(daten: YearReview): Plan {
  const kenn = kennzahlen(daten)
  const szenen: Szene[] = []
  const schnitte: Schnitt[] = []
  let tau = 0

  for (const block of BLOECKE) {
    const art = block.art === 'nacht' && !verfuegbar('nacht', daten, kenn) ? RUHE_ERSATZ : block.art
    if (!verfuegbar(art, daten, kenn)) continue

    const laenge = block.bis - block.von
    const letzter = schnitte[schnitte.length - 1]
    if (letzter && letzter.bis === block.von) letzter.bis = block.bis
    else schnitte.push({ von: block.von, bis: block.bis, tau })
    szenen.push({ art, start: tau, ende: tau + laenge, lied: block.von })
    tau += laenge
  }

  const serie = szenen.find((s) => s.art === 'serie')
  const serieSchritt = serie && kenn.serie ? Math.min(SCHLAG, (serie.ende - serie.start - 1) / kenn.serie.laenge) : SCHLAG

  const sturz = szenen.find((s) => s.art === 'sturz')
  const sturzZeiten: number[] = []
  if (sturz) {
    const n = Math.min(daten.crashes, MAX_STURZ)
    for (let i = 0; i < n; i++) sturzZeiten.push(sturz.start + 0.25 + ((sturz.ende - sturz.start - 1.25) * i) / Math.max(1, n - 1))
  }

  return { szenen, schnitte, ende: tau, serieSchritt, sturzZeiten, kenn }
}

/** Musikzeit zu einer Filmzeit (für Pulse und Takt). */
export function liedZeit(plan: Plan, t: number): number {
  let s = plan.schnitte[0]
  for (const x of plan.schnitte) if (x.tau <= t) s = x
  if (!s) return t
  return Math.min(s.bis, s.von + Math.max(0, t - s.tau))
}

/** Szene zu einer Filmzeit. */
export function szeneZu(plan: Plan, t: number): Szene | undefined {
  let s = plan.szenen[0]
  for (const x of plan.szenen) if (x.start <= t) s = x
  return s
}
