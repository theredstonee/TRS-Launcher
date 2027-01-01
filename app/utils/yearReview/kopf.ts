export type Farbe = [number, number, number]

/** Gesicht (8–16 px) mit Hut-Schicht (40–48 px) aus einem 64er- oder 128er-Skin, 8×8 linear. */
export function kopfFarben(pixel: Uint8ClampedArray, breite: number): Farbe[] {
  const skala = breite / 64
  const out: Farbe[] = []
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const gesicht = lesen(pixel, breite, 8 + x + 0.5, 8 + y + 0.5, skala)
      const hut = lesen(pixel, breite, 40 + x + 0.5, 8 + y + 0.5, skala)
      const f = hut && hut[3] > 128 ? hut : gesicht
      out.push(f ? [lin(f[0]), lin(f[1]), lin(f[2])] : [0.3, 0.3, 0.3])
    }
  }
  return out
}

/** Ersatzkopf, wenn der Skin fehlt: neutrale Grautöne. */
export function ersatzKopf(): Farbe[] {
  return Array.from({ length: 64 }, (_, i) => {
    const v = ((i % 8) + Math.floor(i / 8)) % 2 ? 0.42 : 0.3
    return [v, v, v] as Farbe
  })
}

function lesen(pixel: Uint8ClampedArray, breite: number, x: number, y: number, skala: number): [number, number, number, number] | null {
  const px = Math.floor(x * skala)
  const py = Math.floor(y * skala)
  const i = (py * breite + px) * 4
  if (i < 0 || i + 3 >= pixel.length) return null
  return [pixel[i]!, pixel[i + 1]!, pixel[i + 2]!, pixel[i + 3]!]
}

function lin(v: number): number {
  return Math.pow(v / 255, 2.2)
}
