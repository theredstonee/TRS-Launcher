export type SnowLayer = 0 | 1 | 2

export interface SnowFlake {
  x: number
  y: number
  vy: number
  sway: number
  phase: number
  layer: SnowLayer
}

/** Kantenlänge in Pixeln, Deckkraft, Windanteil je Ebene (hinten, Mitte, vorn). */
export const LAYERS = [
  { size: 2, alpha: 0.35, wind: 0.5, speed: 16 },
  { size: 3, alpha: 0.6, wind: 1, speed: 34 },
  { size: 5, alpha: 0.85, wind: 1.5, speed: 78 },
] as const

/** Anteil der Flocken je Ebene. */
const SHARE = [0.6, 0.32, 0.08] as const

export function flakeCount(w: number, h: number): number {
  return Math.max(30, Math.min(170, Math.round((w * h) / 9000)))
}

export class SnowField {
  readonly flakes: SnowFlake[] = []
  private gustAt = 0
  private gustLen = 0
  private gustPower = 0
  private nextGust: number

  constructor(
    private w: number,
    private h: number,
    private readonly rand: () => number,
    count = flakeCount(w, h),
  ) {
    this.nextGust = 3 + rand() * 4
    for (let i = 0; i < count; i++) {
      const r = rand()
      const layer: SnowLayer = r < SHARE[0] ? 0 : r < SHARE[0] + SHARE[1] ? 1 : 2
      this.flakes.push(this.spawn(layer, true))
    }
  }

  private spawn(layer: SnowLayer, anywhere: boolean): SnowFlake {
    return {
      x: this.rand() * this.w,
      y: anywhere ? this.rand() * this.h : -8 - this.rand() * 20,
      vy: LAYERS[layer].speed * (0.8 + this.rand() * 0.4),
      sway: 4 + this.rand() * 9,
      phase: this.rand() * Math.PI * 2,
      layer,
    }
  }

  resize(w: number, h: number) {
    this.w = w
    this.h = h
  }

  /** Seitlicher Schub in Pixeln je Sekunde: leiser Zug plus ab und zu eine kurze Böe. */
  wind(t: number): number {
    if (t >= this.nextGust && this.gustLen === 0) {
      this.gustAt = t
      this.gustLen = 1.8 + this.rand() * 1.6
      this.gustPower = (this.rand() < 0.75 ? 1 : -1) * (55 + this.rand() * 55)
    }
    let gust = 0
    if (this.gustLen > 0) {
      const k = (t - this.gustAt) / this.gustLen
      if (k >= 1) {
        this.gustLen = 0
        this.nextGust = t + 6 + this.rand() * 10
      } else {
        gust = this.gustPower * Math.sin(Math.PI * k) ** 2
      }
    }
    return 6 + 4 * Math.sin(t * 0.3) + gust
  }

  step(dt: number, t: number) {
    const wind = this.wind(t)
    for (const f of this.flakes) {
      const layer = LAYERS[f.layer]
      f.y += f.vy * dt
      f.x += (wind * layer.wind + Math.sin(f.phase + t * 1.3) * f.sway) * dt
      if (f.y > this.h + 6) Object.assign(f, this.spawn(f.layer, false), { x: this.rand() * this.w })
      if (f.x > this.w + 8) f.x = -8
      else if (f.x < -8) f.x = this.w + 8
    }
  }
}
