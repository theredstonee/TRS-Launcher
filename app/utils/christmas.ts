import { z } from 'zod'
import { localTextSchema } from './halloween'

export const CHRISTMAS_EVENT = 'christmas'
export const DOOR_COUNT = 24
export const GIFT_TOTAL = 12
export const LAUNCHER_GIFTS = ['gift-launcher-1', 'gift-launcher-2', 'gift-launcher-3', 'gift-launcher-4'] as const
export type LauncherGift = (typeof LAUNCHER_GIFTS)[number]
/** Papier 0 bis 2 wie in der API. */
export const PAPERS = ['berry', 'fir', 'gold'] as const
export type Paper = (typeof PAPERS)[number]
export const PRESENT_KINDS = ['sticker', 'emote', 'cape'] as const
export type PresentKind = (typeof PRESENT_KINDS)[number]
export type RewardKind = 'sticker' | 'emote' | 'cape' | 'badge' | 'cosmetic' | 'other'

export const SPRITE_FOR_KIND = { sticker: 'candy', cape: 'gift', emote: 'bell', badge: 'star', cosmetic: 'tree', other: 'gift' } as const

const itemId = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/)
const iso = z.string().max(40).nullable().catch(null).default(null)
const lang = localTextSchema.catch({ de: '', en: '', es: '' })

const rewardSchema = z.object({
  kind: z.enum(['sticker', 'emote', 'cape', 'badge', 'cosmetic', 'other']).catch('other'),
  id: itemId,
  name: lang,
  transferable: z.boolean().catch(false),
  available: z.boolean().catch(true),
})
export type ChristmasReward = z.infer<typeof rewardSchema>

const doorSchema = z.object({
  door: z.number().int().min(1).max(DOOR_COUNT),
  big: z.boolean().catch(false),
  state: z.enum(['open', 'today', 'locked', 'missed']).catch('locked'),
  opensAt: iso,
  openedAt: iso,
  reward: rewardSchema.nullable().catch(null),
})
export type Door = z.infer<typeof doorSchema>

export const christmasStateSchema = z.object({
  active: z.boolean(),
  doorsActive: z.boolean(),
  startsAt: iso,
  endsAt: iso,
  catchUpEndsAt: iso,
  newYearAt: iso,
  today: z.number().int().min(0).max(DOOR_COUNT).catch(0),
  nextDoorAt: iso,
  doors: z.array(doorSchema).max(DOOR_COUNT),
  gifts: z.object({
    total: z.number().int().min(1).max(64),
    found: z.array(itemId).max(64),
    hints: z.array(z.object({ id: itemId, place: z.enum(['web', 'launcher', 'client']).catch('web'), hint: lang })).max(16),
  }),
  badges: z.array(itemId).max(16).catch([]),
  presents: z.object({ unopened: z.number().int().min(0).max(999).catch(0), unwrapFrom: iso, canUnwrap: z.boolean().catch(false) }),
})
export type ChristmasState = z.infer<typeof christmasStateSchema>

export const doorOpenedSchema = z.object({
  door: z.number().int().min(1).max(DOOR_COUNT),
  openedAt: iso,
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
  item: z.object({ id: itemId, name: lang }).nullable().catch(null),
  paper: z.number().int().min(0).max(2).catch(0),
  createdAt: iso,
  openedAt: iso,
  canUnwrap: z.boolean().catch(false),
})
export type Present = z.infer<typeof presentSchema>

export const giftableSchema = z.object({ kind: z.enum(PRESENT_KINDS), id: itemId, name: lang })
export type Giftable = z.infer<typeof giftableSchema>

export const presentsSchema = z.object({
  received: z.array(presentSchema).max(100),
  sent: z.array(presentSchema).max(100),
  unwrapFrom: iso,
  canUnwrap: z.boolean().catch(false),
  giftable: z.array(giftableSchema).max(200),
  friends: z.array(player).max(500),
})
export type Presents = z.infer<typeof presentsSchema>

export const unwrappedSchema = z.object({ present: presentSchema.nullable().catch(null), reward: rewardSchema.nullable().catch(null) })
export type Unwrapped = z.infer<typeof unwrappedSchema>

/** Echtzeit `christmas_updated`: voller Stand wie `GET /v1/me/christmas`. */
export const christmasEventSchemas = [christmasStateSchema.extend({ type: z.literal('christmas_updated') })] as const
export type ChristmasUpdatedEvent = z.infer<(typeof christmasEventSchemas)[0]>

export type DoorState = Door['state']

/** Türchen von heute oder verpasst, die noch zu sind (nur solange die Türchen laufen). */
export function waitingDoors(state: Pick<ChristmasState, 'doorsActive' | 'doors'> | null | undefined): number {
  if (!state?.doorsActive) return 0
  return state.doors.filter((d) => d.state === 'today' || d.state === 'missed').length
}

/** Laufen Geschenke-Suche und Wichteln (Server `active`)? */
export function christmasFeaturesOn(state: Pick<ChristmasState, 'active'> | null | undefined): boolean {
  return state?.active === true
}

/** Dieses Geschenk zeigen? Nur solange die Suche läuft und es noch nicht gefunden ist. */
export function showGift(state: ChristmasState | null | undefined, id: LauncherGift): boolean {
  return !!state && state.active && !state.gifts.found.includes(id)
}

/** Teil in der Oberflächensprache; fehlt der Name, die ID. */
export function giftLabel(item: { id: string; name: { de: string; en: string; es: string } }, locale: string): string {
  const base = locale.toLowerCase().split('-')[0]
  const own = base === 'de' ? item.name.de : base === 'es' ? item.name.es : base === 'en' ? item.name.en : ''
  return own || item.name.en || item.name.de || item.name.es || item.id.replace(/[_-]+/g, ' ')
}
