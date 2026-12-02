import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { backend, errorMessage } from '../utils/backend'
import {
  christmasFeaturesOn,
  DOOR_COUNT,
  GIFT_TOTAL,
  showGift,
  waitingDoors,
  type ChristmasReward,
  type ChristmasState,
  type ChristmasUpdatedEvent,
  type Door,
  type LauncherGift,
  type Presents,
  type PresentKind,
  type Unwrapped,
} from '../utils/christmas'
import { t } from '../utils/i18n'

const DEMO_TODAY = 6
const DEMO_OPEN = [1, 2, 4]

function demoReward(door: number): ChristmasReward {
  const name = { de: `Demo ${door}`, en: `Demo ${door}`, es: `Demo ${door}` }
  return { kind: door % 3 === 0 ? 'emote' : 'sticker', id: `demo_${door}`, name, transferable: true, available: true }
}

function demoDoors(opened: readonly number[]): Door[] {
  return Array.from({ length: DOOR_COUNT }, (_, i) => {
    const door = i + 1
    const open = opened.includes(door)
    return {
      door,
      big: door === 12 || door === 24,
      state: open ? 'open' : door === DEMO_TODAY ? 'today' : door < DEMO_TODAY ? 'missed' : 'locked',
      opensAt: null,
      openedAt: open ? new Date().toISOString() : null,
      reward: open ? demoReward(door) : null,
    }
  })
}

function demoState(): ChristmasState {
  return {
    active: true,
    doorsActive: true,
    startsAt: null,
    endsAt: null,
    catchUpEndsAt: null,
    newYearAt: null,
    today: DEMO_TODAY,
    nextDoorAt: null,
    doors: demoDoors(DEMO_OPEN),
    gifts: {
      total: GIFT_TOTAL,
      found: ['gift-web-1', 'gift-client-2'],
      hints: [{ id: 'gift-launcher-1', place: 'launcher', hint: { de: 'Das Dorf hat ein Fenster, das nie ausgeht.', en: 'The village has a window that never goes dark.', es: 'El pueblo tiene una ventana que nunca se apaga.' } }],
    },
    badges: ['christmas2026'],
    presents: { unopened: 1, unwrapFrom: null, canUnwrap: false },
  }
}

const DEMO_FRIEND = { uuid: '7f5eb4a770b24574ad99382d42163623', name: 'Mira' }

function demoPresents(): Presents {
  return {
    received: [{ id: 'a1', from: DEMO_FRIEND, to: null, kind: 'sticker', item: null, paper: 1, createdAt: null, openedAt: null, canUnwrap: false }],
    sent: [],
    unwrapFrom: null,
    canUnwrap: false,
    giftable: [
      { kind: 'sticker', id: 'xmas_cinnamon_star', name: { de: 'Zimtstern', en: 'Cinnamon star', es: 'Estrella de canela' } },
      { kind: 'emote', id: 'bell_jingle', name: { de: 'Glöckchen', en: 'Jingle bell', es: 'Cascabel' } },
      { kind: 'cape', id: 'xmas_berry_red', name: { de: 'Beerenrot', en: 'Berry red', es: 'Rojo baya' } },
    ],
    friends: [DEMO_FRIEND],
  }
}

export const useChristmasStore = defineStore('christmas', () => {
  const state = ref<ChristmasState | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const presents = ref<Presents | null>(null)
  const demo = import.meta.dev && typeof location !== 'undefined' && new URLSearchParams(location.search).has('xmasdemo')

  const on = computed(() => christmasFeaturesOn(state.value))
  const doors = computed(() => state.value?.doors ?? [])
  const waiting = computed(() => waitingDoors(state.value))
  const found = computed(() => state.value?.gifts.found.length ?? 0)
  const total = computed(() => state.value?.gifts.total ?? GIFT_TOTAL)
  const visible = (id: LauncherGift) => showGift(state.value, id)

  async function load() {
    const events = useEventsStore()
    if (!events.christmas) {
      state.value = null
      return
    }
    if (demo) {
      state.value ??= demoState()
      return
    }
    const trs = useTrsStore()
    if (!trs.enabled || !trs.status?.account) {
      state.value = null
      return
    }
    loading.value = true
    error.value = null
    try {
      state.value = await backend.christmas.state()
    } catch (e) {
      state.value = null
      error.value = errorMessage(e)
    } finally {
      loading.value = false
    }
  }

  const opening = new Set<number>()
  /** Türchen öffnen; gibt die Belohnung zurück (oder `null` bei Fehlern). */
  async function openDoor(door: number): Promise<{ reward: ChristmasReward | null } | null> {
    if (opening.has(door) || door < 1 || door > DOOR_COUNT) return null
    opening.add(door)
    try {
      const r = demo ? { door, openedAt: new Date().toISOString(), reward: demoReward(door) } : await backend.christmas.openDoor(door)
      if (state.value) {
        state.value = { ...state.value, doors: state.value.doors.map((d) => (d.door === door ? { ...d, state: 'open', openedAt: r.openedAt, reward: r.reward } : d)) }
      }
      if (!demo) useTrsStore().capesRevision++
      return { reward: r.reward }
    } catch (e) {
      useToasts().error(e)
      return null
    } finally {
      opening.delete(door)
    }
  }

  const finding = new Set<string>()
  async function findGift(id: LauncherGift): Promise<boolean> {
    if (!visible(id) || finding.has(id)) return false
    finding.add(id)
    const toasts = useToasts()
    try {
      const r = demo
        ? (() => {
            const list = [...(state.value?.gifts.found ?? []), id]
            return { found: list, count: list.length, complete: list.length >= GIFT_TOTAL, badge: null, cape: null }
          })()
        : await backend.christmas.findGift(id)
      if (state.value) {
        state.value = { ...state.value, gifts: { ...state.value.gifts, found: r.found.includes(id) ? r.found : [...r.found, id] } }
      }
      const count = Math.max(r.count, state.value?.gifts.found.length ?? 0)
      toasts.ok(r.complete ? t('christmas.hunt.complete') : t('christmas.hunt.found', { n: count, total: total.value }))
      if (!demo) void load()
      return true
    } catch (e) {
      toasts.error(e)
      return false
    } finally {
      finding.delete(id)
    }
  }

  async function loadPresents(): Promise<Presents | null> {
    if (demo) {
      presents.value ??= demoPresents()
      return presents.value
    }
    try {
      presents.value = await backend.christmas.presents()
    } catch {
      presents.value = null
    }
    return presents.value
  }

  async function sendPresent(to: string, kind: PresentKind, item: string, paper: number) {
    if (demo) {
      if (presents.value) presents.value = { ...presents.value, giftable: presents.value.giftable.filter((g) => !(g.kind === kind && g.id === item)) }
      return
    }
    await backend.christmas.sendPresent(to, kind, item, paper)
    await loadPresents()
    useTrsStore().capesRevision++
  }

  async function unwrap(id: string): Promise<Unwrapped | null> {
    if (demo) {
      if (presents.value) presents.value = { ...presents.value, received: presents.value.received.map((p) => (p.id === id ? { ...p, openedAt: new Date().toISOString() } : p)) }
      return null
    }
    const r = await backend.christmas.unwrapPresent(id)
    await Promise.all([loadPresents(), load()])
    useTrsStore().capesRevision++
    return r
  }

  function onLiveEvent(e: ChristmasUpdatedEvent) {
    const { type: _type, ...rest } = e
    state.value = rest
    if (presents.value) void loadPresents()
  }

  if (typeof window !== 'undefined') {
    const events = useEventsStore()
    const trs = useTrsStore()
    watch(
      () => [events.christmas, trs.enabled, trs.status?.account] as const,
      () => void load(),
      { immediate: true },
    )
  }

  return { state, loading, error, presents, demo, on, doors, waiting, found, total, visible, load, openDoor, findGift, loadPresents, sendPresent, unwrap, onLiveEvent }
})
