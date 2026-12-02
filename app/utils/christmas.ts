import { z } from 'zod'
import { localTextSchema } from './halloween'

export const CHRISTMAS_EVENT = 'christmas'
export const DOOR_COUNT = 24
export const GIFT_TOTAL = 12
export const LAUNCHER_GIFTS = ['gift-launcher-1', 'gift-launcher-2', 'gift-launcher-3', 'gift-launcher-4'] as const
export type LauncherGift = (typeof LAUNCHER_GIFTS)[number]
export const BIG_DOORS = [12, 24] as const
export const PAPERS = ['berry', 'fir', 'gold'] as const
export type Paper = (typeof PAPERS)[number]
export const PRESENT_KINDS = ['sticker', 'emote', 'capecolor'] as const
export type PresentKind = (typeof PRESENT_KINDS)[number]

/** Ende der Funktionen: 7. Januar 2027, 0 Uhr in Berlin. */
export const CHRISTMAS_END = '2027-01-06T23:00:00Z'
/** Türchen darf nach dem Ende noch eine Woche nachgeholt werden. */
export const CATCH_UP_MS = 7 * 86_400_000
/** Auspacken ab 24. Dezember, 0 Uhr in Berlin. */
export const UNWRAP_FROM = '2026-12-23T23:00:00Z'

export type RewardKind = 'sticker' | 'emote' | 'capecolor' | 'cape' | 'badge' | 'code' | 'other'

/** Belohnung je Türchen (Vertrag); Namen stehen unter `christmas.rewards.<n>`. */
export const DOOR_REWARDS: readonly RewardKind[] = [
  'sticker', 'capecolor', 'emote', 'sticker', 'capecolor', 'badge', 'sticker', 'emote', 'capecolor', 'sticker', 'code', 'cape',
  'sticker', 'emote', 'capecolor', 'sticker', 'badge', 'emote', 'capecolor', 'sticker', 'emote', 'code', 'sticker', 'cape',
]

export const SPRITE_FOR_KIND = { sticker: 'candy', capecolor: 'gift', cape: 'gift', emote: 'bell', badge: 'star', code: 'tree', other: 'gift' } as const

const itemId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/)
const iso = z.string().max(40).nullable().catch(null).default(null)

export const christmasStateSchema = z.object({
  active: z.boolean(),
  endsAt: iso,
  catchUpUntil: iso,
  today: z.number().int().min(1).max(DOOR_COUNT).nullable().catch(null),
  opened: z.array(z.number().int().min(1).max(DOOR_COUNT)).max(DOOR_COUNT),
  gifts: z.object({
    total: z.number().int().min(1).max(64),
    found: z.array(itemId).max(64),
    nextHint: localTextSchema.nullable().catch(null),
  }),
  badges: z.array(itemId).max(16).catch([]),
  unwrapFrom: iso,
  waiting: z.number().int().min(0).max(999).catch(0),
})
export type ChristmasState = z.infer<typeof christmasStateSchema>

const rewardSchema = z.object({
  kind: z.enum(['sticker', 'emote', 'capecolor', 'cape', 'badge', 'code', 'other']).catch('other'),
  id: itemId,
  name: localTextSchema.catch({ de: '', en: '', es: '' }),
})
export type ChristmasReward = z.infer<typeof rewardSchema>

export const doorOpenedSchema = z.object({
  door: z.number().int().min(1).max(DOOR_COUNT),
  opened: z.array(z.number().int().min(1).max(DOOR_COUNT)).max(DOOR_COUNT),
  reward: rewardSchema.nullable().catch(null),
})
export type DoorOpened = z.infer<typeof doorOpenedSchema>

export const giftFoundSchema = z.object({
  found: z.array(itemId).max(64),
  count: z.number().int().min(0).max(64),
  complete: z.boolean(),
  badge: itemId.nullable().catch(null),
  cape: itemId.nullable().catch(null),
})
export type GiftFound = z.infer<typeof giftFoundSchema>

const player = z.object({ uuid: z.string().max(40), name: z.string().max(40) })

export const presentSchema = z.object({
  id: z.string().max(40),
  from: player.nullable().catch(null),
  to: player.nullable().catch(null),
  kind: z.enum(PRESENT_KINDS),
  itemId,
  name: localTextSchema.catch({ de: '', en: '', es: '' }),
  paper: z.enum(PAPERS).catch('berry'),
  createdAt: iso,
  openedAt: iso,
})
export type Present = z.infer<typeof presentSchema>

export const giftableSchema = z.object({ kind: z.enum(PRESENT_KINDS), id: itemId, name: localTextSchema.catch({ de: '', en: '', es: '' }) })
export type Giftable = z.infer<typeof giftableSchema>

export const presentsSchema = z.object({
  incoming: z.array(presentSchema).max(100),
  outgoing: z.array(presentSchema).max(100),
  giftable: z.array(giftableSchema).max(200),
})
export type Presents = z.infer<typeof presentsSchema>

export const christmasRewardSchema = rewardSchema.nullable()

const BERLIN_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' })

/** Kalendertag in Berlin als `YYYY-MM-DD`. */
export function berlinDate(now = Date.now()): string {
  return BERLIN_DAY.format(now)
}

/** Heutiges Türchen: Server zuerst, sonst nach dem Berliner Tag (ab 24.12. zählen alle). */
export function todayDoor(state: Pick<ChristmasState, 'today'> | null | undefined, now = Date.now()): number | null {
  if (state?.today) return state.today
  const [y, m, d] = berlinDate(now).split('-').map(Number) as [number, number, number]
  if (y === 2026 && m === 12) return Math.min(d, DOOR_COUNT)
  if ((y === 2026 && m > 12) || y > 2026) return DOOR_COUNT
  return null
}

export type DoorState = 'open' | 'today' | 'missed' | 'locked'

/** Zustand eines Türchens: offen, heute dran, verpasst (nachholbar) oder noch zu. */
export function doorState(n: number, today: number | null, opened: readonly number[]): DoorState {
  if (opened.includes(n)) return 'open'
  if (today === null || n > today) return 'locked'
  return n === today ? 'today' : 'missed'
}

/** Ungeöffnete Türchen, die heute oder verpasst bereitliegen. */
export function waitingDoors(state: Pick<ChristmasState, 'today' | 'opened'> | null | undefined, now = Date.now()): number {
  if (!state) return 0
  const today = todayDoor(state, now)
  if (today === null) return 0
  let n = 0
  for (let door = 1; door <= today; door++) if (!state.opened.includes(door)) n++
  return n
}

/** Laufen Adventskalender und Geschenke-Suche gerade (Server `active`, vor Ende + Nachholfrist)? */
export function christmasFeaturesOn(state: Pick<ChristmasState, 'active' | 'endsAt'> | null | undefined, now = Date.now()): boolean {
  if (!state?.active) return false
  const end = Date.parse(state.endsAt ?? CHRISTMAS_END)
  return now < (Number.isFinite(end) ? end : Date.parse(CHRISTMAS_END)) + CATCH_UP_MS
}

/** Dieses Geschenk zeigen? Nur solange die Suche läuft und es noch nicht gefunden ist. */
export function showGift(state: ChristmasState | null | undefined, id: LauncherGift, now = Date.now()): boolean {
  return !!state && christmasFeaturesOn(state, now) && !state.gifts.found.includes(id)
}

/** Dürfen Pakete schon ausgepackt werden? */
export function canUnwrap(state: Pick<ChristmasState, 'unwrapFrom'> | null | undefined, now = Date.now()): boolean {
  const from = Date.parse(state?.unwrapFrom ?? UNWRAP_FROM)
  return now >= (Number.isFinite(from) ? from : Date.parse(UNWRAP_FROM))
}

/** Teil in einem anderen Block der Geschenke-Liste wiederfinden (Name in der Oberflächensprache oder ID). */
export function giftLabel(item: { id: string; name: { de: string; en: string; es: string } }, locale: string): string {
  const base = locale.toLowerCase().split('-')[0]
  const own = base === 'de' ? item.name.de : base === 'es' ? item.name.es : base === 'en' ? item.name.en : ''
  return own || item.name.en || item.name.de || item.name.es || item.id.replace(/[_-]+/g, ' ')
}
