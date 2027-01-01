import type { ReviewDay } from '#shared/team-year-review'

const TAG_MS = 86_400_000

export interface KalenderZelle {
  iso: string
  woche: number
  wt: number
  n: number
}

export interface Kalender {
  wochen: number
  hoechst: number
  zellen: KalenderZelle[]
}

function tagNummer(iso: string): number {
  return Math.round(Date.parse(`${iso}T00:00:00Z`) / TAG_MS)
}

export function kalender(jahr: number, tage: ReviewDay[]): Kalender {
  const je = new Map(tage.map((t) => [t.day, t.n]))
  const ende = tagNummer(`${jahr}-12-31`)
  const erster = Math.min(ende, ...tage.map((t) => tagNummer(t.day)))
  const start = erster - ((erster + 3) % 7)
  const zellen = Array.from({ length: ende - start + 1 }, (_, i): KalenderZelle => {
    const iso = new Date((start + i) * TAG_MS).toISOString().slice(0, 10)
    return { iso, woche: Math.floor(i / 7), wt: i % 7, n: je.get(iso) ?? 0 }
  })
  return { wochen: Math.ceil(zellen.length / 7), hoechst: Math.max(1, ...tage.map((t) => t.n)), zellen }
}
