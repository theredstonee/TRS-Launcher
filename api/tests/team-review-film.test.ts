import { describe, expect, it } from 'vitest'
import type { ReviewMember, TeamYearReview } from '../shared/team-year-review'
import { N, zahlForm } from '../app/utils/teamReview/formen'
import { ersatzKopf } from '../app/utils/teamReview/kopf'
import { ENDE, gruppen, monateVon, planen, TAKT, takt } from '../app/utils/teamReview/plan'
import { reviewTexte, sprache, textePlan, uebersicht } from '../app/utils/teamReview/texte'

const leute = (n: number): ReviewMember[] => Array.from({ length: n }, (_, i) => ({ name: `M${i}`, roleId: 'admin', roleName: null, titles: {}, skin: null }))

function daten(patch: Partial<TeamYearReview> = {}): TeamYearReview {
  return {
    year: 2026,
    players: { total: 9, days: [{ day: '2026-09-22', n: 2 }, { day: '2026-10-04', n: 7 }] },
    releases: { total: 3, downloads: 28, top: [{ version: '0.3.0', downloads: 20 }, { version: '0.2.0', downloads: 8 }], days: [{ day: '2026-09-22', n: 2 }, { day: '2026-10-01', n: 1 }] },
    friendships: { total: 5, months: [0, 0, 0, 0, 0, 0, 0, 0, 2, 0, 3, 0] },
    messages: { total: 6, weekdays: [1, 0, 0, 0, 0, 2, 3], hours: Array.from({ length: 24 }, (_, i) => (i > 20 ? 2 : 0)) },
    events: { participants: 4, parts: { pumpkins: 900, tricks: 0, doors: 1, gifts: 3, presents: 1 } },
    achievements: 4, capes: 2, creators: 1, partners: 1, codes: 8,
    team: { reports: 1, uploads: 2, appeals: 1, applications: 1, bugsFixed: 41, wishesDone: 1 },
    members: leute(6),
    ...patch,
  }
}

const leer: Partial<TeamYearReview> = {
  players: { total: 0, days: [] }, releases: null, friendships: { total: 0, months: Array.from({ length: 12 }, () => 0) },
  messages: { total: 0, weekdays: [0, 0, 0, 0, 0, 0, 0], hours: Array.from({ length: 24 }, () => 0) },
  events: { participants: 0, parts: { pumpkins: 0, tricks: 0, doors: 0, gifts: 0, presents: 0 } },
  achievements: 0, capes: 0, creators: 0, partners: 0, codes: 0,
  team: { reports: 0, uploads: 0, appeals: 0, applications: 0, bugsFixed: 0, wishesDone: 0 }, members: [],
}

const plan = (d: TeamYearReview) => planen(d, new Map(d.members.map((m) => [m, ersatzKopf()])))

describe('team review film', () => {
  it('uses the whole song when every scene has data', () => {
    const p = plan(daten())
    expect(p.ende).toBeCloseTo(ENDE)
    expect(p.schnitte).toHaveLength(1)
    expect(new Set(p.szenen.map((s) => s.id)).size).toBe(19)
    for (const s of p.szenen) expect(s.ziel).toHaveLength(N)
  })

  it('never cuts the song, neighbours fill missing scenes at bars', () => {
    const p = plan(daten({ releases: null, codes: 0 }))
    const um = (id: string) => p.szenen.find((s) => s.id === id)!
    expect(p.szenen.map((s) => s.id)).not.toContain('downloads')
    expect(um('monate').ende).toBeCloseTo(takt(12), 1)
    expect(um('woche').start).toBe(um('monate').ende)
    expect(um('creator').ende).toBeCloseTo(takt(36), 1)
  })

  it.each([['all data', {}], ['gaps', { releases: null, codes: 0, members: [] }], ['no numbers', leer]] as const)('plays the song from start to end with %s', (_, patch) => {
    const p = plan(daten(patch as Partial<TeamYearReview>))
    expect(p.schnitte).toEqual([{ von: 0, bis: ENDE, tau: 0 }])
    expect(p.ende).toBe(ENDE)
    expect(p.szenen[0]!.start).toBe(0)
    expect(p.szenen.at(-1)!.ende).toBe(ENDE)
    for (const [i, s] of p.szenen.entries()) if (i) expect(s.start).toBe(p.szenen[i - 1]!.ende)
  })

  it('has no summary rows without numbers', () => {
    expect(uebersicht(daten(leer), reviewTexte.de, sprache('de'))).toEqual([])
  })

  it('spreads any team size over pages of at most six heads', () => {
    expect([1, 6, 7, 13, 25].map((n) => gruppen(leute(n)).map((g) => g.length))).toEqual([[1], [6], [4, 3], [5, 4, 4], [5, 5, 5, 5, 5]])
    for (const n of [0, 1, 7, 13, 25]) {
      const p = plan(daten({ members: leute(n) }))
      expect(p.szenen.flatMap((s) => s.leute)).toHaveLength(n)
      expect(p.szenen.at(-1)!.ende - p.szenen.at(-1)!.start).toBeGreaterThan(7)
    }
  })

  it('ends with 2026 turning into 2027 on a bar', () => {
    const p = plan(daten())
    const finale = p.szenen.at(-1)!
    const wand = finale.ziel.filter((l) => l.danach !== undefined)
    const nur = (k: 'l' | 'danach') => wand.filter((l) => l[k] === 1).length
    expect(wand).toHaveLength(225)
    expect([nur('l'), nur('danach')]).toEqual([zahlForm(2026), zahlForm(2027)].map((z) => z.filter((l) => l.l === 1).length))
    const takte = (p.jahreswechsel - finale.start) / TAKT
    expect(takte).toBeCloseTo(Math.round(takte), 6)
    expect(p.jahreswechsel).toBeLessThan(ENDE - 3)
  })

  it('keeps small event parts visible on the ring', () => {
    const p = plan(daten())
    const ring = p.szenen.find((s) => s.id === 'events')!
    expect(new Set(ring.ziel.flatMap((l) => (l.k === undefined ? [] : [l.k]))).size).toBe(p.eventTeile.length)
  })

  it('keeps months without numbers between the first and last month', () => {
    expect(monateVon([0, 2, 0, 1, 0])).toEqual([{ monat: 2, n: 2 }, { monat: 3, n: 0 }, { monat: 4, n: 1 }])
  })

  it.each(['de', 'en', 'es'] as const)('has complete texts in %s', (lang) => {
    const d = daten()
    const { texte, schilder } = textePlan(plan(d), d, reviewTexte[lang], sprache(lang), () => 'Admin')
    expect(JSON.stringify([texte, schilder])).not.toMatch(/undefined|NaN|\{\w+\}/)
    expect(schilder.filter((s) => /^M\d/.test(s.fett ?? ''))).toHaveLength(6)
  })
})
