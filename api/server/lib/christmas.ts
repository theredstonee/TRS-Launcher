import { randomBytes } from 'node:crypto'
import {
  CHRISTMAS_CATCHUP_END_ISO,
  CHRISTMAS_CATCHUP_END_MS,
  CHRISTMAS_END_ISO,
  CHRISTMAS_END_MS,
  CHRISTMAS_EVENT,
  CHRISTMAS_START_MS,
  DOORS,
  DOOR_TOTAL,
  GIFTS,
  GIFT_IDS,
  GIFT_TOTAL,
  NEWYEAR_END_MS,
  NEWYEAR_ISO,
  NEWYEAR_START_MS,
  STAR_CAPE,
  UNWRAP_FROM_DAY,
  christmasRewardName,
  doorDef,
  doorOpensAt,
  isChristmasBadge,
  isGiftId,
  isTransferable,
  todayDoor,
  type ChristmasBadgeId,
  type GiftPlace,
  type PresentKind,
  type RewardKind,
} from '../../shared/christmas'
import type { Lang3 } from '../../shared/halloween'
import { christmasBadgesOf } from './badge-lookup'
import { grantCape } from './capes'
import type { AppContext } from './context'
import { grantCosmetic } from './cosmetics'
import { all, one, run, tx } from './db'
import { ApiError, conflict, forbidden, notFound } from './errors'
import { areFriends, friendUuids, hasBlocked } from './friends'
import { berlinDay, grantSticker, ownsSticker } from './halloween'
import { emitCape, emitCosmetics } from './playerevents'
import { getUser } from './users'

export interface RewardView {
  kind: RewardKind
  id: string
  name: Lang3
  transferable: boolean
  /** `false` = das Teil ist noch nicht eingespielt und kommt automatisch nach. */
  available: boolean
}

export interface DoorView {
  door: number
  big: boolean
  state: 'open' | 'today' | 'locked' | 'missed'
  opensAt: string
  openedAt: string | null
  reward: RewardView | null
}

export interface PlayerRef {
  uuid: string
  name: string
}

export interface PresentView {
  id: string
  from: PlayerRef
  to: PlayerRef
  kind: PresentKind
  /** Für den Empfänger erst nach dem Auspacken sichtbar. */
  item: { id: string, name: Lang3 } | null
  paper: number
  createdAt: string
  openedAt: string | null
  canUnwrap: boolean
}

export interface ChristmasView {
  active: boolean
  doorsActive: boolean
  startsAt: string
  endsAt: string
  catchUpEndsAt: string
  newYearAt: string
  today: number
  nextDoorAt: string | null
  doors: DoorView[]
  gifts: {
    total: number
    found: string[]
    hints: { id: string, place: GiftPlace, hint: Lang3 }[]
  }
  badges: string[]
  presents: { unopened: number, unwrapFrom: string, canUnwrap: boolean }
}

const iso = (t: number) => new Date(t).toISOString()
const MAX_UNOPENED = 30

// ---------------------------------------------------------------- Zeit

export { doorOpensAt, todayDoor }

export function unwrapOpen(ms: number): boolean {
  return berlinDay(ms) >= UNWRAP_FROM_DAY
}

// ---------------------------------------------------------------- Aktiv

function eventOn(ctx: AppContext, uuid: string): boolean {
  return one(
    ctx.db,
    `SELECT 1 AS x FROM events e WHERE e.id = ? AND (e.enabled = 1 OR EXISTS
       (SELECT 1 FROM event_players p WHERE p.event_id = e.id AND p.player_uuid = ?))`,
    CHRISTMAS_EVENT, uuid,
  ) !== undefined
}

/** Geschenke-Suche, Wichteln, Abzeichen: Event an und vor dem Ende. */
export function christmasFeaturesActive(ctx: AppContext, uuid: string): boolean {
  return ctx.now() < CHRISTMAS_END_MS && eventOn(ctx, uuid)
}

/** Türchen: wie oben, plus 7 Tage Nachholzeit. */
export function christmasDoorsActive(ctx: AppContext, uuid: string): boolean {
  return ctx.now() < CHRISTMAS_CATCHUP_END_MS && eventOn(ctx, uuid)
}

// ---------------------------------------------------------------- Teile

function itemExists(ctx: AppContext, kind: RewardKind, id: string): boolean {
  if (kind === 'badge') return true
  if (kind === 'sticker') return one(ctx.db, 'SELECT 1 AS x FROM stickers WHERE id = ?', id) !== undefined
  if (kind === 'emote') return one(ctx.db, "SELECT 1 AS x FROM cosmetics WHERE id = ? AND slot = 'emote' AND retired = 0", id) !== undefined
  if (kind === 'cape') return one(ctx.db, "SELECT 1 AS x FROM capes WHERE id = ? AND kind = 'builtin' AND retired = 0", id) !== undefined
  return one(ctx.db, "SELECT 1 AS x FROM cosmetics WHERE id = ? AND kind = 'builtin' AND retired = 0", id) !== undefined
}

function owns(ctx: AppContext, uuid: string, kind: RewardKind, id: string): boolean {
  if (kind === 'badge') return one(ctx.db, 'SELECT 1 AS x FROM user_badges WHERE uuid = ? AND badge = ?', uuid, id) !== undefined
  if (kind === 'sticker') return ownsSticker(ctx, uuid, id)
  if (kind === 'cape') return one(ctx.db, 'SELECT 1 AS x FROM user_capes WHERE uuid = ? AND cape_id = ?', uuid, id) !== undefined
  return one(ctx.db, 'SELECT 1 AS x FROM user_cosmetics WHERE uuid = ? AND cosmetic_id = ?', uuid, id) !== undefined
}

export function grantBadgeId(ctx: AppContext, uuid: string, id: ChristmasBadgeId): boolean {
  return run(
    ctx.db,
    'INSERT INTO user_badges (uuid, badge, granted_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
    uuid, id, ctx.now(),
  ) > 0
}

function grantItem(ctx: AppContext, uuid: string, kind: RewardKind, id: string): boolean {
  if (kind === 'badge') return isChristmasBadge(id) && grantBadgeId(ctx, uuid, id)
  if (kind === 'sticker') return grantSticker(ctx, uuid, id, 'reward')
  if (kind === 'cape') return grantCape(ctx, uuid, id, 'reward')
  return grantCosmetic(ctx, uuid, id, 'reward')
}

function rewardView(ctx: AppContext, kind: RewardKind, id: string): RewardView {
  return {
    kind,
    id,
    name: christmasRewardName(kind, id) ?? { de: id, en: id, es: id },
    transferable: isTransferable(kind, id),
    available: itemExists(ctx, kind, id),
  }
}

// ---------------------------------------------------------------- Sicht

function doorRows(ctx: AppContext, uuid: string): Map<number, { opened_at: number }> {
  return new Map(
    all<{ door: number, opened_at: number }>(ctx.db, 'SELECT door, opened_at FROM advent_doors WHERE uuid = ?', uuid)
      .map((r) => [r.door, r]),
  )
}

function foundGifts(ctx: AppContext, uuid: string): string[] {
  const set = new Set(all<{ gift: string }>(ctx.db, 'SELECT gift FROM christmas_gifts WHERE uuid = ?', uuid).map((r) => r.gift))
  return GIFT_IDS.filter((g) => set.has(g))
}

function unopenedCount(ctx: AppContext, uuid: string): number {
  return one<{ n: number }>(ctx.db, 'SELECT COUNT(*) AS n FROM christmas_presents WHERE to_uuid = ? AND opened_at IS NULL', uuid)?.n ?? 0
}

export function christmasView(ctx: AppContext, uuid: string): ChristmasView {
  const t = ctx.now()
  const today = todayDoor(t)
  const rows = doorRows(ctx, uuid)
  const doors = DOORS.map((def): DoorView => {
    const row = rows.get(def.door)
    const state = row ? 'open' : def.door > today ? 'locked' : def.door === today ? 'today' : 'missed'
    return {
      door: def.door,
      big: def.big,
      state,
      opensAt: iso(doorOpensAt(def.door)),
      openedAt: row ? iso(row.opened_at) : null,
      reward: row ? rewardView(ctx, def.kind, def.id) : null,
    }
  })
  return {
    active: christmasFeaturesActive(ctx, uuid),
    doorsActive: christmasDoorsActive(ctx, uuid),
    startsAt: iso(CHRISTMAS_START_MS),
    endsAt: CHRISTMAS_END_ISO,
    catchUpEndsAt: CHRISTMAS_CATCHUP_END_ISO,
    newYearAt: NEWYEAR_ISO,
    today,
    nextDoorAt: today >= DOOR_TOTAL ? null : iso(doorOpensAt(today + 1)),
    doors,
    gifts: {
      total: GIFT_TOTAL,
      found: foundGifts(ctx, uuid),
      hints: GIFTS.map((g) => ({ id: g.id, place: g.place, hint: g.hint })),
    },
    badges: christmasBadgesOf(ctx, uuid),
    presents: { unopened: unopenedCount(ctx, uuid), unwrapFrom: iso(doorOpensAt(24)), canUnwrap: unwrapOpen(t) },
  }
}

export function notifyChristmas(ctx: AppContext, uuid: string): void {
  if (ctx.events.wants(uuid)) ctx.events.publish(uuid, { type: 'christmas_updated', ...christmasView(ctx, uuid) }, { meOnly: true })
}

// ---------------------------------------------------------------- Abzeichen

/**
 * `christmas2026` bei jeder Anmeldung im Event-Zeitraum, `newyear2026` für alle, die in der ersten halben Stunde des
 * neuen Jahres online sind. Gibt `true` zurück, wenn etwas neu vergeben wurde.
 */
export function ensureChristmasBadges(ctx: AppContext, uuid: string): boolean {
  if (!christmasFeaturesActive(ctx, uuid)) return false
  let added = grantBadgeId(ctx, uuid, 'christmas2026')
  const t = ctx.now()
  if (t >= NEWYEAR_START_MS && t < NEWYEAR_END_MS && grantBadgeId(ctx, uuid, 'newyear2026')) added = true
  if (added) notifyChristmas(ctx, uuid)
  return added
}

// ---------------------------------------------------------------- Türchen

export interface DoorOpenResult {
  door: number
  openedAt: string
  reward: RewardView
}

/**
 * Türchen öffnen (`POST /v1/me/christmas/doors/{n}`): `404 door_unknown`, `403 event_inactive` (auch nach der Nachholzeit),
 * `409 door_early` (+ `opensAt`), `409 door_opened`. Verpasste Türchen lassen sich bis zum Ende der Nachholzeit öffnen.
 */
export function openDoor(ctx: AppContext, uuid: string, n: number): DoorOpenResult {
  const def = doorDef(n)
  if (!def) throw notFound('door_unknown', 'Unknown door')
  if (!christmasDoorsActive(ctx, uuid)) throw forbidden('event_inactive', 'The advent calendar is not active for you')
  const t = ctx.now()
  if (n > todayDoor(t)) throw new ApiError(409, 'door_early', `Door ${n} opens on 12/${n}`, { opensAt: iso(doorOpensAt(n)) })
  const open = tx(ctx.db, () => {
    const added = run(
      ctx.db,
      'INSERT INTO advent_doors (uuid, door, opened_at, pending) VALUES (?, ?, ?, 0) ON CONFLICT DO NOTHING',
      uuid, n, t,
    )
    if (added === 0) return false
    if (itemExists(ctx, def.kind, def.id)) grantItem(ctx, uuid, def.kind, def.id)
    else run(ctx.db, 'UPDATE advent_doors SET pending = 1 WHERE uuid = ? AND door = ?', uuid, n)
    return true
  })
  if (!open) throw conflict('door_opened', 'This door is already open')
  notifyChristmas(ctx, uuid)
  return { door: n, openedAt: iso(t), reward: rewardView(ctx, def.kind, def.id) }
}

// ---------------------------------------------------------------- Geschenke-Suche

export interface GiftFindResult {
  found: string[]
  count: number
  complete: boolean
  reward?: { badge: 'gifthunter', cape: string }
}

function grantHunter(ctx: AppContext, uuid: string): boolean {
  const badge = grantBadgeId(ctx, uuid, 'gifthunter')
  let cape = false
  if (itemExists(ctx, 'cape', STAR_CAPE.id)) cape = grantCape(ctx, uuid, STAR_CAPE.id, 'reward')
  else console.warn(`[trs-api] christmas: cape ${STAR_CAPE.id} missing – granted once it exists (next start)`)
  return badge || cape
}

/** Geschenk gefunden (`POST /v1/me/christmas/gifts/{id}`). Idempotent; das 12. gibt Abzeichen + Umhang. */
export function findGift(ctx: AppContext, uuid: string, id: string): GiftFindResult {
  if (!isGiftId(id)) throw notFound('gift_unknown', 'Unknown gift')
  if (!christmasFeaturesActive(ctx, uuid)) throw forbidden('event_inactive', 'Christmas is not active for you')
  const added = tx(ctx.db, () => {
    const n = run(
      ctx.db,
      'INSERT INTO christmas_gifts (uuid, gift, found_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING',
      uuid, id, ctx.now(),
    )
    if (n > 0 && foundGifts(ctx, uuid).length >= GIFT_TOTAL) grantHunter(ctx, uuid)
    return n > 0
  })
  const found = foundGifts(ctx, uuid)
  const complete = found.length >= GIFT_TOTAL
  if (added) notifyChristmas(ctx, uuid)
  return {
    found,
    count: found.length,
    complete,
    ...(added && complete ? { reward: { badge: 'gifthunter' as const, cape: STAR_CAPE.id } } : {}),
  }
}

// ---------------------------------------------------------------- Wichteln

function refOf(ctx: AppContext, uuid: string): PlayerRef {
  return { uuid, name: getUser(ctx, uuid)?.name ?? uuid }
}

interface PresentRow {
  id: string
  from_uuid: string
  to_uuid: string
  kind: PresentKind
  item_id: string
  paper: number
  created_at: number
  opened_at: number | null
}

function presentView(ctx: AppContext, r: PresentRow, viewer: string): PresentView {
  const reveal = r.from_uuid === viewer || r.opened_at !== null
  return {
    id: r.id,
    from: refOf(ctx, r.from_uuid),
    to: refOf(ctx, r.to_uuid),
    kind: r.kind,
    item: reveal ? { id: r.item_id, name: christmasRewardName(r.kind, r.item_id) ?? { de: r.item_id, en: r.item_id, es: r.item_id } } : null,
    paper: r.paper,
    createdAt: iso(r.created_at),
    openedAt: r.opened_at === null ? null : iso(r.opened_at),
    canUnwrap: r.to_uuid === viewer && r.opened_at === null && unwrapOpen(ctx.now()),
  }
}

export interface Giftable {
  kind: PresentKind
  id: string
  name: Lang3
}

/** Übertragbare Teile, die `uuid` gerade besitzt (Zeilen, ohne Team-Sonderrecht). */
function giftableOf(ctx: AppContext, uuid: string): Giftable[] {
  return DOORS
    .filter((d) => isTransferable(d.kind, d.id) && owns(ctx, uuid, d.kind, d.id))
    .map((d) => ({ kind: d.kind as PresentKind, id: d.id, name: d.name }))
}

export function listPresents(ctx: AppContext, uuid: string): {
  received: PresentView[]
  sent: PresentView[]
  unwrapFrom: string
  canUnwrap: boolean
  giftable: Giftable[]
  friends: PlayerRef[]
} {
  const received = all<PresentRow>(
    ctx.db,
    'SELECT * FROM christmas_presents WHERE to_uuid = ? ORDER BY (opened_at IS NOT NULL), created_at DESC LIMIT 100',
    uuid,
  )
  const sent = all<PresentRow>(ctx.db, 'SELECT * FROM christmas_presents WHERE from_uuid = ? ORDER BY created_at DESC LIMIT 100', uuid)
  return {
    received: received.map((r) => presentView(ctx, r, uuid)),
    sent: sent.map((r) => presentView(ctx, r, uuid)),
    unwrapFrom: iso(doorOpensAt(24)),
    canUnwrap: unwrapOpen(ctx.now()),
    giftable: giftableOf(ctx, uuid),
    friends: friendUuids(ctx, uuid).map((u) => refOf(ctx, u)).sort((a, b) => a.name.localeCompare(b.name)),
  }
}

export interface PresentInput {
  to: string
  kind: PresentKind
  item: string
  paper: number
}

/**
 * Geschenk an einen Freund (`POST /v1/me/christmas/presents`): das Teil wandert – es wird dem Schenker entzogen und liegt
 * verpackt beim Empfänger, bis der es ab dem 24.12. auspackt. Nur übertragbare Teile (Sticker, Emotes, Umhang-Farben).
 */
export function sendPresent(ctx: AppContext, uuid: string, input: PresentInput): PresentView {
  if (!christmasFeaturesActive(ctx, uuid)) throw forbidden('event_inactive', 'Christmas is not active for you')
  if (input.to === uuid) throw new ApiError(400, 'invalid_recipient', 'You cannot send a present to yourself')
  if (!isTransferable(input.kind, input.item)) throw new ApiError(400, 'not_transferable', 'This item cannot be given away')
  if (!getUser(ctx, input.to)) throw notFound('player_not_found', 'Player not found')
  if (!areFriends(ctx, uuid, input.to) || hasBlocked(ctx, uuid, input.to) || hasBlocked(ctx, input.to, uuid)) {
    throw forbidden('not_friends', 'You can only send presents to friends')
  }
  const id = randomBytes(12).toString('hex')
  const t = ctx.now()
  const row: PresentRow = { id, from_uuid: uuid, to_uuid: input.to, kind: input.kind, item_id: input.item, paper: input.paper, created_at: t, opened_at: null }
  const touched = tx(ctx.db, () => {
    if (!owns(ctx, uuid, input.kind, input.item)) throw new ApiError(409, 'not_owned', 'You do not own this item')
    if (owns(ctx, input.to, input.kind, input.item)) throw new ApiError(409, 'recipient_owns', 'Your friend already owns this item')
    if (unopenedCount(ctx, input.to) >= MAX_UNOPENED) throw new ApiError(409, 'inbox_full', 'Your friend has too many unopened presents')
    let capeChanged = false
    let cosmeticChanged = false
    if (input.kind === 'sticker') run(ctx.db, 'DELETE FROM user_stickers WHERE uuid = ? AND sticker = ?', uuid, input.item)
    else if (input.kind === 'cape') {
      run(ctx.db, 'DELETE FROM user_capes WHERE uuid = ? AND cape_id = ?', uuid, input.item)
      capeChanged = run(ctx.db, 'UPDATE users SET active_cape_id = NULL WHERE uuid = ? AND active_cape_id = ?', uuid, input.item) > 0
    } else {
      run(ctx.db, 'DELETE FROM user_cosmetics WHERE uuid = ? AND cosmetic_id = ?', uuid, input.item)
      cosmeticChanged = run(ctx.db, 'DELETE FROM equipped_cosmetics WHERE uuid = ? AND cosmetic_id = ?', uuid, input.item) > 0
    }
    run(
      ctx.db,
      'INSERT INTO christmas_presents (id, from_uuid, to_uuid, kind, item_id, paper, created_at, opened_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)',
      id, uuid, input.to, input.kind, input.item, input.paper, t,
    )
    return { capeChanged, cosmeticChanged }
  })
  if (touched.capeChanged) emitCape(ctx, uuid)
  if (touched.cosmeticChanged) emitCosmetics(ctx, uuid)
  notifyChristmas(ctx, uuid)
  notifyChristmas(ctx, input.to)
  return presentView(ctx, row, uuid)
}

/**
 * Auspacken (`POST /v1/me/christmas/presents/{id}/unwrap`): nur der Empfänger, ab 24.12. (Berliner Tag).
 * `404 present_not_found`, `409 too_early` (+ `opensAt`), `409 already_opened`, `409 item_unavailable`.
 */
export function unwrapPresent(ctx: AppContext, uuid: string, id: string): { present: PresentView, reward: RewardView } {
  const t = ctx.now()
  const row = one<PresentRow>(ctx.db, 'SELECT * FROM christmas_presents WHERE id = ? AND to_uuid = ?', id, uuid)
  if (!row) throw notFound('present_not_found', 'Present not found')
  if (row.opened_at !== null) throw conflict('already_opened', 'This present is already unwrapped')
  if (!unwrapOpen(t)) throw new ApiError(409, 'too_early', 'Presents can be unwrapped from December 24', { opensAt: iso(doorOpensAt(24)) })
  if (!itemExists(ctx, row.kind, row.item_id)) throw conflict('item_unavailable', 'This item is not available right now')
  tx(ctx.db, () => {
    const n = run(ctx.db, 'UPDATE christmas_presents SET opened_at = ? WHERE id = ? AND opened_at IS NULL', t, id)
    if (n === 0) throw conflict('already_opened', 'This present is already unwrapped')
    grantItem(ctx, uuid, row.kind, row.item_id)
  })
  notifyChristmas(ctx, uuid)
  notifyChristmas(ctx, row.from_uuid)
  const fresh = { ...row, opened_at: t }
  return { present: presentView(ctx, fresh, uuid), reward: rewardView(ctx, row.kind, row.item_id) }
}

// ---------------------------------------------------------------- Start

// Geschenke nachliefern
export function deliverUnopenedPresents(ctx: AppContext): number {
  const t = ctx.now()
  if (t < CHRISTMAS_CATCHUP_END_MS) return 0
  let n = 0
  for (const row of all<PresentRow>(ctx.db, 'SELECT * FROM christmas_presents WHERE opened_at IS NULL')) {
    if (!itemExists(ctx, row.kind, row.item_id)) continue
    tx(ctx.db, () => {
      if (run(ctx.db, 'UPDATE christmas_presents SET opened_at = ? WHERE id = ? AND opened_at IS NULL', t, row.id) === 0) return
      grantItem(ctx, row.to_uuid, row.kind, row.item_id)
      n++
    })
  }
  return n
}

/**
 * Beim Start: Türchen-Teile nachreichen, die beim Öffnen noch fehlten, und den Umhang „Sternenträger“ für alle, die
 * 12 Geschenke haben. Gibt die Zahl der Nachträge zurück.
 */
export function grantPendingChristmasRewards(ctx: AppContext): number {
  let n = 0
  for (const r of all<{ uuid: string, door: number }>(ctx.db, 'SELECT uuid, door FROM advent_doors WHERE pending = 1')) {
    const def = doorDef(r.door)
    if (!def || !itemExists(ctx, def.kind, def.id)) continue
    grantItem(ctx, r.uuid, def.kind, def.id)
    run(ctx.db, 'UPDATE advent_doors SET pending = 0 WHERE uuid = ? AND door = ?', r.uuid, r.door)
    n++
  }
  if (itemExists(ctx, 'cape', STAR_CAPE.id)) {
    const hunters = all<{ uuid: string }>(
      ctx.db,
      `SELECT uuid FROM christmas_gifts WHERE gift IN (${GIFT_IDS.map(() => '?').join(', ')}) GROUP BY uuid HAVING COUNT(*) >= ?`,
      ...GIFT_IDS, GIFT_TOTAL,
    )
    for (const h of hunters) if (grantCape(ctx, h.uuid, STAR_CAPE.id, 'reward')) n++
  }
  return n
}
