import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { PNG } from 'pngjs'
import { describe, expect, it } from 'vitest'
import {
  CHRISTMAS_BADGE_IDS,
  CHRISTMAS_COLOR_CAPE_IDS,
  CHRISTMAS_STICKERS,
  DOORS,
  GIFT_IDS,
  STAR_CAPE,
  isTransferable,
} from '../shared/christmas'
import { loadBuiltinCosmetics, loadBuiltins } from '../server/lib/builtin'
import { seedBuiltinCosmetics } from '../server/lib/cosmetics'
import { catalog, seedBuiltins, type BuiltinCape } from '../server/lib/capes'
import { assertStickerUsable } from '../server/lib/halloween'
import {
  deliverUnopenedPresents,
  christmasView,
  doorOpensAt,
  ensureChristmasBadges,
  findGift,
  grantPendingChristmasRewards,
  listPresents,
  openDoor,
  sendPresent,
  todayDoor,
  unwrapPresent,
} from '../server/lib/christmas'
import { ownedEmotes } from '../server/lib/cosmetics'
import { all, one } from '../server/lib/db'
import { ownedStickers } from '../server/lib/halloween'
import { addEventPlayer, lookEventsFor, pushEndedLooks, setEventEnabled } from '../server/lib/liveevents'
import { lookupPlayers } from '../server/lib/lookup'
import { MIGRATIONS, migrateChristmas2026 } from '../server/lib/migrations'
import { halloweenView } from '../server/lib/halloween'
import { autoLook } from '../server/lib/mail/theme'
import eventsRoute from '../server/routes/v1/events/index.get'
import badgesRoute from '../server/routes/v1/badges/index.get'
import badgeFile from '../server/routes/v1/badges/[file].get'
import doorRoute from '../server/routes/v1/me/christmas/doors/[n].post'
import christmasRoute from '../server/routes/v1/me/christmas/index.get'
import giftRoute from '../server/routes/v1/me/christmas/gifts/[id].post'
import presentsPost from '../server/routes/v1/me/christmas/presents/index.post'
import unwrapRoute from '../server/routes/v1/me/christmas/presents/[id]/unwrap.post'
import meRoute from '../server/routes/v1/me/index.get'
import { befriend, code, listen, players } from './chathelpers'
import { callRoute } from './circuithelpers'
import { ADMIN, login, makeEnv, solidPng, type TestEnv } from './helpers'

const auth = (token: string) => ({ authorization: `Bearer ${token}`, 'content-type': 'application/json' })
/** Mi., 2.12.2026 13:00 Berlin. */
const DEC2 = Date.UTC(2026, 11, 2, 12, 0, 0)
const DEC24 = Date.UTC(2026, 11, 24, 12, 0, 0)

function rewardCapes(): BuiltinCape[] {
  const ids = [...DOORS.filter((d) => d.kind === 'cape').map((d) => d.id), STAR_CAPE.id]
  return ids.map((id, i) => ({
    id, name: id, unlock: 'admin' as const, reward: 'christmas2026', sort: i, scale: 2, frames: 1, frameTimeMs: null,
    png: solidPng(128, 64, [20, 90, 60, 255]),
  }))
}

function env(opts: { on?: boolean, capes?: boolean, at?: number } = {}): TestEnv {
  const e = makeEnv()
  e.clock.t = opts.at ?? DEC2
  if (opts.capes !== false) seedBuiltins(e.ctx, rewardCapes())
  if (opts.on !== false) setEventEnabled(e.ctx, ADMIN, 'christmas', true)
  return e
}

const badgeRows = (e: TestEnv, uuid: string) =>
  all<{ badge: string }>(e.ctx.db, 'SELECT badge FROM user_badges WHERE uuid = ? ORDER BY badge', uuid).map((r) => r.badge)

describe('migration 55: christmas 2026', () => {
  it('creates the tables, seeds 8 stickers and the event (off), is idempotent', () => {
    const e = makeEnv()
    for (const t of ['advent_doors', 'christmas_gifts', 'christmas_presents']) {
      expect(one(e.ctx.db, "SELECT 1 AS x FROM sqlite_master WHERE type = 'table' AND name = ?", t)).toBeDefined()
    }
    expect(all<{ id: string }>(e.ctx.db, "SELECT id FROM stickers WHERE reward = 'christmas2026' ORDER BY sort").map((r) => r.id))
      .toEqual(CHRISTMAS_STICKERS.map((s) => s.id))
    expect(one(e.ctx.db, "SELECT enabled FROM events WHERE id = 'christmas'")).toEqual({ enabled: 0 })
    migrateChristmas2026(e.ctx.db)
    migrateChristmas2026(e.ctx.db)
    expect(all(e.ctx.db, "SELECT id FROM stickers WHERE reward = 'christmas2026'")).toHaveLength(8)
    expect(MIGRATIONS.at(-1)!.version).toBeGreaterThanOrEqual(55)
  })
})

describe('advent doors', () => {
  it('knows the door of the day (Berlin) and keeps 24 rewards', () => {
    expect(todayDoor(Date.UTC(2026, 10, 30, 22, 59))).toBe(0)
    expect(todayDoor(Date.UTC(2026, 10, 30, 23, 0))).toBe(1)
    expect(todayDoor(DEC2)).toBe(2)
    expect(todayDoor(Date.UTC(2026, 11, 24, 22, 59))).toBe(24)
    expect(todayDoor(Date.UTC(2026, 11, 28, 12, 0))).toBe(24)
    expect(doorOpensAt(24)).toBe(Date.UTC(2026, 11, 23, 23, 0))
    expect(DOORS).toHaveLength(24)
    expect(DOORS.filter((d) => d.big).map((d) => d.door)).toEqual([12, 24])
  })

  it('needs the event, opens today and missed doors, refuses future and double opening', async () => {
    const e = env({ on: false })
    const p = (await players(e, 'Anna'))[0]!
    expect(code(() => openDoor(e.ctx, p.uuid, 1))).toBe('event_inactive')
    setEventEnabled(e.ctx, ADMIN, 'christmas', true)

    expect(code(() => openDoor(e.ctx, p.uuid, 0))).toBe('door_unknown')
    expect(code(() => openDoor(e.ctx, p.uuid, 25))).toBe('door_unknown')
    const early = await callRoute(e, doorRoute, { method: 'POST', url: '/v1/me/christmas/doors/3', params: { n: '3' }, headers: auth((await login(e, 'Anna', p.uuid)).token) })
    expect(early.error).toMatchObject({ status: 409, code: 'door_early', details: { opensAt: '2026-12-02T23:00:00.000Z' } })

    const l = listen(e, p.uuid)
    const r = openDoor(e.ctx, p.uuid, 2)
    expect(r).toMatchObject({ door: 2, reward: { kind: 'cape', id: 'xmas_fir_green', transferable: true, available: true } })
    expect(code(() => openDoor(e.ctx, p.uuid, 2))).toBe('door_opened')
    expect(l.of('christmas_updated')).toHaveLength(1)

    // Nachholen: Tür 1 am Tag 2.
    expect(openDoor(e.ctx, p.uuid, 1).reward).toMatchObject({ kind: 'sticker', id: 'xmas_snowball' })
    expect(ownedStickers(e.ctx, p.uuid)).toEqual(['xmas_snowball'])
    expect(() => assertStickerUsable(e.ctx, p.uuid, 'xmas_snowball')).not.toThrow()
    expect(code(() => assertStickerUsable(e.ctx, p.uuid, 'xmas_icicle'))).toBe('sticker_locked')
    expect(one(e.ctx.db, "SELECT source FROM user_capes WHERE uuid = ? AND cape_id = 'xmas_fir_green'", p.uuid)).toEqual({ source: 'reward' })
  })

  it('view lists the state of every door and reveals rewards only after opening', async () => {
    const e = env()
    const p = (await players(e, 'Bea'))[0]!
    openDoor(e.ctx, p.uuid, 2)
    const v = christmasView(e.ctx, p.uuid)
    expect(v).toMatchObject({ active: true, doorsActive: true, today: 2, nextDoorAt: '2026-12-02T23:00:00.000Z', endsAt: '2027-01-06T23:00:00.000Z' })
    expect(v.doors.map((d) => d.state).slice(0, 4)).toEqual(['missed', 'open', 'locked', 'locked'])
    expect(v.doors[0]!.reward).toBeNull()
    expect(v.doors[1]!.reward).toMatchObject({ id: 'xmas_fir_green' })
    expect(v.doors[11]).toMatchObject({ big: true, state: 'locked' })
    expect(v.gifts.hints).toHaveLength(12)
    expect(v.presents).toMatchObject({ unopened: 0, canUnwrap: false, unwrapFrom: '2026-12-23T23:00:00.000Z' })
    e.clock.t = DEC24
    expect(christmasView(e.ctx, p.uuid).doors[2]!.state).toBe('missed')
    expect(christmasView(e.ctx, p.uuid).doors[23]!.state).toBe('today')
  })

  it('catch-up works until 7 days after the end, then the doors are shut', async () => {
    const e = env({ at: Date.UTC(2027, 0, 8, 12, 0, 0) })
    const p = (await players(e, 'Cleo'))[0]!
    expect(openDoor(e.ctx, p.uuid, 10).door).toBe(10)
    e.clock.t = Date.UTC(2027, 0, 13, 23, 0, 0)
    expect(code(() => openDoor(e.ctx, p.uuid, 11))).toBe('event_inactive')
  })

  it('door 6 and 17 give badges, emotes and stickers arrive, missing parts follow on the next start', async () => {
    const e = env({ capes: false })
    const p = (await players(e, 'Dora'))[0]!
    e.clock.t = DEC24
    for (let n = 1; n <= 24; n++) openDoor(e.ctx, p.uuid, n)
    expect(badgeRows(e, p.uuid)).toEqual(['adventfan', 'bootfiller'])
    expect(ownedEmotes(e.ctx, p.uuid)).toEqual(expect.arrayContaining(['bell_jingle', 'cookie_bake', 'sled_ride', 'snow_angel', 'shooting_star']))
    expect(ownedStickers(e.ctx, p.uuid)).toHaveLength(8)
    expect(one(e.ctx.db, 'SELECT COUNT(*) AS n FROM advent_doors WHERE uuid = ? AND pending = 1', p.uuid)).toEqual({ n: 9 })
    expect(christmasView(e.ctx, p.uuid).doors[1]!.reward).toMatchObject({ available: false })
    seedBuiltins(e.ctx, rewardCapes())
    expect(grantPendingChristmasRewards(e.ctx)).toBe(7)
    expect(grantPendingChristmasRewards(e.ctx)).toBe(0)
    expect(all(e.ctx.db, 'SELECT cape_id FROM user_capes WHERE uuid = ?', p.uuid)).toHaveLength(7)
  })
})

describe('gift hunt', () => {
  it('rejects unknown ids and inactive events, is idempotent and the 12th gives badge and cape once', async () => {
    const e = env({ on: false })
    const p = (await players(e, 'Emil'))[0]!
    expect(code(() => findGift(e.ctx, p.uuid, 'gift-web-1'))).toBe('event_inactive')
    setEventEnabled(e.ctx, ADMIN, 'christmas', true)
    expect(code(() => findGift(e.ctx, p.uuid, 'nope'))).toBe('gift_unknown')
    const l = listen(e, p.uuid)
    let last = findGift(e.ctx, p.uuid, GIFT_IDS[0]!)
    expect(last).toEqual({ found: ['gift-web-1'], count: 1, complete: false })
    expect(findGift(e.ctx, p.uuid, GIFT_IDS[0]!)).toEqual({ found: ['gift-web-1'], count: 1, complete: false })
    for (const id of GIFT_IDS) last = findGift(e.ctx, p.uuid, id)
    expect(last).toEqual({ found: [...GIFT_IDS], count: 12, complete: true, reward: { badge: 'gifthunter', cape: 'xmas_star_bearer' } })
    expect(badgeRows(e, p.uuid)).toEqual(['gifthunter'])
    expect(one(e.ctx.db, "SELECT source FROM user_capes WHERE uuid = ? AND cape_id = 'xmas_star_bearer'", p.uuid)).toEqual({ source: 'reward' })
    expect(l.of('christmas_updated')).toHaveLength(12)
    expect(findGift(e.ctx, p.uuid, GIFT_IDS[3]!)).toEqual({ found: [...GIFT_IDS], count: 12, complete: true })
    expect(catalog(e.ctx, p.uuid).find((c) => c.id === STAR_CAPE.id)).toMatchObject({ owned: true, unlock: 'reward', rewardOf: 'christmas2026' })
  })

  it('hands out a missing star cape on the next start', async () => {
    const e = env({ capes: false })
    const p = (await players(e, 'Finn'))[0]!
    for (const id of GIFT_IDS) findGift(e.ctx, p.uuid, id)
    expect(one(e.ctx.db, 'SELECT 1 AS x FROM user_capes WHERE uuid = ?', p.uuid)).toBeUndefined()
    seedBuiltins(e.ctx, rewardCapes())
    expect(grantPendingChristmasRewards(e.ctx)).toBe(1)
    expect(grantPendingChristmasRewards(e.ctx)).toBe(0)
  })

  it('routes validate, answer and are rate limited to one gift per 2 seconds', async () => {
    const e = env()
    const p = await login(e, 'Gina')
    const r = await callRoute(e, giftRoute, { method: 'POST', url: '/v1/me/christmas/gifts/gift-web-2', params: { id: 'gift-web-2' }, headers: auth(p.token) })
    expect(r.body).toMatchObject({ count: 1 })
    const again = await callRoute(e, giftRoute, { method: 'POST', url: '/v1/me/christmas/gifts/gift-web-3', params: { id: 'gift-web-3' }, headers: auth(p.token) })
    expect(again.status).toBe(429)
    e.clock.advance(2100)
    const bad = await callRoute(e, giftRoute, { method: 'POST', url: '/v1/me/christmas/gifts/zzz', params: { id: 'zzz' }, headers: auth(p.token) })
    expect(bad.error).toMatchObject({ status: 404, code: 'gift_unknown' })
    const view = await callRoute(e, christmasRoute, { url: '/v1/me/christmas', headers: auth(p.token) })
    expect(view.body).toMatchObject({ gifts: { total: 12, found: ['gift-web-2'] } })
  })
})

describe('present swapping', () => {
  async function setup() {
    const e = env()
    const [a, b, c] = await players(e, 'Schenker', 'Beschenkt', 'Fremd')
    befriend(e, a!, b!)
    openDoor(e.ctx, a!.uuid, 1)
    openDoor(e.ctx, a!.uuid, 2)
    return { e, a: a!, b: b!, c: c! }
  }

  it('moves the item to the friend, who can unwrap it from Dec 24 (Berlin day)', async () => {
    const { e, a, b } = await setup()
    const l = listen(e, b.uuid)
    const sent = sendPresent(e.ctx, a.uuid, { to: b.uuid, kind: 'sticker', item: 'xmas_snowball', paper: 1 })
    expect(sent).toMatchObject({ kind: 'sticker', paper: 1, item: { id: 'xmas_snowball' }, openedAt: null, canUnwrap: false })
    expect(ownedStickers(e.ctx, a.uuid)).toEqual([])
    expect(ownedStickers(e.ctx, b.uuid)).toEqual([])
    expect(l.of('christmas_updated')).toHaveLength(1)

    const mine = listPresents(e.ctx, b.uuid)
    expect(mine.received).toHaveLength(1)
    expect(mine.received[0]).toMatchObject({ id: sent.id, item: null, from: { uuid: a.uuid, name: 'Schenker' }, canUnwrap: false })
    expect(christmasView(e.ctx, b.uuid).presents.unopened).toBe(1)
    expect(listPresents(e.ctx, a.uuid).sent[0]!.item).toMatchObject({ id: 'xmas_snowball' })
    expect(listPresents(e.ctx, a.uuid).giftable.map((x) => x.id)).toEqual(['xmas_fir_green'])
    expect(listPresents(e.ctx, a.uuid).friends).toEqual([{ uuid: b.uuid, name: 'Beschenkt' }])

    expect(code(() => unwrapPresent(e.ctx, a.uuid, sent.id))).toBe('present_not_found')
    expect(code(() => unwrapPresent(e.ctx, b.uuid, sent.id))).toBe('too_early')
    e.clock.t = Date.UTC(2026, 11, 23, 22, 59)
    expect(code(() => unwrapPresent(e.ctx, b.uuid, sent.id))).toBe('too_early')
    e.clock.t = Date.UTC(2026, 11, 23, 23, 0)
    const out = unwrapPresent(e.ctx, b.uuid, sent.id)
    expect(out.reward).toMatchObject({ kind: 'sticker', id: 'xmas_snowball' })
    expect(out.present).toMatchObject({ item: { id: 'xmas_snowball' }, canUnwrap: false })
    expect(ownedStickers(e.ctx, b.uuid)).toEqual(['xmas_snowball'])
    expect(code(() => unwrapPresent(e.ctx, b.uuid, sent.id))).toBe('already_opened')
    expect(christmasView(e.ctx, b.uuid).presents.unopened).toBe(0)
  })

  it('takes a worn cape color away from the sender and gives it over on unwrapping', async () => {
    const { e, a, b } = await setup()
    run(e, "UPDATE users SET active_cape_id = 'xmas_fir_green' WHERE uuid = ?", a.uuid)
    sendPresent(e.ctx, a.uuid, { to: b.uuid, kind: 'cape', item: 'xmas_fir_green', paper: 0 })
    expect(one(e.ctx.db, 'SELECT active_cape_id AS c FROM users WHERE uuid = ?', a.uuid)).toEqual({ c: null })
    expect(one(e.ctx.db, 'SELECT 1 AS x FROM user_capes WHERE uuid = ?', a.uuid)).toBeUndefined()
    e.clock.t = DEC24
    const id = listPresents(e.ctx, b.uuid).received[0]!.id
    unwrapPresent(e.ctx, b.uuid, id)
    expect(one(e.ctx.db, "SELECT cape_id FROM user_capes WHERE uuid = ? AND cape_id = 'xmas_fir_green'", b.uuid)).toBeDefined()
  })

  it('only friends, only owned, only transferable, nothing the friend already has, never to yourself', async () => {
    const { e, a, b, c } = await setup()
    const send = (to: string, kind: 'sticker' | 'emote' | 'cape', item: string) => code(() => sendPresent(e.ctx, a.uuid, { to, kind, item, paper: 0 }))
    expect(send(c.uuid, 'sticker', 'xmas_snowball')).toBe('not_friends')
    expect(send(b.uuid, 'sticker', 'xmas_icicle')).toBe('not_owned')
    expect(send(a.uuid, 'sticker', 'xmas_snowball')).toBe('invalid_recipient')
    expect(send(b.uuid, 'sticker', 'pumpkin_hihi')).toBe('not_transferable')
    expect(send(b.uuid, 'cape', 'xmas_lights')).toBe('not_transferable')
    expect(send('f'.repeat(32), 'sticker', 'xmas_snowball')).toBe('player_not_found')
    openDoor(e.ctx, b.uuid, 1)
    expect(send(b.uuid, 'sticker', 'xmas_snowball')).toBe('recipient_owns')
    expect(ownedStickers(e.ctx, a.uuid)).toEqual(['xmas_snowball'])
    expect(isTransferable('badge', 'bootfiller')).toBe(false)
    expect(isTransferable('cosmetic', 'snow_cloud')).toBe(false)
    expect(CHRISTMAS_COLOR_CAPE_IDS).toHaveLength(5)
  })

  it('needs the event and respects blocks', async () => {
    const { e, a, b } = await setup()
    setEventEnabled(e.ctx, ADMIN, 'christmas', false)
    expect(code(() => sendPresent(e.ctx, a.uuid, { to: b.uuid, kind: 'sticker', item: 'xmas_snowball', paper: 0 }))).toBe('event_inactive')
    setEventEnabled(e.ctx, ADMIN, 'christmas', true)
    run(e, 'INSERT INTO blocks (blocker, blocked, created_at) VALUES (?, ?, 1)', b.uuid, a.uuid)
    expect(code(() => sendPresent(e.ctx, a.uuid, { to: b.uuid, kind: 'sticker', item: 'xmas_snowball', paper: 0 }))).toBe('not_friends')
  })

  it('routes validate the body and answer 201', async () => {
    const { e, a, b } = await setup()
    const tok = (await login(e, 'Schenker', a.uuid)).token
    const post = (body: unknown) => callRoute(e, presentsPost, { method: 'POST', url: '/v1/me/christmas/presents', headers: auth(tok), body: JSON.stringify(body) })
    expect((await post({ to: b.uuid, kind: 'badge', item: 'bootfiller', paper: 0 })).status).toBe(400)
    expect((await post({ to: b.uuid, kind: 'sticker', item: 'xmas_snowball', paper: 7 })).status).toBe(400)
    expect((await post({ to: b.uuid, kind: 'sticker', item: 'xmas_snowball', paper: 0, x: 1 })).status).toBe(400)
    const ok = await post({ to: b.uuid, kind: 'sticker', item: 'xmas_snowball', paper: 2 })
    expect(ok.status).toBe(201)
    expect(ok.body).toMatchObject({ from: { uuid: a.uuid }, to: { uuid: b.uuid }, paper: 2 })
    e.clock.t = DEC24
    const btok = (await login(e, 'Beschenkt', b.uuid)).token
    const id = (ok.body as { id: string }).id
    const un = await callRoute(e, unwrapRoute, { method: 'POST', url: `/v1/me/christmas/presents/${id}/unwrap`, params: { id }, headers: auth(btok) })
    expect(un.body).toMatchObject({ reward: { id: 'xmas_snowball' } })
    const bad = await callRoute(e, unwrapRoute, { method: 'POST', url: '/v1/me/christmas/presents/zz/unwrap', params: { id: 'zz' }, headers: auth(btok) })
    expect(bad.status).toBe(404)
  })
})

function run(e: TestEnv, sql: string, ...p: (string | number)[]) {
  e.ctx.db.prepare(sql).run(...p)
}

describe('end of the event', () => {
  const END = Date.UTC(2027, 0, 6, 23, 0, 0)
  const CATCHUP_END = Date.UTC(2027, 0, 13, 23, 0, 0)
  const publicChristmas = async (e: TestEnv) =>
    ((await callRoute(e, eventsRoute, { url: '/v1/events' })).body as { events: { id: string }[] }).events.find((x) => x.id === 'christmas')

  it('drops only the look on January 6, the doors stay open', async () => {
    const e = env({ at: END - 1 })
    const p = await login(e, 'Spieler')
    expect(lookEventsFor(e.ctx, p.user.uuid)).toEqual(['christmas'])
    expect(await publicChristmas(e)).toEqual({ id: 'christmas', active: true, look: true })
    expect(autoLook(e.ctx)).toBe('winter')
    e.clock.t = END
    expect(lookEventsFor(e.ctx, p.user.uuid)).toEqual([])
    expect(await publicChristmas(e)).toEqual({ id: 'christmas', active: true, look: false })
    expect(autoLook(e.ctx)).toBe('redstone')
    expect((await callRoute(e, meRoute, { url: '/v1/me', headers: auth(p.token) })).body).toMatchObject({ events: ['christmas'], eventLook: [] })
    expect(christmasView(e.ctx, p.user.uuid)).toMatchObject({ active: false, doorsActive: true })
    expect(openDoor(e.ctx, p.user.uuid, 5).door).toBe(5)
    expect(code(() => findGift(e.ctx, p.user.uuid, 'gift-web-1'))).toBe('event_inactive')
  })

  it('ends for allowlisted players too and leaves halloween alone', async () => {
    const e = env({ on: false, at: END })
    const [a] = await players(e, 'Spieler')
    addEventPlayer(e.ctx, ADMIN, 'christmas', a!.uuid, 'Spieler')
    setEventEnabled(e.ctx, ADMIN, 'halloween', true)
    expect(lookEventsFor(e.ctx, a!.uuid)).toEqual(['halloween'])
  })

  it('tells open apps once at the cutoff', async () => {
    const e = env({ at: END - 30_000 })
    const [a] = await players(e, 'Spieler')
    const l = listen(e, a!.uuid)
    expect(pushEndedLooks(e.ctx, END - 90_000)).toBe(false)
    e.clock.t = END + 30_000
    expect(pushEndedLooks(e.ctx, END - 30_000)).toBe(true)
    expect(pushEndedLooks(e.ctx, END + 30_000)).toBe(false)
    expect(l.of('events_changed')).toEqual([{ type: 'events_changed', events: ['christmas'], look: [] }])
  })

  it('keeps unwrapping open and delivers forgotten presents after the catch-up week', async () => {
    const e = env()
    const [a, b] = await players(e, 'Schenker', 'Beschenkt')
    befriend(e, a!, b!)
    openDoor(e.ctx, a!.uuid, 1)
    openDoor(e.ctx, a!.uuid, 2)
    const first = sendPresent(e.ctx, a!.uuid, { to: b!.uuid, kind: 'sticker', item: 'xmas_snowball', paper: 0 })
    sendPresent(e.ctx, a!.uuid, { to: b!.uuid, kind: 'cape', item: 'xmas_fir_green', paper: 0 })
    e.clock.t = END + 1
    expect(code(() => sendPresent(e.ctx, a!.uuid, { to: b!.uuid, kind: 'sticker', item: 'xmas_snowball', paper: 0 }))).toBe('event_inactive')
    expect(unwrapPresent(e.ctx, b!.uuid, first.id).reward).toMatchObject({ id: 'xmas_snowball' })
    e.clock.t = CATCHUP_END - 1
    expect(deliverUnopenedPresents(e.ctx)).toBe(0)
    setEventEnabled(e.ctx, ADMIN, 'christmas', false)
    e.clock.t = CATCHUP_END
    expect(deliverUnopenedPresents(e.ctx)).toBe(1)
    expect(one(e.ctx.db, "SELECT 1 AS x FROM user_capes WHERE uuid = ? AND cape_id = 'xmas_fir_green'", b!.uuid)).toBeDefined()
    expect(deliverUnopenedPresents(e.ctx)).toBe(0)
  })
})

describe('badges', () => {
  it('christmas2026 comes with GET /v1/me inside the window only, newyear2026 only in the first 30 minutes of 2027', async () => {
    const e = env({ on: false })
    const p = await login(e, 'Hanna')
    await callRoute(e, meRoute, { url: '/v1/me', headers: auth(p.token) })
    expect(badgeRows(e, p.user.uuid)).toEqual([])
    setEventEnabled(e.ctx, ADMIN, 'christmas', true)
    const l = listen(e, p.user.uuid)
    await callRoute(e, meRoute, { url: '/v1/me', headers: auth(p.token) })
    expect(badgeRows(e, p.user.uuid)).toEqual(['christmas2026'])
    expect(l.of('christmas_updated')).toHaveLength(1)
    await callRoute(e, meRoute, { url: '/v1/me', headers: auth(p.token) })
    expect(l.of('christmas_updated')).toHaveLength(1)

    e.clock.t = Date.UTC(2026, 11, 31, 22, 59)
    expect(ensureChristmasBadges(e.ctx, p.user.uuid)).toBe(false)
    e.clock.t = Date.UTC(2026, 11, 31, 23, 31)
    expect(ensureChristmasBadges(e.ctx, p.user.uuid)).toBe(false)
    e.clock.t = Date.UTC(2026, 11, 31, 23, 10)
    expect(ensureChristmasBadges(e.ctx, p.user.uuid)).toBe(true)
    expect(badgeRows(e, p.user.uuid)).toEqual(['christmas2026', 'newyear2026'])

    const q = await login(e, 'Ida')
    e.clock.t = Date.UTC(2027, 0, 7, 12, 0)
    expect(ensureChristmasBadges(e.ctx, q.user.uuid)).toBe(false)
  })

  it('never show up in the name chain (lookup), in the halloween view, but in the christmas view and the public list', async () => {
    const e = env()
    const [viewer, subject] = await players(e, 'Viewer', 'Subject')
    ensureChristmasBadges(e.ctx, subject!.uuid)
    expect(badgeRows(e, subject!.uuid)).toEqual(['christmas2026'])
    expect(lookupPlayers(e.ctx, viewer!.uuid, [subject!.uuid]).players).toEqual([])
    expect(lookupPlayers(e.ctx, subject!.uuid, [subject!.uuid]).players.flatMap((x) => x.badges)).toEqual([])
    expect(halloweenView(e.ctx, subject!.uuid).badges).toEqual([])
    expect(christmasView(e.ctx, subject!.uuid).badges).toEqual(['christmas2026'])
    const list = (await callRoute(e, badgesRoute, { url: '/v1/badges' })).body as { badges: { id: string }[] }
    expect(list.badges.map((b) => b.id)).toEqual(expect.arrayContaining(CHRISTMAS_BADGE_IDS))
  })
})

describe('bundled christmas assets', () => {
  const ART = join(__dirname, '..', 'assets', 'christmas')
  it('sticker and badge PNGs exist as sprites x8', () => {
    for (const s of CHRISTMAS_STICKERS) {
      const p = PNG.sync.read(readFileSync(join(ART, 'stickers', `${s.id}.png`)))
      expect([p.width, p.height]).toEqual([96, 96])
    }
    for (const id of CHRISTMAS_BADGE_IDS) {
      const p = PNG.sync.read(readFileSync(join(ART, 'badges', `${id}.png`)))
      expect(p.height).toBe(64)
      expect(p.width % 8).toBe(0)
    }
  })

  it('badge route accepts lowercase ids and serves loaded art', async () => {
    const e = env()
    const png = readFileSync(join(ART, 'badges', 'gifthunter.png'))
    e.ctx.halloweenArt.set('badges/gifthunter.png', { png, sha256: 'abc' })
    const ok = await callRoute(e, badgeFile, { url: '/v1/badges/gifthunter.png', params: { file: 'gifthunter.png' } })
    expect(ok.status).toBe(200)
    const missing = await callRoute(e, badgeFile, { url: '/v1/badges/nope.png', params: { file: 'nope.png' } })
    expect(missing.status).toBe(404)
  })
})

describe('bundled christmas capes', () => {
  const CAPES = join(__dirname, '..', 'assets', 'capes')
  const bundled = () => loadBuiltins(
    async () => JSON.parse(readFileSync(join(CAPES, 'catalog.json'), 'utf8')),
    async (n) => readFileSync(join(CAPES, n)),
  )

  it('catalog has the 8 reward capes (3 animated, 5 still) and they seed', async () => {
    const list = (await bundled()).filter((c) => c.reward === 'christmas2026')
    expect(list.map((c) => c.id).sort()).toEqual(['xmas_berry_red', 'xmas_eve', 'xmas_fir_green', 'xmas_gingerbread', 'xmas_gold_shine', 'xmas_lights', 'xmas_moon_silver', 'xmas_star_bearer'])
    for (const c of list) expect(c).toMatchObject({ unlock: 'admin', scale: 8 })
    expect(list.filter((c) => c.frames === 4).map((c) => c.id).sort()).toEqual(['xmas_eve', 'xmas_lights', 'xmas_star_bearer'])
    const e = makeEnv()
    seedBuiltins(e.ctx, list)
    expect(one(e.ctx.db, "SELECT reward, unlock FROM capes WHERE id = 'xmas_lights'")).toEqual({ reward: 'christmas2026', unlock: 'admin' })
  })

  it('doors 2, 5, 9, 12, 15, 19, 24 and the gift hunt hand out the real capes', async () => {
    const e = makeEnv()
    e.clock.t = Date.UTC(2026, 11, 24, 12, 0, 0)
    seedBuiltins(e.ctx, await bundled())
    setEventEnabled(e.ctx, ADMIN, 'christmas', true)
    const p = (await players(e, 'Capes'))[0]!
    for (const n of [2, 5, 9, 12, 15, 19, 24]) expect(openDoor(e.ctx, p.uuid, n).reward.available).toBe(true)
    for (const id of GIFT_IDS) findGift(e.ctx, p.uuid, id)
    expect(all<{ cape_id: string }>(e.ctx.db, 'SELECT cape_id FROM user_capes WHERE uuid = ? ORDER BY cape_id', p.uuid).map((r) => r.cape_id))
      .toEqual(['xmas_berry_red', 'xmas_eve', 'xmas_fir_green', 'xmas_gingerbread', 'xmas_gold_shine', 'xmas_lights', 'xmas_moon_silver', 'xmas_star_bearer'])
    expect(one(e.ctx.db, 'SELECT COUNT(*) AS n FROM advent_doors WHERE uuid = ? AND pending = 1', p.uuid)).toEqual({ n: 0 })
  })
  it('door 22 hands out the bundled penguin scarf (pet, reward for everyone)', async () => {
    const V = join(__dirname, '..', 'assets', 'cosmetics')
    const list = await loadBuiltinCosmetics(
      async () => JSON.parse(readFileSync(join(V, 'catalog.json'), 'utf8')),
      async (n) => readFileSync(join(V, n)),
    )
    const e = makeEnv()
    e.clock.t = Date.UTC(2026, 11, 24, 12, 0, 0)
    seedBuiltinCosmetics(e.ctx, list)
    expect(one(e.ctx.db, "SELECT reward, unlock FROM cosmetics WHERE id = 'penguin_scarf'")).toEqual({ reward: 'christmas2026', unlock: 'admin' })
    setEventEnabled(e.ctx, ADMIN, 'christmas', true)
    const p = (await players(e, 'Scarf'))[0]!
    expect(openDoor(e.ctx, p.uuid, 22).reward).toMatchObject({ kind: 'cosmetic', id: 'penguin_scarf', available: true })
    expect(one(e.ctx.db, "SELECT source FROM user_cosmetics WHERE uuid = ? AND cosmetic_id = 'penguin_scarf'", p.uuid)).toEqual({ source: 'reward' })
    expect(one(e.ctx.db, 'SELECT pending FROM advent_doors WHERE uuid = ? AND door = 22', p.uuid)).toEqual({ pending: 0 })
  })
})
