import { tagNummer, turmInstanzen } from './daten'
import { TAKT, type Plan, type SzenenArt } from './plan'
import type { YearReview } from './schema'

export interface TextEintrag {
  von: number
  bis: number
  titel: string
  gross?: string
  einheit?: string
  zeile?: string
  links?: boolean
  mitte?: boolean
  uhr?: string
  uhrMinuten?: number
  abstuerze?: number
}

export interface SchildEintrag {
  art: SzenenArt
  gruppe: number
  fett?: string
  text: string
  von: number
  bis: number
}

export type Uebersetzer = (key: string, params?: Record<string, string | number>, anzahl?: number) => string

export interface Sprache {
  lang: string
  zahl: (n: number) => string
  monat: (m: number) => string
  datum: (iso: string) => string
  uhr: (h: number) => string
  zeit: (iso: string) => string
}

export function sprache(lang: string): Sprache {
  const nf = new Intl.NumberFormat(lang)
  const mf = new Intl.DateTimeFormat(lang, { month: 'long', timeZone: 'UTC' })
  const df = new Intl.DateTimeFormat(lang, { day: 'numeric', month: 'long', timeZone: 'UTC' })
  return {
    lang,
    zahl: (n) => nf.format(Math.round(n)),
    monat: (m) => mf.format(new Date(Date.UTC(2026, m - 1, 1))),
    datum: (iso) => df.format(new Date(tagNummer(iso) * 86_400_000)),
    uhr: (h) => `${String(h).padStart(2, '0')}:00`,
    zeit: (iso) => iso.slice(11, 16),
  }
}

const TAGESZEIT = ['night', 'morning', 'noon', 'afternoon', 'evening'] as const

function tageszeit(h: number): (typeof TAGESZEIT)[number] {
  if (h < 5) return 'night'
  if (h < 11) return 'morning'
  if (h < 14) return 'noon'
  if (h < 18) return 'afternoon'
  return 'evening'
}

export function serverName(host: string): string {
  return host.replace(/^(play|mc|www|eu|na|de|join|hub)\./, '')
}

export interface Ausgabe {
  texte: TextEintrag[]
  schilder: SchildEintrag[]
}

export function textePlan(plan: Plan, daten: YearReview, tr: Uebersetzer, sp: Sprache): Ausgabe {
  const texte: TextEintrag[] = []
  const schilder: SchildEintrag[] = []
  const kenn = plan.kenn
  const stunden = daten.totalSeconds / 3600
  const spanne = (k: number) => ({ von: plan.szenen[k]!.start, bis: plan.szenen[k]!.ende })
  const ueber = (art: SzenenArt) => plan.szenen.findIndex((s) => s.art === art)

  plan.szenen.forEach((s, k) => {
    const { von, bis } = spanne(k)
    const titel = (key: string, p?: Record<string, string | number>, n?: number) => tr(`yearReview.scene.${key}`, p, n)
    const eintrag = (e: Partial<TextEintrag> & { titel: string }) => texte.push({ von: von + 0.3, bis: bis - 0.15, ...e, titel: e.titel })
    switch (s.art) {
      case 'keim': {
        const monat = daten.firstDay ? sp.monat(Number(daten.firstDay.slice(5, 7))) : ''
        texte.push({ von: 0.5, bis: (plan.szenen[1]?.start ?? bis) - 0.15, titel: titel('keim', { monat }), mitte: true })
        break
      }
      case 'stunden':
        eintrag({ titel: titel('stunden', { n: Math.round(stunden) }, Math.round(stunden)), mitte: true })
        break
      case 'wand':
        eintrag({ titel: titel('wand'), gross: sp.zahl(kenn.tage), einheit: tr('yearReview.scene.wandEinheit', undefined, kenn.tage), zeile: titel('wandZeile'), links: true })
        break
      case 'monate': {
        const best = [...kenn.monate].sort((a, b) => b.seconds - a.seconds)[0]
        if (best) {
          const h = best.seconds / 3600
          eintrag({ titel: titel('monate', { monat: sp.monat(best.monat) }), gross: sp.zahl(h), einheit: tr('yearReview.scene.monateEinheit', undefined, Math.round(h)), zeile: titel('monateZeile'), links: true })
        }
        kenn.monate.forEach((m, i) => schilder.push({ art: 'monate', gruppe: i, fett: sp.monat(m.monat), text: sp.zahl(m.seconds / 3600) + ' h', von: von + 0.6, bis: bis - 0.2 }))
        break
      }
      case 'turm': {
        const top = [...daten.instances].sort((a, b) => b.seconds - a.seconds)[0]
        if (top) {
          const anteil = (top.seconds / Math.max(1, daten.totalSeconds)) * 100
          eintrag({ titel: titel('turm'), gross: anteil >= 25 ? sp.zahl(Math.min(100, anteil)) : sp.zahl(top.seconds / 3600), einheit: anteil >= 25 ? titel('turmEinheit') : tr('yearReview.scene.monateEinheit', undefined, Math.round(top.seconds / 3600)), zeile: titel('turmZeile', { name: top.name, n: sp.zahl(top.seconds / 3600) }, Math.round(top.seconds / 3600)), links: true })
        }
        turmInstanzen(daten).forEach((inst, i) => schilder.push({ art: 'turm', gruppe: i, fett: inst.name, text: sp.zahl(inst.seconds / 3600) + ' h', von: von + 0.9, bis: bis - 0.2 }))
        break
      }
      case 'serie': {
        const serie = kenn.serie
        if (serie) {
          eintrag({ titel: titel('serie'), gross: sp.zahl(serie.laenge), einheit: tr('yearReview.scene.serieEinheit', undefined, serie.laenge), zeile: titel('serieZeile', { von: sp.datum(serie.start), bis: sp.datum(serie.ende) }), links: true })
        }
        break
      }
      case 'woche': {
        const wert = kenn.wochentage
        const wochenende = (wert[5]! + wert[6]!) / 3600
        const titelWoche = kenn.wochenendAnteil >= 0.35 ? titel('wochenende') : titel('woche')
        eintrag({ titel: titelWoche, gross: sp.zahl(wochenende), einheit: tr('yearReview.scene.wochenendEinheit', undefined, Math.round(wochenende)), links: true })
        const namen = ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so']
        namen.forEach((n, i) => schilder.push({ art: 'woche', gruppe: i, fett: tr(`yearReview.weekday.${n}`), text: sp.zahl(wert[i]! / 3600) + ' h', von: von + 0.6, bis: bis - 0.2 }))
        break
      }
      case 'uhr': {
        const h = daten.hours.indexOf(Math.max(...daten.hours))
        eintrag({ titel: titel('uhr', { zeit: tr(`yearReview.tageszeit.${tageszeit(h)}`) }), gross: sp.uhr(h), einheit: '', zeile: titel('uhrZeile', { n: sp.zahl(daten.hours[h]! / 3600) }, Math.round(daten.hours[h]! / 3600)), links: true })
        for (const h0 of [0, 6, 12, 18]) schilder.push({ art: 'uhr', gruppe: h0, text: sp.uhr(h0), von: von + 0.9, bis: bis - 0.2 })
        break
      }
      case 'server': {
        const server = [...daten.servers].sort((a, b) => b.seconds - a.seconds)
        const top = server[0]
        if (top) {
          eintrag({ titel: titel('server', { host: serverName(top.host) }), gross: sp.zahl(top.seconds / 3600), einheit: tr('yearReview.scene.serverEinheit', undefined, Math.round(top.seconds / 3600)), zeile: tr('yearReview.scene.serverZeile', { n: sp.zahl(top.joins) }, top.joins), links: true })
        }
        server.forEach((srv, i) => schilder.push({ art: 'server', gruppe: i, fett: serverName(srv.host), text: sp.zahl(srv.seconds / 3600) + ' h', von: von + 0.9, bis: bis - 0.2 }))
        break
      }
      case 'freunde': {
        const freunde = [...daten.friends].sort((a, b) => b.days - a.days)
        const top = freunde[0]
        if (top) {
          eintrag({ titel: titel('freunde', { name: top.name }), gross: sp.zahl(top.days), einheit: tr('yearReview.scene.freundeEinheit', undefined, top.days), zeile: titel('freundeZeile'), links: true })
        }
        freunde.forEach((f, i) => schilder.push({ art: 'freunde', gruppe: i, fett: f.name, text: tr('yearReview.scene.freundTage', { n: sp.zahl(f.days) }, f.days), von: von + 0.9, bis: bis - 0.2 }))
        break
      }
      case 'freundechat':
        eintrag({ titel: titel('freundechat'), zeile: daten.topChat ? titel('freundechatZeile', { name: daten.topChat.name }) : undefined, mitte: true })
        break
      case 'nachrichten':
        eintrag({ titel: titel('nachrichten'), mitte: true })
        break
      case 'mods':
        eintrag({ titel: titel('mods'), mitte: true })
        break
      case 'clips':
        eintrag({ titel: titel('clips'), mitte: true })
        break
      case 'screenshots':
        eintrag({ titel: titel('screenshots'), mitte: true })
        break
      case 'nacht': {
        const l = daten.longest
        const mitte = von + (bis - von) / 2
        const stundenAm = Math.round((l?.seconds ?? 0) / 3600)
        eintrag({ titel: titel('nacht'), uhr: l ? sp.zeit(l.start) : undefined, uhrMinuten: Math.round((l?.seconds ?? 0) / 60), bis: mitte - 0.1 })
        eintrag({ von: mitte + 0.12, titel: titel('nachtEnde'), gross: sp.zahl(stundenAm), einheit: tr('yearReview.scene.nachtEinheit', undefined, stundenAm), zeile: titel('nachtZeile') })
        break
      }
      case 'sitzungen':
        eintrag({ titel: titel('sitzungen'), gross: sp.zahl(daten.sessions), einheit: tr('yearReview.scene.sitzungenEinheit', undefined, daten.sessions), links: true })
        break
      case 'sturz':
        eintrag({ titel: titel('sturz'), abstuerze: daten.crashes, einheit: tr('yearReview.scene.sturzEinheit', undefined, daten.crashes), links: true, bis: bis - TAKT - 0.1 })
        texte.push({ von: bis - TAKT + 0.05, bis: bis - 0.1, titel: titel('sturzEnde'), mitte: true })
        break
      case 'finale': {
        const tage = Math.round(stunden / 24)
        eintrag({ titel: titel('finale'), zeile: titel('finaleZeile', { h: sp.zahl(stunden), d: sp.zahl(tage) }, Math.round(stunden)), mitte: true, bis: (von + bis) / 2 - 0.1 })
        break
      }
    }
  })

  const finale = ueber('finale')
  if (finale >= 0) {
    const wechsel = (plan.szenen[finale]!.start + plan.szenen[finale]!.ende) / 2
    texte.push({ von: wechsel + 0.1, bis: plan.ende, titel: tr('yearReview.scene.ausklang'), mitte: true })
  }
  return { texte, schilder }
}
