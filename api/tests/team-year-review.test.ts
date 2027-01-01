import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TeamYearReview } from '../shared/team-year-review'
import { run } from '../server/lib/db'
import { clearSiteCache, downloadsByVersion } from '../server/lib/site'
import { ownerStaff, setMemberRoles } from '../server/lib/team'
import { teamYearReview } from '../server/lib/team-year-review'
import { addTeamPageMember } from '../server/lib/teampage'
import route from '../server/routes/v1/admin/year-review.get'
import { players } from './chathelpers'
import { callRoute } from './circuithelpers'
import { ADMIN, login, makeEnv, type TestEnv } from './helpers'

const START = Date.UTC(2025, 11, 31, 23)
const END = Date.UTC(2026, 11, 31, 23)
const release = (tag: string, at: string, n: number) => ({
  tag_name: tag, html_url: '', published_at: at, draft: false,
  assets: [
    { name: 'a_x64-setup.exe', browser_download_url: '', size: 1, download_count: n },
    { name: 'a_x64-setup.exe.sig', browser_download_url: '', size: 1, download_count: 900 },
    { name: 'latest.json', browser_download_url: '', size: 1, download_count: 900 },
  ],
})
const RELEASES = [
  release('v0.2.0', '2026-09-22T13:19:11Z', 5),
  release('v0.2.1', '2026-09-22T17:21:25Z', 3),
  release('v0.3.0', '2026-10-01T17:21:25Z', 20),
  release('v0.4.0', '2027-01-01T10:00:00Z', 70),
  release('client-mod', '2026-09-23T16:29:42Z', 129),
]

function github(answer: () => Response) {
  vi.stubGlobal('fetch', vi.fn(async () => answer()))
}

beforeEach(() => {
  clearSiteCache()
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  github(() => new Response(JSON.stringify(RELEASES), { status: 200 }))
})
afterEach(() => {
  clearSiteCache()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const setCreated = (env: TestEnv, uuid: string, at: number) => run(env.ctx.db, 'UPDATE users SET created_at = ? WHERE uuid = ?', at, uuid)

describe('team year review', () => {
  it('is open to every team role and closed to everyone else', async () => {
    const env = makeEnv()
    await login(env, 'Owner', ADMIN)
    const supporter = await login(env, 'Supporter')
    const player = await login(env, 'Player')
    setMemberRoles(env.ctx, ownerStaff(ADMIN), supporter.user.uuid, ['supporter'])
    const call = (token?: string) => callRoute(env, route, { url: '/v1/admin/year-review', headers: token ? { authorization: `Bearer ${token}` } : {} })
    expect((await call()).status).toBe(401)
    expect((await call(player.token)).status).toBe(403)
    const ok = await call(supporter.token)
    expect(ok.status).toBe(200)
    expect((ok.body as TeamYearReview).year).toBe(2026)
  })

  it('counts only rows inside 2026, Berlin time', async () => {
    const env = makeEnv()
    const [a, b, c, d] = await players(env, 'Aaa', 'Bbb', 'Ccc', 'Ddd')
    setCreated(env, a!.uuid, START - 1)
    setCreated(env, b!.uuid, START)
    setCreated(env, c!.uuid, END - 1)
    setCreated(env, d!.uuid, END)
    for (const [door, at] of [[1, END - 1], [2, END]] as const) run(env.ctx.db, 'INSERT INTO advent_doors (uuid, door, opened_at) VALUES (?, ?, ?)', a!.uuid, door, at)
    run(env.ctx.db, 'INSERT INTO halloween_pumpkins (uuid, pumpkin, found_at) VALUES (?, ?, ?)', a!.uuid, 'p1', Date.UTC(2026, 9, 31))
    const [x, y] = [a!.uuid, b!.uuid].sort()
    run(env.ctx.db, 'DELETE FROM friendships')
    run(env.ctx.db, 'INSERT INTO friendships (a, b, created_at) VALUES (?, ?, ?)', x!, y!, Date.UTC(2026, 9, 31, 23, 30))
    const r = await teamYearReview(env.ctx)
    expect(r.players).toEqual({ total: 2, days: [{ day: '2026-01-01', n: 1 }, { day: '2026-12-31', n: 1 }] })
    expect(r.events.parts).toMatchObject({ doors: 1, pumpkins: 1 })
    expect(r.events.participants).toBe(1)
    expect(r.friendships.total).toBe(1)
    expect(r.friendships.months[10]).toBe(1)
  })

  it('does not count system actions as team work', async () => {
    const env = makeEnv()
    const [mod] = await players(env, 'Mod')
    const log = (actor: string, action: string) => run(env.ctx.db, 'INSERT INTO admin_log (at, actor, action) VALUES (?, ?, ?)', Date.UTC(2026, 9, 1), actor, action)
    log(mod!.uuid, 'cape.approve')
    log(mod!.uuid, 'cape.upload')
    log('system', 'cape.reject')
    expect((await teamYearReview(env.ctx)).team.uploads).toBe(1)
  })

  it('names only people from the team page', async () => {
    const env = makeEnv()
    await login(env, 'Owner', ADMIN)
    const [player] = await players(env, 'SecretPlayer')
    addTeamPageMember(env.ctx, ownerStaff(ADMIN), ADMIN)
    const r = await teamYearReview(env.ctx)
    expect(r.members.map((m) => [m.name, m.roleId])).toEqual([['Owner', 'owner']])
    const text = JSON.stringify(r)
    expect(text).not.toContain('SecretPlayer')
    expect(text).not.toContain(player!.uuid)
    expect(text).not.toContain(ADMIN)
  })

  it('sums installers of version tags and skips signatures, channels and other years', async () => {
    const env = makeEnv()
    expect((await teamYearReview(env.ctx)).releases).toEqual({
      total: 3,
      downloads: 28,
      top: [{ version: '0.3.0', downloads: 20 }, { version: '0.2.0', downloads: 5 }, { version: '0.2.1', downloads: 3 }],
      days: [{ day: '2026-09-22', n: 2 }, { day: '2026-10-01', n: 1 }],
    })
    expect(downloadsByVersion([{ ...release('v1.0.0', '2026-10-01T00:00:00Z', 1), draft: true }])).toEqual([])
  })

  it('still answers when GitHub is down', async () => {
    const env = makeEnv()
    github(() => new Response('', { status: 503 }))
    const r = await teamYearReview(env.ctx)
    expect(r.releases).toBeNull()
    expect(r.players.total).toBe(0)
  })
})
