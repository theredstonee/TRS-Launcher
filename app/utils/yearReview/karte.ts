import type { Sprache } from './texte'

export interface TeilenWerte {
  year: number
  stunden: number
  tage: number
  serie: number
  instanz: string | null
  server: string | null
  uhrzeit: string | null
}

export interface TeilenOptionen {
  instanz: boolean
  server: boolean
  uhr: boolean
}

export const TEILEN_B = 1600
export const TEILEN_H = 900

function einpassenText(g: CanvasRenderingContext2D, text: string, breite: number, font: string): string {
  for (let px = 30; px >= 22; px -= 2) {
    g.font = `700 ${px}px ${font}`
    if (g.measureText(text).width <= breite) return text
  }
  let s = text
  while (s.length > 1 && g.measureText(`${s}…`).width > breite) s = s.slice(0, -1)
  return `${s.trimEnd()}…`
}

export function teilenBild(
  quelle: HTMLCanvasElement | null,
  werte: TeilenWerte,
  opt: TeilenOptionen,
  tr: (key: string, params?: Record<string, string | number>, anzahl?: number) => string,
  sp: Sprache,
): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = TEILEN_B
  c.height = TEILEN_H
  const g = c.getContext('2d')!
  g.fillStyle = '#07060a'
  g.fillRect(0, 0, TEILEN_B, TEILEN_H)
  if (quelle) g.drawImage(quelle, 0, 0, TEILEN_B, TEILEN_H)
  const v = g.createLinearGradient(0, TEILEN_H * 0.45, 0, TEILEN_H)
  v.addColorStop(0, '#07060a00')
  v.addColorStop(0.55, '#07060ae8')
  v.addColorStop(1, '#07060a')
  g.fillStyle = v
  g.fillRect(0, TEILEN_H * 0.45, TEILEN_B, TEILEN_H * 0.55)
  const font = '"Bricolage Grotesque", "Segoe UI", system-ui, sans-serif'
  g.textBaseline = 'alphabetic'
  g.fillStyle = '#ffb84d'
  g.font = `800 170px ${font}`
  g.fillText(sp.zahl(werte.stunden), 70, TEILEN_H - 150)
  const breite = g.measureText(sp.zahl(werte.stunden)).width
  g.fillStyle = '#ffffff'
  g.font = `800 48px ${font}`
  g.fillText(tr('yearReview.cardHours'), 100 + breite, TEILEN_H - 154)
  const zeilen: [string, string][] = [
    [tr('yearReview.cardDays'), sp.zahl(werte.tage)],
    [tr('yearReview.cardStreak'), sp.zahl(werte.serie)],
  ]
  if (opt.instanz && werte.instanz) zeilen.push([tr('yearReview.cardFavorite'), werte.instanz])
  if (opt.server && werte.server) zeilen.push([tr('yearReview.cardServer'), werte.server])
  if (opt.uhr && werte.uhrzeit) zeilen.push([tr('yearReview.cardTime'), werte.uhrzeit])
  zeilen.forEach(([a, z], i) => {
    const sx = [880, 1140, 1400][Math.floor(i / 2)] ?? 880
    const sy = TEILEN_H - 190 + (i % 2) * 96
    g.fillStyle = '#b9b2b0'
    g.font = `500 22px ${font}`
    g.fillText(a, sx, sy)
    g.fillStyle = '#ffffff'
    g.font = `700 30px ${font}`
    g.fillText(einpassenText(g, z, 240, font), sx, sy + 38)
  })
  g.textAlign = 'left'
  g.fillStyle = '#ffffff'
  g.font = `700 34px ${font}`
  g.fillText(String(werte.year), 50, 64)
  g.textAlign = 'right'
  g.font = `700 30px ${font}`
  g.fillText(tr('yearReview.cardBrand'), TEILEN_B - 50, 64)
  g.textAlign = 'left'
  return c
}
