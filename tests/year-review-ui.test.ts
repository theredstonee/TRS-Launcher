import { describe, expect, it } from 'vitest'
import de from '../app/locales/de.json'
import pl from '../app/locales/pl.json'
import en from '../app/locales/en.json'
import { kleinsterAbstand, rahmenFuer, ueberstand } from '../app/utils/yearReview/einpassen'
import { ersatzKopf, kopfFarben } from '../app/utils/yearReview/kopf'
import { planen } from '../app/utils/yearReview/plan'
import { sprache, textePlan, type Uebersetzer } from '../app/utils/yearReview/texte'
import { beispiel } from './fixtures/year-review'

function uebersetzer(sprachdatei: Record<string, unknown>, lang: string): Uebersetzer {
  const wert = (key: string): string => {
    const teile = key.split('.')
    let v: unknown = sprachdatei
    for (const t of teile) v = (v as Record<string, unknown> | undefined)?.[t]
    if (typeof v !== 'string') throw new Error(`fehlt: ${key}`)
    return v
  }
  return (key, params, anzahl) => {
    let text = wert(key)
    if (anzahl !== undefined && text.includes('|')) {
      const formen = text.split('|').map((x) => x.trim())
      const regel = new Intl.PluralRules(lang).select(anzahl)
      const idx = regel === 'one' ? 0 : regel === 'few' ? 1 : regel === 'many' ? 2 : formen.length - 1
      text = formen[Math.min(idx, formen.length - 1)]!
    }
    for (const [k, v] of Object.entries({ n: anzahl ?? '', count: anzahl ?? '', ...params })) text = text.split(`{${k}}`).join(String(v))
    return text
  }
}

describe('Texte je Sprache', () => {
  it('Mehrzahl in Deutsch: 1 Tag und 2 Tage', () => {
    const tr = uebersetzer(de, 'de')
    expect(tr('yearReview.scene.wandEinheit', undefined, 1)).toBe('Tag gespielt')
    expect(tr('yearReview.scene.wandEinheit', undefined, 2)).toBe('Tage gespielt')
  })

  it('Polnisch nutzt drei Formen', () => {
    const tr = uebersetzer(pl, 'pl')
    expect(tr('yearReview.scene.wandEinheit', undefined, 1)).toBe('dzień gry')
    expect(tr('yearReview.scene.wandEinheit', undefined, 3)).toBe('dni gry')
    expect(tr('yearReview.scene.wandEinheit', undefined, 22)).toBe('dni gry')
  })

  it('Texte passen zu wenig und viel Daten', () => {
    const tr = uebersetzer(de, 'de')
    const sp = sprache('de')
    const wenig = textePlan(planen(beispiel('wenig')), beispiel('wenig'), tr, sp)
    const viel = textePlan(planen(beispiel('viel')), beispiel('viel'), tr, sp)
    expect(wenig.texte.some((x) => x.titel.includes('Nachrichten'))).toBe(false)
    expect(viel.texte.some((x) => x.titel.includes('Nachrichten'))).toBe(true)
    expect(viel.schilder.length).toBeGreaterThan(wenig.schilder.length)
  })

  it('alle Texte aus dem Plan existieren in Englisch', () => {
    const tr = uebersetzer(en, 'en')
    const ausgabe = textePlan(planen(beispiel('viel')), beispiel('viel'), tr, sprache('en'))
    for (const t of ausgabe.texte) expect(t.titel).not.toMatch(/^yearReview\./)
  })
})

describe('Einpassen', () => {
  it('Rahmen unten und seitlich', () => {
    const unten = rahmenFuer(1280, 720, 120, false)
    const seite = rahmenFuer(1920, 911, 200, true)
    expect(unten.unten).toBeLessThan(720)
    expect(seite.links).toBeGreaterThan(1920 * 0.4)
  })

  it('Überstand negativ, wenn alles im Rahmen liegt', () => {
    const r = rahmenFuer(1000, 640, 60, false)
    expect(ueberstand(r, [{ sx: 500, sy: 300, halbB: 20, hoehe: 20 }])).toBeLessThanOrEqual(0)
    expect(ueberstand(r, [{ sx: 500, sy: 630, halbB: 20, hoehe: 20 }])).toBeGreaterThan(0)
  })

  it('kleinster Abstand liegt auf der Grenze', () => {
    const w = kleinsterAbstand((x) => 3 - x, 0.72, 6)
    expect(w).toBeGreaterThanOrEqual(3 - 1e-3)
    expect(w).toBeLessThan(3.01)
  })
})

describe('Kopf-Farben', () => {
  it('64 Farben aus einem 64er-Skin, Gesicht bei fehlender Hutschicht', () => {
    const px = new Uint8ClampedArray(64 * 64 * 4)
    for (let i = 0; i < px.length; i += 4) {
      px[i] = 200
      px[i + 1] = 100
      px[i + 2] = 50
      px[i + 3] = 255
    }
    const farben = kopfFarben(px, 64)
    expect(farben).toHaveLength(64)
    expect(farben[0]![0]).toBeCloseTo(Math.pow(200 / 255, 2.2), 5)
  })

  it('Ersatzkopf hat 64 graue Felder', () => {
    const k = ersatzKopf()
    expect(k).toHaveLength(64)
    expect(k.every((c) => c[0] === c[1] && c[1] === c[2])).toBe(true)
  })
})
