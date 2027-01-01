import { describe, expect, it } from 'vitest'
import { beispiel } from './fixtures/year-review'
import { kalender, laengsteSerie, tagIso, tagNummer, ueberNacht, wochentag } from '../app/utils/yearReview/daten'
import { ENDE, liedZeit, planen, SCHLAG, takt } from '../app/utils/yearReview/plan'
import { yearReviewSchema } from '../app/utils/yearReview/schema'

const arten = (stufe: Parameters<typeof beispiel>[0]) => planen(beispiel(stufe)).szenen.map((s) => s.art)

function pruefeZeitplan(stufe: Parameters<typeof beispiel>[0]) {
  const plan = planen(beispiel(stufe))
  expect(plan.szenen[0].start).toBe(0)
  for (let i = 1; i < plan.szenen.length; i++) {
    expect(plan.szenen[i].start).toBeCloseTo(plan.szenen[i - 1].ende, 9)
  }
  expect(plan.szenen[plan.szenen.length - 1].art).toBe('finale')
  expect(plan.szenen[plan.szenen.length - 1].ende).toBeCloseTo(plan.ende, 9)
  for (let i = 1; i < plan.schnitte.length; i++) {
    expect(plan.schnitte[i].tau).toBeCloseTo(plan.schnitte[i - 1].tau + (plan.schnitte[i - 1].bis - plan.schnitte[i - 1].von), 9)
    expect(plan.schnitte[i].von).toBeGreaterThan(plan.schnitte[i - 1].bis - 1e-9)
  }
  for (const s of plan.schnitte) {
    expect(s.bis).toBeGreaterThan(s.von)
  }
  return plan
}

describe('planen: Zeitplan', () => {
  it('voller Datensatz ergibt den Entwurf ohne Kürzung', () => {
    const plan = pruefeZeitplan('viel')
    expect(plan.ende).toBeCloseTo(ENDE, 6)
    expect(plan.szenen.map((s) => s.art)).toEqual([
      'keim', 'stunden', 'wand', 'monate', 'turm', 'serie', 'woche', 'uhr', 'server', 'freunde',
      'freundechat', 'nachrichten', 'mods', 'clips', 'screenshots', 'nacht', 'sturz', 'finale',
    ])
    expect(plan.szenen[1].start).toBeCloseTo(takt(0), 9)
    expect(plan.szenen[15].start).toBeCloseTo(takt(36), 9)
    expect(plan.szenen[16].start).toBeCloseTo(takt(40), 9)
    expect(plan.szenen[17].start).toBeCloseTo(takt(45), 9)
  })

  it('wenige Daten entfernen Szenen und kürzen den Film', () => {
    const wenig = planen(beispiel('wenig'))
    const mittel = planen(beispiel('mittel'))
    const viel = planen(beispiel('viel'))
    expect(wenig.ende).toBeLessThan(mittel.ende)
    expect(mittel.ende).toBeLessThan(viel.ende)
    const a = arten('wenig')
    expect(a).toContain('keim')
    expect(a).toContain('wand')
    expect(a).toContain('finale')
    expect(a).not.toContain('monate')
    expect(a).not.toContain('turm')
    expect(a).not.toContain('server')
    expect(a).not.toContain('freunde')
    expect(a).not.toContain('nachrichten')
    expect(a).not.toContain('sturz')
    pruefeZeitplan('wenig')
    pruefeZeitplan('mittel')
  })

  it('ohne Nacht läuft die ruhige Musikstelle mit der Sitzungszahl weiter', () => {
    const daten = beispiel('viel')
    daten.longest = { start: '2026-10-01T10:00:00', end: '2026-10-01T18:30:00', seconds: 8.5 * 3600 }
    const plan = planen(daten)
    expect(plan.szenen.map((s) => s.art)).not.toContain('nacht')
    expect(plan.szenen.map((s) => s.art)).toContain('sitzungen')
    const sitz = plan.szenen.find((s) => s.art === 'sitzungen')!
    expect(sitz.lied).toBeCloseTo(takt(36), 9)
    pruefeZeitplan('viel')
  })

  it('Absturz: nur bei mindestens einem, höchstens 26 sichtbare Blöcke', () => {
    const daten = beispiel('viel')
    daten.crashes = 0
    expect(planen(daten).szenen.map((s) => s.art)).not.toContain('sturz')
    daten.crashes = 400
    const plan = planen(daten)
    expect(plan.sturzZeiten).toHaveLength(26)
    expect(plan.sturzZeiten.every((t) => t > 0 && t < plan.ende)).toBe(true)
  })

  it('lange Serie wird gerafft, nie über einen Schlag hinaus', () => {
    const plan = planen(beispiel('ganzes'))
    expect(plan.serieSchritt).toBeLessThanOrEqual(SCHLAG)
    expect(plan.serieSchritt).toBeGreaterThan(0)
  })

  it('Musikzeit überspringt entfallene Takte an Taktgrenzen', () => {
    const plan = planen(beispiel('wenig'))
    for (const s of plan.schnitte) {
      const grenze = [takt(0), takt(2), takt(5), takt(8), takt(12), takt(16), takt(19), takt(23), takt(27), takt(31), takt(32), takt(33), takt(34), takt(35), takt(36), takt(40), takt(45)]
      expect(grenze.some((g) => Math.abs(g - s.von) < 1e-6) || s.von === 0).toBe(true)
    }
    for (const s of plan.szenen) {
      expect(liedZeit(plan, s.start)).toBeCloseTo(s.lied, 6)
    }
  })

  it('Ausgabe ist rein: gleiche Daten, gleicher Plan', () => {
    expect(planen(beispiel('mittel'))).toEqual(planen(beispiel('mittel')))
  })
})

describe('daten: Kennzahlen', () => {
  it('Serie zählt nur zusammenhängende Tage mit Spielzeit', () => {
    const tage = [
      { day: '2026-10-01', seconds: 1 },
      { day: '2026-10-02', seconds: 1 },
      { day: '2026-10-03', seconds: 0 },
      { day: '2026-10-05', seconds: 1 },
      { day: '2026-10-06', seconds: 1 },
      { day: '2026-10-07', seconds: 1 },
    ]
    expect(laengsteSerie(tage)).toEqual({ laenge: 3, start: '2026-10-05', ende: '2026-10-07' })
  })

  it('Nacht zählt erst, wenn die Sitzung 4:00 Uhr überschreitet', () => {
    expect(ueberNacht('2026-11-17T22:00:00', '2026-11-18T05:00:00')).toBe(true)
    expect(ueberNacht('2026-11-17T22:00:00', '2026-11-18T03:59:00')).toBe(false)
    expect(ueberNacht('2026-11-18T04:00:00', '2026-11-18T09:00:00')).toBe(false)
  })

  it('Kalender: Montag zuerst, höchstens 53 Wochen', () => {
    expect(wochentag(tagNummer('2026-11-16'))).toBe(0)
    expect(wochentag(tagNummer('2026-11-22'))).toBe(6)
    const k = kalender(beispiel('ganzes'))
    expect(k.wochen).toBeLessThanOrEqual(53)
    expect(k.zellen.every((z) => z.wt >= 0 && z.wt <= 6)).toBe(true)
    expect(tagIso(tagNummer('2026-12-31'))).toBe('2026-12-31')
  })

  it('Schema lehnt kaputte Antworten ab', () => {
    const gut = beispiel('mittel')
    expect(yearReviewSchema.safeParse(gut).success).toBe(true)
    expect(yearReviewSchema.safeParse({ ...gut, hours: [1, 2] }).success).toBe(false)
    expect(yearReviewSchema.safeParse({ ...gut, instances: Array.from({ length: 9 }, () => gut.instances[0]) }).success).toBe(false)
  })
})
