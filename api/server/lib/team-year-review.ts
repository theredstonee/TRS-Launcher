import { REVIEW_YEAR, type ReviewDay, type ReviewReleases, type TeamYearReview } from '#shared/team-year-review'
import type { AppContext } from './context'
import { all, one } from './db'
import { releaseDownloads } from './site'
import { publicTeamPage } from './teampage'

const HOUR = 3_600_000
const ZONE = 'Europe/Berlin'
// Mitternacht in Berlin, Winterzeit
const FROM = Date.UTC(REVIEW_YEAR, 0, 1) - HOUR
const TO = Date.UTC(REVIEW_YEAR + 1, 0, 1) - HOUR
const TOP_VERSIONS = 5

const localParts = new Intl.DateTimeFormat('en-CA', { timeZone: ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' })

interface LocalHour {
  day: string
  month: number
  weekday: number
  hour: number
  n: number
}

function local(at: number): Omit<LocalHour, 'n'> {
  const p = Object.fromEntries(localParts.formatToParts(at).map((x) => [x.type, x.value]))
  const day = `${p.year}-${p.month}-${p.day}`
  return { day, month: Number(p.month), weekday: (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7, hour: Number(p.hour) }
}

/** Nur feste Tabellen und Spalten, nie Eingaben. */
function byHour(ctx: AppContext, table: string, column: string, where = '1 = 1'): LocalHour[] {
  return all<{ h: number, n: number }>(
    ctx.db,
    `SELECT ${column} / ${HOUR} AS h, COUNT(*) AS n FROM ${table} WHERE ${column} >= ? AND ${column} < ? AND ${where} GROUP BY h ORDER BY h`,
    FROM, TO,
  ).map((r) => ({ ...local(r.h * HOUR), n: r.n }))
}

const sum = (rows: { n: number }[]) => rows.reduce((a, r) => a + r.n, 0)

function days(rows: { day: string, n: number }[]): ReviewDay[] {
  const out = new Map<string, number>()
  for (const r of rows) out.set(r.day, (out.get(r.day) ?? 0) + r.n)
  return [...out].map(([day, n]) => ({ day, n })).sort((a, b) => a.day.localeCompare(b.day))
}

function slots(rows: LocalHour[], size: number, slot: (r: LocalHour) => number): number[] {
  const out = Array.from({ length: size }, () => 0)
  for (const r of rows) out[slot(r)]! += r.n
  return out
}

async function releases(): Promise<ReviewReleases | null> {
  try {
    const list = (await releaseDownloads()).filter((r) => r.at >= FROM && r.at < TO)
    if (!list.length) return null
    return {
      total: list.length,
      downloads: list.reduce((a, r) => a + r.downloads, 0),
      top: [...list].sort((a, b) => b.downloads - a.downloads).slice(0, TOP_VERSIONS).map(({ version, downloads }) => ({ version, downloads })),
      days: days(list.map((r) => ({ day: local(r.at).day, n: 1 }))),
    }
  } catch (e) {
    console.warn(`[year-review] ${(e as Error).message}`)
    return null
  }
}

async function members(ctx: AppContext): Promise<TeamYearReview['members']> {
  const page = await publicTeamPage(ctx)
  return page.groups.flatMap((g) => g.members.map((m) => ({ name: m.name, roleId: g.id, roleName: g.name, titles: m.titles, skin: m.skin?.url ?? null })))
}

export async function teamYearReview(ctx: AppContext): Promise<TeamYearReview> {
  const count = (sql: string) => one<{ n: number }>(ctx.db, sql, FROM, TO)!.n
  const within = (table: string, column: string, where = '1 = 1') =>
    count(`SELECT COUNT(*) AS n FROM ${table} WHERE ${column} >= ? AND ${column} < ? AND ${where}`)
  const reviewed = (actions: string) => within('admin_log', 'at', `length(actor) = 32 AND action IN (${actions})`)
  const finished = (type: 'bug' | 'feature') => count(
    `SELECT COUNT(DISTINCT i.id) AS n FROM issues i JOIN issue_history h ON h.issue_id = i.id
      WHERE h.at >= ? AND h.at < ? AND h.action = 'status' AND h.to_value = 'done'
        AND i.status = 'done' AND i.deleted_at IS NULL AND i.type = '${type}'`,
  )

  const players = byHour(ctx, 'users', 'created_at')
  const friendships = byHour(ctx, 'friendships', 'created_at')
  const messages = byHour(ctx, 'chat_messages', 'created_at', "kind = 'text' AND deleted_at IS NULL")
  const participants = one<{ n: number }>(
    ctx.db,
    `SELECT COUNT(*) AS n FROM (
       SELECT uuid FROM halloween_pumpkins WHERE found_at >= ?1 AND found_at < ?2
       UNION SELECT uuid FROM halloween_tricks WHERE rolled_at >= ?1 AND rolled_at < ?2
       UNION SELECT uuid FROM advent_doors WHERE opened_at >= ?1 AND opened_at < ?2
       UNION SELECT uuid FROM christmas_gifts WHERE found_at >= ?1 AND found_at < ?2
       UNION SELECT from_uuid FROM christmas_presents WHERE created_at >= ?1 AND created_at < ?2)`,
    FROM, TO,
  )!.n
  const [release, team] = await Promise.all([releases(), members(ctx)])

  return {
    year: REVIEW_YEAR,
    players: { total: sum(players), days: days(players) },
    releases: release,
    friendships: { total: sum(friendships), months: slots(friendships, 12, (r) => r.month - 1) },
    messages: { total: sum(messages), weekdays: slots(messages, 7, (r) => r.weekday), hours: slots(messages, 24, (r) => r.hour) },
    events: {
      participants,
      parts: {
        pumpkins: within('halloween_pumpkins', 'found_at'),
        tricks: within('halloween_tricks', 'rolled_at'),
        doors: within('advent_doors', 'opened_at'),
        gifts: within('christmas_gifts', 'found_at'),
        presents: within('christmas_presents', 'created_at'),
      },
    },
    achievements: within('achievement_unlocks', 'unlocked_at'),
    capes: within('capes', 'created_at', "kind = 'upload' AND status = 'approved'"),
    creators: within('creators', 'created_at', "state = 'active'"),
    partners: within('partners', 'created_at', "state = 'active'"),
    codes: within('code_redemptions', 'redeemed_at') + within('creator_code_redemptions', 'redeemed_at') + within('partner_redemptions', 'at'),
    team: {
      reports: within('chat_reports', 'resolved_at', "status = 'resolved' AND length(resolved_by) = 32"),
      uploads: reviewed("'cape.approve', 'cape.reject', 'cosmetic.approve', 'cosmetic.reject'"),
      appeals: within('sanction_appeals', 'decided_at', "status <> 'open'"),
      applications: within('team_applications', 'decided_at', 'length(decided_by) = 32'),
      bugsFixed: finished('bug'),
      wishesDone: finished('feature'),
    },
    members: team,
  }
}
