export interface Rahmen {
  oben: number
  unten: number
  links: number
  rechts: number
}

export interface Punkt {
  /** Bildschirmposition in Pixeln. */
  sx: number
  sy: number
  /** Halbe Breite und Höhe der Fläche, die frei bleiben muss. */
  halbB: number
  hoehe: number
}

/** Textbereich: unten oder seitlich, mit Abstand zum Rand. */
export function rahmenFuer(breite: number, hoehe: number, textHoehe: number, neben: boolean): Rahmen {
  const rand = hoehe * 0.07
  const sx = breite * 0.035
  if (neben) {
    return { oben: rand + 16, unten: hoehe - rand - 20, links: breite * 0.06 + breite * 0.37 + 16, rechts: breite - sx }
  }
  return { oben: rand + 14, unten: hoehe - rand - 30 - textHoehe - 14, links: sx, rechts: breite - sx }
}

/** Größter Überstand über alle Punkte (≤ 0: alles passt). */
export function ueberstand(r: Rahmen, punkte: Punkt[]): number {
  let m = -1e6
  for (const p of punkte) {
    m = Math.max(m, r.oben - (p.sy - p.hoehe), p.sy - r.unten, r.links - (p.sx - p.halbB), p.sx + p.halbB - r.rechts)
  }
  return m
}

/**
 * Kleinster Abstand `w` in [lo, hi], bei dem `pruefe(w) ≤ 0` gilt. Fällt nie unter `hi`,
 * wenn nichts passt; `pruefe` muss mit wachsendem `w` monoton besser werden.
 */
export function kleinsterAbstand(pruefe: (w: number) => number, lo: number, hi: number, schritte = 16): number {
  if (pruefe(lo) <= 0) return lo
  let a = lo
  let b = hi
  for (let i = 0; i < schritte; i++) {
    const mitte = (a + b) / 2
    if (pruefe(mitte) <= 0) b = mitte
    else a = mitte
  }
  return b
}
