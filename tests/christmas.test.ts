import { describe, expect, it } from 'vitest'
import {
  christmasFeaturesOn,
  christmasStateSchema,
  giftLabel,
  presentsSchema,
  showGift,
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
  doorsActive: true,
  startsAt: null,
  endsAt: null,
  catchUpEndsAt: null,
  newYearAt: null,
  today: 0,
  nextDoorAt: null,
  doors: [],
  gifts: { total: 12, found: [], hints: [] },
  badges: [],
  presents: { unopened: 0, unwrapFrom: null, canUnwrap: false },
  ...over,
})

const door = (n: number, st: 'open' | 'today' | 'locked' | 'missed') => ({ door: n, big: false, state: st, opensAt: null, openedAt: null, reward: null })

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
  it('zählt wartende Türchen (heute und verpasst)', () => {
    const doors = [door(1, 'open'), door(2, 'missed'), door(3, 'today'), door(4, 'locked')]
    expect(waitingDoors(state({ doors }))).toBe(2)
    expect(waitingDoors(state({ doors, doorsActive: false }))).toBe(0)
    expect(waitingDoors(null)).toBe(0)
  })

  it('läuft nur, wenn der Server es sagt', () => {
    expect(christmasFeaturesOn(state())).toBe(true)
    expect(christmasFeaturesOn(state({ active: false }))).toBe(false)
    expect(christmasFeaturesOn(null)).toBe(false)
  })
})

describe('Geschenke und Wichteln', () => {
  it('zeigt gefundene Geschenke nicht mehr', () => {
    const s = state({ gifts: { total: 12, found: ['gift-launcher-2'], hints: [] } })
    expect(showGift(s, 'gift-launcher-1')).toBe(true)
    expect(showGift(s, 'gift-launcher-2')).toBe(false)
    expect(showGift(state({ active: false }), 'gift-launcher-1')).toBe(false)
    expect(showGift(null, 'gift-launcher-1')).toBe(false)
  })

  it('beschriftet Teile in der Sprache oder mit der ID', () => {
    const item = { id: 'xmas_cookie', name: { de: 'Zimtstern', en: 'Cinnamon star', es: '' } }
    expect(giftLabel(item, 'de-DE')).toBe('Zimtstern')
    expect(giftLabel(item, 'es')).toBe('Cinnamon star')
    expect(giftLabel({ id: 'bell_jingle', name: { de: '', en: '', es: '' } }, 'en')).toBe('bell jingle')
  })

  it('prüft die Antworten des Kerns', () => {
    const view = { ...state({ doors: [door(1, 'open'), door(2, 'weird' as 'open')] }), today: 40 }
    const parsed = christmasStateSchema.parse(view)
    expect(parsed.today).toBe(0)
    expect(parsed.doors[1]?.state).toBe('locked')
    const ok = presentsSchema.safeParse({
      received: [{ id: 'a1', from: { uuid: 'a'.repeat(32), name: 'Mira' }, to: null, kind: 'sticker', item: null, paper: 9, createdAt: null, openedAt: null, canUnwrap: false }],
      sent: [],
      unwrapFrom: null,
      canUnwrap: false,
      giftable: [],
      friends: [],
    })
    expect(ok.success && ok.data.received[0]?.paper).toBe(0)
    expect(presentsSchema.safeParse({ received: [{ id: '1', kind: 'cosmetic' }], sent: [], giftable: [], friends: [] }).success).toBe(false)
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
