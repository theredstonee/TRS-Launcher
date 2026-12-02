import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import { backend, errorMessage } from '../utils/backend'
import {
  christmasFeaturesOn,
  CHRISTMAS_END,
  DOOR_COUNT,
  GIFT_TOTAL,
  showGift,
  todayDoor,
  waitingDoors,
  type ChristmasReward,
  type ChristmasState,
  type LauncherGift,
  type Paper,
  type Presents,
  type PresentKind,
} from '../utils/christmas'
import { t } from '../utils/i18n'

function demoState(): ChristmasState {
  return {
    active: true,
    endsAt: CHRISTMAS_END,
    catchUpUntil: null,
    today: 6,
    opened: [1, 2, 4],
    gifts: {
      total: GIFT_TOTAL,
      found: ['gift-web-1', 'gift-client-2'],
      nextHint: { de: 'Das Dorf hat ein Fenster, das nie ausgeht.', en: 'The village has a window that never goes dark.', es: 'El pueblo tiene una ventana que nunca se apaga.' },
    },
    badges: ['christmas2026'],
    unwrapFrom: null,
    waiting: 0,
  }
}

const DEMO_FRIEND = { uuid: '7f5eb4a770b24574ad99382d42163623', name: 'Mira' }

function demoPresents(): Presents {
  return {
    incoming: [
      { id: '1', from: DEMO_FRIEND, to: null, kind: 'sticker', itemId: 'xmas_cookie', name: { de: 'Zimtstern', en: 'Cinnamon star', es: 'Estrella de canela' }, paper: 'fir', createdAt: null, openedAt: null },
    ],
    outgoing: [],
    giftable: [
      { kind: 'sticker', id: 'xmas_cookie', name: { de: 'Zimtstern', en: 'Cinnamon star', es: 'Estrella de canela' } },
      { kind: 'emote', id: 'xmas_bell', name: { de: 'Glöckchen', en: 'Jingle bell', es: 'Cascabel' } },
      { kind: 'capecolor', id: 'xmas_berry', name: { de: 'Beerenrot', en: 'Berry red', es: 'Rojo baya' } },
    ],
  }
}

export const useChristmasStore = defineStore('christmas', () => {
  const state = ref<ChristmasState | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  const presents = ref<Presents | null>(null)
  const demo = import.meta.dev && typeof location !== 'undefined' && new URLSearchParams(location.search).has('xmasdemo')
  const now = ref(Date.now())
  if (typeof setInterval === 'function') setInterval(() => (now.value = Date.now()), 60_000)

  const on = computed(() => christmasFeaturesOn(state.value, now.value))
  const today = computed(() => todayDoor(state.value, now.value))
  const opened = computed(() => state.value?.opened ?? [])
  const waiting = computed(() => (on.value ? waitingDoors(state.value, now.value) : 0))
  const found = computed(() => state.value?.gifts.found.length ?? 0)
  const total = computed(() => state.value?.gifts.total ?? GIFT_TOTAL)
  const visible = (id: LauncherGift) => showGift(state.value, id, now.value)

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
    const toasts = useToasts()
    try {
      const r = demo
        ? { door, opened: [...opened.value, door], reward: null }
        : await backend.christmas.openDoor(door)
      if (state.value) {
        const list = [...new Set([...state.value.opened, ...r.opened, door])].sort((a, b) => a - b)
        state.value = { ...state.value, opened: list }
      }
      if (!demo) useTrsStore().capesRevision++
      return { reward: r.reward }
    } catch (e) {
      toasts.error(e)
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

  async function sendPresent(to: string, kind: PresentKind, item: string, paper: Paper) {
    if (demo) {
      if (presents.value) presents.value = { ...presents.value, giftable: presents.value.giftable.filter((g) => !(g.kind === kind && g.id === item)) }
      return
    }
    await backend.christmas.sendPresent(to, kind, item, paper)
    await loadPresents()
  }

  async function unwrap(id: string): Promise<ChristmasReward | null> {
    if (demo) {
      if (presents.value) presents.value = { ...presents.value, incoming: presents.value.incoming.map((p) => (p.id === id ? { ...p, openedAt: new Date().toISOString() } : p)) }
      return null
    }
    const reward = await backend.christmas.unwrapPresent(id)
    await loadPresents()
    useTrsStore().capesRevision++
    return reward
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

  return { state, loading, error, presents, demo, on, today, opened, waiting, found, total, visible, load, openDoor, findGift, loadPresents, sendPresent, unwrap }
})
