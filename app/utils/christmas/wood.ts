import { rng } from '../moonnight/pixel'

/** Holzmaserung als Bild-URL (Planken, Maserung). */
export function woodTexture(w: number, h: number, seed: number, base: string, line: string, grain: string, plank: number): string {
  if (typeof document === 'undefined') return ''
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const x = c.getContext('2d')
  if (!x) return ''
  const R = rng(seed)
  x.fillStyle = base
  x.fillRect(0, 0, w, h)
  for (let i = 0; i < w; i += plank) {
    x.fillStyle = line
    x.fillRect(i, 0, 1, h)
  }
  for (let k = 0; k < (w * h) / 9; k++) {
    x.fillStyle = grain
    x.fillRect((R() * w) | 0, (R() * h) | 0, 1 + ((R() * 2) | 0), 1)
  }
  return `url(${c.toDataURL()})`
}
