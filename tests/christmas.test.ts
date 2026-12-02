import { describe, expect, it } from 'vitest'
import {
  canUnwrap,
  christmasFeaturesOn,
  christmasStateSchema,
  CHRISTMAS_END,
  doorState,
  DOOR_REWARDS,
  giftLabel,
  presentsSchema,
  showGift,
  todayDoor,
  waitingDoors,
  type ChristmasState,
} from '../app/utils/christmas'
import { logoRects, SPRITES } from '../app/utils/christmas/pixel'
import { sceneGeometry, SCENE_H } from '../app/utils/christmas/scene'
import { applyEventTheme, EVENT_STORAGE_KEY, readStoredEvents } from '../app/utils/halloween'
import { mobileMoreItems } from '../app/utils/mobileNav'

function harness() {
  const mem = new Map<string, string>()
  return {
    mem,
    root: { dataset: {} as Record<string, string | undefined> },
    storage: { setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) },
  }
}

const state = (over: Partial<ChristmasState> = {}): ChristmasState => ({
  active: true,
  endsAt: CHRISTMAS_END,
  catchUpUntil: null,
  today: null,
  opened: [],
  gifts: { total: 12, found: [], nextHint: null },
  badges: [],
  unwrapFrom: null,
  waiting: 0,
  ...over,
})

describe('Event-Theme mit mehreren Events', () => {
  it('setzt Weihnachten vor Halloween und merkt die Liste', () => {
    const h = harness()
    applyEventTheme(['halloween', 'christmas', 'other'], { root: h.root, storage: h.storage })
    expect(h.root.dataset.event).toBe('christmas')
    expect(h.mem.get(EVENT_STORAGE_KEY)).toBe('christmas,halloween')
  })

  it('nimmt alles weg, wenn nichts läuft', () => {
    const h = harness()
    applyEventTheme(['christmas'], { root: h.root, storage: h.storage })
    applyEventTheme([], { root: h.root, storage: h.storage })
    expect(h.root.dataset.event).toBeUndefined()
    expect(h.mem.has(EVENT_STORAGE_KEY)).toBe(false)
  })

  it('liest den alten Merker und Listen', () => {
    expect(readStoredEvents('halloween')).toEqual(['halloween'])
    expect(readStoredEvents('christmas,halloween,evil')).toEqual(['christmas', 'halloween'])
    expect(readStoredEvents(null)).toEqual([])
  })
})

describe('Adventskalender', () => {
  it('rechnet den heutigen Tag nach Berlin', () => {
    expect(todayDoor(null, Date.parse('2026-12-02T10:00:00Z'))).toBe(2)
    expect(todayDoor(null, Date.parse('2026-12-01T23:30:00Z'))).toBe(2)
    expect(todayDoor(null, Date.parse('2026-12-28T10:00:00Z'))).toBe(24)
    expect(todayDoor(null, Date.parse('2026-11-30T10:00:00Z'))).toBeNull()
    expect(todayDoor({ today: 7 }, Date.parse('2026-12-02T10:00:00Z'))).toBe(7)
  })

  it('unterscheidet offen, heute, verpasst und zu', () => {
    expect(doorState(3, 5, [3])).toBe('open')
    expect(doorState(5, 5, [3])).toBe('today')
    expect(doorState(4, 5, [3])).toBe('missed')
    expect(doorState(6, 5, [3])).toBe('locked')
    expect(doorState(1, null, [])).toBe('locked')
  })

  it('zählt wartende Türchen', () => {
    const now = Date.parse('2026-12-05T10:00:00Z')
    expect(waitingDoors(state({ opened: [1, 2, 5] }), now)).toBe(2)
    expect(waitingDoors(state({ opened: [1, 2, 3, 4, 5] }), now)).toBe(0)
    expect(waitingDoors(null, now)).toBe(0)
  })

  it('hat 24 Belohnungen, zwei große Umhänge', () => {
    expect(DOOR_REWARDS).toHaveLength(24)
    expect(DOOR_REWARDS[11]).toBe('cape')
    expect(DOOR_REWARDS[23]).toBe('cape')
  })

  it('läuft nach dem Ende noch eine Woche', () => {
    const end = Date.parse(CHRISTMAS_END)
    expect(christmasFeaturesOn(state(), end - 1000)).toBe(true)
    expect(christmasFeaturesOn(state(), end + 6 * 86_400_000)).toBe(true)
    expect(christmasFeaturesOn(state(), end + 8 * 86_400_000)).toBe(false)
    expect(christmasFeaturesOn(state({ active: false }), end - 1000)).toBe(false)
  })
})

describe('Geschenke und Wichteln', () => {
  it('zeigt gefundene Geschenke nicht mehr', () => {
    const now = Date.parse('2026-12-10T10:00:00Z')
    const s = state({ gifts: { total: 12, found: ['gift-launcher-2'], nextHint: null } })
    expect(showGift(s, 'gift-launcher-1', now)).toBe(true)
    expect(showGift(s, 'gift-launcher-2', now)).toBe(false)
    expect(showGift(null, 'gift-launcher-1', now)).toBe(false)
  })

  it('packt erst ab dem 24. Dezember aus', () => {
    expect(canUnwrap(null, Date.parse('2026-12-23T22:59:00Z'))).toBe(false)
    expect(canUnwrap(null, Date.parse('2026-12-23T23:00:00Z'))).toBe(true)
    expect(canUnwrap({ unwrapFrom: '2026-12-20T00:00:00Z' }, Date.parse('2026-12-21T00:00:00Z'))).toBe(true)
  })

  it('beschriftet Teile in der Sprache oder mit der ID', () => {
    const item = { id: 'xmas_cookie', name: { de: 'Zimtstern', en: 'Cinnamon star', es: '' } }
    expect(giftLabel(item, 'de-DE')).toBe('Zimtstern')
    expect(giftLabel(item, 'es')).toBe('Cinnamon star')
    expect(giftLabel({ id: 'xmas_bell', name: { de: '', en: '', es: '' } }, 'en')).toBe('xmas bell')
  })

  it('prüft die Antworten des Kerns', () => {
    expect(christmasStateSchema.safeParse({ ...state(), today: 40 }).success).toBe(true)
    expect(christmasStateSchema.parse({ ...state(), today: 40 }).today).toBeNull()
    const ok = presentsSchema.safeParse({
      incoming: [{ id: '1', from: { uuid: 'a'.repeat(32), name: 'Mira' }, to: null, kind: 'sticker', itemId: 'xmas_cookie', name: {}, paper: 'neon', createdAt: null, openedAt: null }],
      outgoing: [],
      giftable: [],
    })
    expect(ok.success).toBe(true)
    expect(ok.success && ok.data.incoming[0]?.paper).toBe('berry')
    expect(presentsSchema.safeParse({ incoming: [{ id: '1', kind: 'cape', itemId: 'x' }], outgoing: [], giftable: [] }).success).toBe(false)
  })
})

describe('Pixel-Szene und Logo', () => {
  it('liegt in jeder Breite im Bild', () => {
    for (const w of [240, 320, 562, 720]) {
      const g = sceneGeometry(w)
      expect(g.windowFraction.x).toBeGreaterThan(0)
      expect(g.windowFraction.x).toBeLessThan(1)
      expect(g.windowFraction.y).toBeLessThan(1)
      expect(g.dx + 262 + 6).toBeLessThanOrEqual(w)
    }
    expect(SCENE_H).toBe(180)
  })

  it('zeichnet das Logo in 20 × 20 mit Mütze', () => {
    const rects = logoRects()
    expect(rects.every((r) => r.x >= 0 && r.y >= 0 && r.x + r.w <= 20 && r.y + r.h <= 20)).toBe(true)
    expect(rects.some((r) => r.c === '#2a8a64' && r.y === 0)).toBe(true)
    for (const rows of Object.values(SPRITES)) expect(new Set(rows.map((r) => r.length)).size).toBe(1)
  })
})

describe('Navigation', () => {
  const caps = { clips: true, gameLaunch: true, gameEngine: true }
  it('zeigt den Kalender nur zu Weihnachten', () => {
    expect(mobileMoreItems(caps).some((i) => i.to === '/advent')).toBe(false)
    expect(mobileMoreItems(caps, ['christmas']).some((i) => i.to === '/advent')).toBe(true)
  })
})
