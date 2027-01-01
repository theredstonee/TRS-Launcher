import { CHRISTMAS_TEXTS } from '~/utils/christmas-i18n'

export type Lang3 = { de: string, en: string, es: string }

export interface ChristmasReward {
  kind: 'sticker' | 'emote' | 'cape' | 'badge' | 'cosmetic'
  id: string
  name: Lang3
  transferable: boolean
  available: boolean
}

export interface ChristmasDoor {
  door: number
  big: boolean
  state: 'open' | 'today' | 'locked' | 'missed'
  opensAt: string
  openedAt: string | null
  reward: ChristmasReward | null
}

export interface ChristmasMe {
  active: boolean
  doorsActive: boolean
  startsAt: string
  endsAt: string
  catchUpEndsAt: string
  newYearAt: string
  today: number
  nextDoorAt: string | null
  doors: ChristmasDoor[]
  gifts: { total: number, found: string[], hints: { id: string, place: 'web' | 'launcher' | 'client', hint: Lang3 }[] }
  badges: string[]
  presents: { unopened: number, unwrapFrom: string, canUnwrap: boolean }
}

export interface ChristmasToast {
  title: string
  text: string
  at: number
}

const LOOK_KEY = 'trs-event-look'
let inflight: Promise<ChristmasMe | null> | null = null

function readStore(key: string): string | null {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}

export function errorCodeOf(e: unknown): string {
  const d = (e as { data?: { error?: { code?: string } } }).data
  return d?.error?.code ?? ''
}

// Weihnachten 2026 (API §45): Event an (global), Look (Event an, nicht gesperrt, eigener Schalter), Spielstand.
export function useChristmas() {
  const { lang } = useLang()
  const { data: events } = usePublicEvents()
  const on = computed(() => events.value?.events.some((e: { id: string, active: boolean }) => e.id === 'christmas' && e.active) ?? false)
  const open = computed(() => on.value && events.value?.events.find((e) => e.id === 'christmas')?.look !== false)
  const t = computed(() => CHRISTMAS_TEXTS[lang.value] ?? CHRISTMAS_TEXTS.en)
  const lookPref = useState<boolean>('xm-look-pref', () => true)
  const prefsLoaded = useState<boolean>('xm-prefs', () => false)
  const me = useState<ChristmasMe | null>('xm-me', () => null)
  const meLoaded = useState<boolean>('xm-me-loaded', () => false)
  const toast = useState<ChristmasToast | null>('xm-toast', () => null)
  const { account, load, api, loginUrl } = useAccount()

  const look = computed(() => {
    if (!open.value || !lookPref.value) return false
    const allowed = account.value?.eventLook
    return !Array.isArray(allowed) || allowed.includes('christmas')
  })

  function loadPrefs(): void {
    if (prefsLoaded.value || import.meta.server) return
    prefsLoaded.value = true
    lookPref.value = readStore(LOOK_KEY) !== '0'
  }

  function setLook(v: boolean): void {
    lookPref.value = v
    try {
      localStorage.setItem(LOOK_KEY, v ? '1' : '0')
    } catch {
      // privater Modus
    }
  }

  function say(title: string, text: string): void {
    toast.value = { title, text, at: Date.now() }
  }

  function refresh(): Promise<ChristmasMe | null> {
    inflight ??= doRefresh().finally(() => {
      inflight = null
    })
    return inflight
  }

  async function doRefresh(): Promise<ChristmasMe | null> {
    const acc = await load()
    if (!acc) {
      me.value = null
      meLoaded.value = true
      return null
    }
    try {
      me.value = await api<ChristmasMe>('/v1/me/christmas')
    } catch {
      me.value = null
    } finally {
      meLoaded.value = true
    }
    return me.value
  }

  async function findGift(id: string): Promise<boolean> {
    const acc = await load()
    if (!acc) {
      say(t.value.toastTitle, t.value.loginTitle)
      return false
    }
    try {
      const r = await api<{ found: string[], count: number, complete: boolean }>(`/v1/me/christmas/gifts/${encodeURIComponent(id)}`, { method: 'POST' })
      if (me.value) me.value = { ...me.value, gifts: { ...me.value.gifts, found: r.found } }
      say(t.value.toastTitle, r.complete ? t.value.giftAll : t.value.giftFound.replace('{n}', String(r.count)))
      void refresh()
      return true
    } catch (e) {
      const code = errorCodeOf(e)
      if (code === 'event_inactive') say(t.value.toastTitle, t.value.inactive)
      else if (code !== 'rate_limited') say(t.value.toastTitle, t.value.error)
      return false
    }
  }

  return { on, open, look, lookPref, t, lang, loadPrefs, setLook, me, meLoaded, account, refresh, findGift, toast, say, api, load, loginUrl }
}
