import { REVIEW_EVENT_PARTS, type ReviewEventPart, type ReviewMember, type TeamYearReview } from '#shared/team-year-review'
import { balkenForm, bodenForm, jahresForm, kalenderForm, keimForm, koepfeForm, nachtForm, ringForm, turmForm, uhrForm, wocheForm, zahlForm, type Lampe } from './formen'
import { kalender, type Kalender } from './kalender'
import type { Farbe } from './kopf'

// Takt-Raster: nicht ohne neues Lied ändern
export const T0 = 4.11
export const TAKT = 1.9717
export const SCHLAG = TAKT / 4
export const ENDE = 112.06
export const MAX_STURZ = 26
export const KOEPFE_JE_BILD = 6

export function takt(n: number): number {
  return T0 + n * TAKT + (n >= 36 ? 0.04 : n >= 20 ? 0.02 : 0)
}

export type Form = 'keim' | 'zahl' | 'wand' | 'balken' | 'turm' | 'leitung' | 'woche' | 'uhr' | 'ring' | 'koepfe' | 'nacht' | 'sturz' | 'finale'

export type SzenenId =
  | 'keim' | 'spieler' | 'wand' | 'monate' | 'downloads' | 'versionen' | 'woche' | 'uhr' | 'events' | 'freunde'
  | 'wuensche' | 'erfolge' | 'umhaenge' | 'creator' | 'codes' | 'nacht' | 'fehler' | 'team' | 'finale'

export interface Szene {
  id: SzenenId
  form: Form
  start: number
  ende: number
  kamera: number
  ziel: Lampe[]
  leute: ReviewMember[]
}

export interface Schnitt {
  von: number
  bis: number
  tau: number
}

export interface Monat {
  monat: number
  n: number
}

export interface Plan {
  szenen: Szene[]
  schnitte: Schnitt[]
  ende: number
  leitung: number[]
  leitungSchritt: number
  sturzZeiten: number[]
  jahreswechsel: number
  neueMonate: Monat[]
  freundeMonate: Monat[]
  eventTeile: { id: ReviewEventPart, n: number }[]
}

interface Block {
  id: SzenenId
  form: Form
  kamera: number
  bis: number
  da: boolean
  ziel: () => Lampe[]
  leute?: ReviewMember[]
}

export function faelle(d: TeamYearReview): number {
  return d.team.reports + d.team.uploads + d.team.appeals + d.team.applications
}

export function monateVon(werte: number[]): Monat[] {
  const erster = werte.findIndex((n) => n > 0)
  const letzter = werte.findLastIndex((n) => n > 0)
  return erster < 0 ? [] : werte.slice(erster, letzter + 1).map((n, i) => ({ monat: erster + i + 1, n }))
}

export function gruppen<T>(liste: T[], hoechstens = KOEPFE_JE_BILD): T[][] {
  const seiten = Math.ceil(liste.length / hoechstens)
  const out: T[][] = []
  let von = 0
  for (let i = 0; i < seiten; i++) {
    const n = Math.ceil((liste.length - von) / (seiten - i))
    out.push(liste.slice(von, von + n))
    von += n
  }
  return out
}

function spielerMonate(d: TeamYearReview): number[] {
  const out = Array.from({ length: 12 }, () => 0)
  for (const t of d.players.days) out[Number(t.day.slice(5, 7)) - 1]! += t.n
  return out
}

function belegt(werte: number[]): number {
  return werte.filter((n) => n > 0).length
}

function bloecke(d: TeamYearReview, farben: Map<ReviewMember, Farbe[]>, p: Pick<Plan, 'neueMonate' | 'freundeMonate' | 'eventTeile'>, kal: Kalender, kalVersionen: Kalender): Block[] {
  const r = d.releases
  const zahl = (id: SzenenId, n: number, bis: number, kamera: number): Block => ({ id, form: 'zahl', kamera, bis: takt(bis), da: n > 0, ziel: () => zahlForm(n) })
  const seiten = gruppen(d.members)
  const teamEnde = seiten.length > 2 ? 51 : 49
  return [
    { id: 'keim', form: 'keim', kamera: 0, bis: takt(0), da: true, ziel: keimForm },
    zahl('spieler', d.players.total, 2, 1),
    { id: 'wand', form: 'wand', kamera: 2, bis: takt(5), da: d.players.days.length > 1, ziel: () => kalenderForm(kal) },
    { id: 'monate', form: 'balken', kamera: 3, bis: takt(8), da: p.neueMonate.length > 1, ziel: () => balkenForm(p.neueMonate.map((m) => m.n)) },
    { id: 'downloads', form: 'turm', kamera: 4, bis: takt(12), da: !!r && r.top.length > 1 && r.downloads > 0, ziel: () => turmForm(r!.top.map((v) => v.downloads)) },
    { id: 'versionen', form: 'leitung', kamera: 5, bis: takt(16), da: !!r && r.days.length > 1, ziel: () => bodenForm(kalVersionen) },
    { id: 'woche', form: 'woche', kamera: 6, bis: takt(19), da: belegt(d.messages.weekdays) > 1, ziel: () => wocheForm(d.messages.weekdays) },
    { id: 'uhr', form: 'uhr', kamera: 7, bis: takt(23), da: belegt(d.messages.hours) > 1, ziel: () => uhrForm(d.messages.hours) },
    { id: 'events', form: 'ring', kamera: 8, bis: takt(27), da: p.eventTeile.length > 0, ziel: () => ringForm(p.eventTeile.map((e) => e.n)) },
    { id: 'freunde', form: 'balken', kamera: 3, bis: takt(31), da: p.freundeMonate.length > 1, ziel: () => balkenForm(p.freundeMonate.map((m) => m.n)) },
    zahl('wuensche', d.team.wishesDone, 32, 10),
    zahl('erfolge', d.achievements, 33, 10),
    zahl('umhaenge', d.capes, 34, 11),
    zahl('creator', d.creators, 35, 12),
    zahl('codes', d.codes, 36, 13),
    { id: 'nacht', form: 'nacht', kamera: 14, bis: takt(40), da: faelle(d) > 0, ziel: nachtForm },
    { id: 'fehler', form: 'sturz', kamera: 15, bis: takt(45), da: d.team.bugsFixed > 0, ziel: () => kalenderForm(kal) },
    ...seiten.map((leute, i): Block => ({
      id: 'team', form: 'koepfe', kamera: 9, da: true, leute,
      bis: takt(45 + ((teamEnde - 45) * (i + 1)) / seiten.length),
      ziel: () => koepfeForm(leute.map((m) => farben.get(m)!)),
    })),
    { id: 'finale', form: 'finale', kamera: 16, bis: ENDE, da: true, ziel: () => jahresForm(d.year) },
  ]
}

// Der Song läuft immer ganz, Nachbarn teilen sich freie Takte
function lueckenFuellen(szenen: Szene[]) {
  for (let i = 1; i < szenen.length; i++) {
    const davor = szenen[i - 1]!
    const danach = szenen[i]!
    const takte = Math.round((danach.start - davor.ende) / TAKT)
    if (takte < 1) continue
    const grenze = i === 1 ? davor.ende : davor.ende + (danach.start - davor.ende) * (Math.ceil(takte / 2) / takte)
    davor.ende = danach.start = grenze
  }
}

export function planen(d: TeamYearReview, farben: Map<ReviewMember, Farbe[]>): Plan {
  const teile = {
    neueMonate: monateVon(spielerMonate(d)),
    freundeMonate: monateVon(d.friendships.months),
    eventTeile: REVIEW_EVENT_PARTS.map((id) => ({ id, n: d.events.parts[id] })).filter((e) => e.n > 0).sort((a, b) => b.n - a.n),
  }
  const kal = kalender(d.year, d.players.days)
  const kalVersionen = kalender(d.year, d.releases?.days ?? [])
  const szenen: Szene[] = []
  let von = 0
  for (const b of bloecke(d, farben, teile, kal, kalVersionen)) {
    if (b.da) szenen.push({ id: b.id, form: b.form, kamera: b.kamera, start: von, ende: b.bis, ziel: b.ziel(), leute: b.leute ?? [] })
    von = b.bis
  }
  lueckenFuellen(szenen)

  const leitung = kalVersionen.zellen.flatMap((z, i) => (z.n > 0 ? [i] : []))
  const boden = szenen.find((s) => s.form === 'leitung')
  const finale = szenen.at(-1)!
  const sturz = szenen.find((s) => s.form === 'sturz')
  const fallende = Math.min(d.team.bugsFixed, MAX_STURZ, kal.zellen.length)
  return {
    ...teile,
    szenen,
    schnitte: [{ von: 0, bis: ENDE, tau: 0 }],
    ende: ENDE,
    leitung,
    jahreswechsel: finale.start + Math.round((finale.ende - finale.start) / TAKT / 2) * TAKT,
    leitungSchritt: boden ? Math.min(SCHLAG, (boden.ende - boden.start - 1.5) / leitung.length) : SCHLAG,
    sturzZeiten: sturz
      ? Array.from({ length: fallende }, (_, i) => sturz.start + 0.25 + ((sturz.ende - sturz.start - TAKT - 0.6) * i) / Math.max(1, fallende - 1))
      : [],
  }
}

export function szeneBei(plan: Plan, t: number): number {
  return Math.max(0, plan.szenen.findLastIndex((s) => s.start <= t))
}
