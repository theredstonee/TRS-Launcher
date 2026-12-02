import { describe, expect, it } from 'vitest'
import { flakeCount, LAYERS, SnowField } from '../app/utils/christmas/snow'
import { rng } from '../app/utils/moonnight/pixel'

describe('Schneefall mit Tiefe', () => {
  it('verteilt Flocken auf drei Ebenen, vorn nur wenige', () => {
    const f = new SnowField(1280, 800, rng(3))
    const n = [0, 1, 2].map((l) => f.flakes.filter((x) => x.layer === l).length)
    expect(n[0]).toBeGreaterThan(n[1]!)
    expect(n[1]).toBeGreaterThan(n[2]!)
    expect(n[2]).toBeGreaterThan(0)
    expect(f.flakes).toHaveLength(flakeCount(1280, 800))
    expect(LAYERS[2].speed).toBeGreaterThan(LAYERS[0].speed)
  })

  it('bleibt im Bild und fällt weiter', () => {
    const f = new SnowField(400, 300, rng(5))
    let t = 0
    for (let i = 0; i < 600; i++) {
      t += 0.033
      f.step(0.033, t)
    }
    expect(f.flakes.every((x) => x.y <= 306 && x.x >= -9 && x.x <= 409)).toBe(true)
  })

  it('schiebt bei einer Böe alle Flocken seitlich, vorn stärker', () => {
    const f = new SnowField(400, 300, rng(9))
    let peak = 0
    let tPeak = 0
    for (let t = 0; t < 30; t += 0.1) {
      const w = f.wind(t)
      if (Math.abs(w) > Math.abs(peak)) {
        peak = w
        tPeak = t
      }
    }
    expect(Math.abs(peak)).toBeGreaterThan(40)
    expect(tPeak).toBeGreaterThan(0)
    expect(LAYERS[2].wind).toBeGreaterThan(LAYERS[0].wind)
  })

  it('rechnet ein Bild in unter einer Millisekunde', () => {
    const f = new SnowField(2560, 1440, rng(1))
    const start = performance.now()
    for (let i = 0; i < 200; i++) f.step(0.033, i * 0.033)
    expect((performance.now() - start) / 200).toBeLessThan(1)
  })
})
