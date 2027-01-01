import type { ReviewEventPart, ReviewMember, TeamYearReview } from '#shared/team-year-review'
import { faelle, TAKT, type Plan } from './plan'

export interface TextEintrag {
  von: number
  bis: number
  titel: string
  gross?: string
  einheit?: string
  zeile?: string
  links?: boolean
  mitte?: boolean
  abstuerze?: number
}

export interface SchildEintrag {
  szene: number
  gruppe: number
  fett?: string
  text: string
  von: number
  bis: number
}

type Lang = 'en' | 'de' | 'es'
type Mehrzahl = (n: number) => string

const mz = (eins: string, viele: string): Mehrzahl => (n) => (n === 1 ? eins : viele)

export interface ReviewTexte {
  nav: string
  titel: string
  intro: string
  laden: string
  fehler: string
  leer: string
  start: string
  pause: string
  weiter: string
  tonAn: string
  tonAus: string
  nochmal: string
  zurueck: string
  zeitleiste: string
  ende: string
  hinweis: string
  keim: (datum: string) => string
  spieler: Mehrzahl
  wand: (datum: string) => string
  wandEinheit: string
  wandZeile: string
  monate: (monat: string) => string
  neue: Mehrzahl
  downloads: (version: string) => string
  downloadsEinheit: Mehrzahl
  downloadsZeile: string
  versionen: string
  versionenEinheit: Mehrzahl
  versionenZeile: (von: string, bis: string, tage: string) => string
  woche: (tag: string) => string
  nachrichten: Mehrzahl
  wocheZeile: string
  uhr: string
  uhrZeile: (n: string) => string
  events: Mehrzahl
  eventsEinheit: Mehrzahl
  teile: Record<ReviewEventPart, string>
  freunde: (monat: string) => string
  freundschaften: Mehrzahl
  wuensche: Mehrzahl
  erfolge: Mehrzahl
  umhaenge: Mehrzahl
  creator: Mehrzahl
  partner: (n: string, zahl: number) => string
  codes: Mehrzahl
  nacht: string
  nachtEnde: string
  nachtEinheit: Mehrzahl
  entschieden: Mehrzahl
  meldungen: Mehrzahl
  pruefungen: Mehrzahl
  einsprueche: Mehrzahl
  bewerbungen: Mehrzahl
  bugs: string
  bugsEinheit: Mehrzahl
  bugsEnde: string
  behoben: Mehrzahl
  team: string
  teamWeiter: string
  finale: string
  ausklang: string
}

export const reviewTexte: Record<Lang, ReviewTexte> = {
  en: {
    nav: 'TRS 2026 review',
    titel: 'TRS 2026',
    intro: 'Our first year as a film, a bit under two minutes with music. Only the team can see this page.',
    laden: 'Counting the year …',
    fehler: 'The review could not be loaded: {error}',
    leer: 'There are no numbers for 2026 yet.',
    start: 'Play film',
    pause: 'Pause',
    weiter: 'Resume',
    tonAn: 'Sound on',
    tonAus: 'Sound off',
    nochmal: 'Watch again',
    zurueck: 'Back to the team area',
    zeitleiste: 'Position in the film',
    ende: 'TRS 2026 in numbers',
    hinweis: 'Deleted accounts and deleted content are missing here, so the real numbers are a little higher. Downloads include updates.',
    keim: (d) => `It all started on ${d}.`,
    spieler: mz('player joined us', 'players joined us'),
    wand: (d) => `Most of them came on ${d}.`,
    wandEinheit: 'in one day',
    wandZeile: 'Every lamp is a day. Brighter means more new players.',
    monate: (m) => `${m} was our strongest month.`,
    neue: mz('new player', 'new players'),
    downloads: (v) => `Version ${v} was downloaded the most.`,
    downloadsEinheit: mz('download', 'downloads'),
    downloadsZeile: 'Updates count too, so this is not the number of people.',
    versionen: 'We kept shipping.',
    versionenEinheit: mz('version', 'versions'),
    versionenZeile: (v, b, t) => `From ${v} to ${b}, on ${t} different days.`,
    woche: (t) => `${t} is the day for chatting.`,
    nachrichten: mz('message', 'messages'),
    wocheZeile: 'Counted only, never read.',
    uhr: 'That is when the chat is busiest.',
    uhrZeile: (n) => `${n} messages in this hour, German time.`,
    events: mz('joined in on Halloween and Christmas.', 'joined in on Halloween and Christmas.'),
    eventsEinheit: mz('player', 'players'),
    teile: { pumpkins: 'Pumpkins found', tricks: 'Trick or treat', doors: 'Doors opened', gifts: 'Gifts found', presents: 'Gifts given' },
    freunde: (m) => `Most of them started in ${m}.`,
    freundschaften: mz('friendship', 'friendships'),
    wuensche: mz('community idea built', 'community ideas built'),
    erfolge: mz('achievement unlocked', 'achievements unlocked'),
    umhaenge: mz('custom cape designed', 'custom capes designed'),
    creator: mz('creator is on board', 'creators are on board'),
    partner: (n, z) => `plus ${n} ${z === 1 ? 'partner' : 'partners'}`,
    codes: mz('code redeemed', 'codes redeemed'),
    nacht: 'And someone always keeps an eye on things.',
    nachtEnde: 'You checked and decided every one of them.',
    nachtEinheit: mz('case', 'cases'),
    entschieden: mz('case decided', 'cases decided'),
    meldungen: mz('report', 'reports'),
    pruefungen: mz('upload', 'uploads'),
    einsprueche: mz('appeal', 'appeals'),
    bewerbungen: mz('application', 'applications'),
    bugs: 'Some things broke.',
    bugsEinheit: mz('bug', 'bugs'),
    bugsEnde: 'You fixed them all.',
    behoben: mz('bug fixed', 'bugs fixed'),
    team: 'This is you.',
    teamWeiter: 'And you.',
    finale: 'Thank you for 2026.',
    ausklang: 'See you in 2027.',
  },
  de: {
    nav: 'TRS-Rückblick 2026',
    titel: 'TRS 2026',
    intro: 'Unser erstes Jahr als Film, knapp zwei Minuten mit Musik. Diese Seite sieht nur das Team.',
    laden: 'Das Jahr wird gezählt …',
    fehler: 'Der Rückblick konnte nicht geladen werden: {error}',
    leer: 'Für 2026 gibt es noch keine Zahlen.',
    start: 'Film starten',
    pause: 'Pause',
    weiter: 'Weiter',
    tonAn: 'Ton an',
    tonAus: 'Ton aus',
    nochmal: 'Nochmal ansehen',
    zurueck: 'Zurück zum Team-Bereich',
    zeitleiste: 'Stelle im Film',
    ende: 'TRS 2026 in Zahlen',
    hinweis: 'Gelöschte Konten und gelöschte Inhalte fehlen hier, in echt war es also etwas mehr. Bei Downloads zählen Updates mit.',
    keim: (d) => `Am ${d} ging es los.`,
    spieler: mz('Spieler ist dazugekommen', 'Spieler sind dazugekommen'),
    wand: (d) => `Am ${d} kamen die meisten.`,
    wandEinheit: 'an einem Tag',
    wandZeile: 'Jede Lampe ist ein Tag. Je heller, desto mehr neue Spieler.',
    monate: (m) => `${m} war unser stärkster Monat.`,
    neue: mz('neuer Spieler', 'neue Spieler'),
    downloads: (v) => `Version ${v} wurde am häufigsten geladen.`,
    downloadsEinheit: mz('Download', 'Downloads'),
    downloadsZeile: 'Updates zählen mit, das ist also nicht die Zahl der Leute.',
    versionen: 'Ständig kam etwas Neues.',
    versionenEinheit: mz('Version', 'Versionen'),
    versionenZeile: (v, b, t) => `Vom ${v} bis zum ${b}, an ${t} verschiedenen Tagen.`,
    woche: (t) => `Am ${t} wird am meisten geschrieben.`,
    nachrichten: mz('Nachricht', 'Nachrichten'),
    wocheZeile: 'Nur gezählt, nie gelesen.',
    uhr: 'Dann ist im Chat am meisten los.',
    uhrZeile: (n) => `${n} Nachrichten in dieser Stunde, deutsche Zeit.`,
    events: mz('war an Halloween und Weihnachten dabei.', 'waren an Halloween und Weihnachten dabei.'),
    eventsEinheit: mz('Spieler', 'Spieler'),
    teile: { pumpkins: 'Kürbisse gefunden', tricks: 'Süßes oder Saures', doors: 'Türchen geöffnet', gifts: 'Geschenke gefunden', presents: 'Geschenke verschenkt' },
    freunde: (m) => `Die meisten begannen im ${m}.`,
    freundschaften: mz('Freundschaft', 'Freundschaften'),
    wuensche: mz('Idee aus der Community umgesetzt', 'Ideen aus der Community umgesetzt'),
    erfolge: mz('Erfolg freigeschaltet', 'Erfolge freigeschaltet'),
    umhaenge: mz('eigener Umhang gestaltet', 'eigene Umhänge gestaltet'),
    creator: mz('Creator ist dabei', 'Creator sind dabei'),
    partner: (n) => `und dazu ${n} Partner`,
    codes: mz('Code eingelöst', 'Codes eingelöst'),
    nacht: 'Und irgendwer passt immer auf.',
    nachtEnde: 'Alle von euch geprüft und entschieden.',
    nachtEinheit: mz('Fall', 'Fälle'),
    entschieden: mz('Fall entschieden', 'Fälle entschieden'),
    meldungen: mz('Meldung', 'Meldungen'),
    pruefungen: mz('Upload', 'Uploads'),
    einsprueche: mz('Einspruch', 'Einsprüche'),
    bewerbungen: mz('Bewerbung', 'Bewerbungen'),
    bugs: 'Manches ging kaputt.',
    bugsEinheit: mz('Fehler', 'Fehler'),
    bugsEnde: 'Ihr habt sie alle behoben.',
    behoben: mz('Fehler behoben', 'Fehler behoben'),
    team: 'Das seid ihr.',
    teamWeiter: 'Und ihr.',
    finale: 'Danke für 2026.',
    ausklang: 'Auf 2027.',
  },
  es: {
    nav: 'Resumen TRS 2026',
    titel: 'TRS 2026',
    intro: 'Nuestro primer año en una película de casi dos minutos con música. Solo el equipo ve esta página.',
    laden: 'Contando el año …',
    fehler: 'No se pudo cargar el resumen: {error}',
    leer: 'Todavía no hay números de 2026.',
    start: 'Ver la película',
    pause: 'Pausa',
    weiter: 'Seguir',
    tonAn: 'Activar sonido',
    tonAus: 'Silenciar',
    nochmal: 'Ver otra vez',
    zurueck: 'Volver al área del equipo',
    zeitleiste: 'Posición en la película',
    ende: 'TRS 2026 en números',
    hinweis: 'Faltan las cuentas y los contenidos borrados, así que en realidad fue un poco más. Las descargas incluyen actualizaciones.',
    keim: (d) => `Todo empezó el ${d}.`,
    spieler: mz('jugador se ha unido', 'jugadores se han unido'),
    wand: (d) => `La mayoría llegó el ${d}.`,
    wandEinheit: 'en un día',
    wandZeile: 'Cada lámpara es un día. Cuanto más brilla, más jugadores nuevos.',
    monate: (m) => `El mejor mes fue ${m}.`,
    neue: mz('jugador nuevo', 'jugadores nuevos'),
    downloads: (v) => `La versión ${v} fue la más descargada.`,
    downloadsEinheit: mz('descarga', 'descargas'),
    downloadsZeile: 'Las actualizaciones también cuentan, no es el número de personas.',
    versionen: 'Siempre había algo nuevo.',
    versionenEinheit: mz('versión', 'versiones'),
    versionenZeile: (v, b, t) => `Del ${v} al ${b}, en ${t} días distintos.`,
    woche: (t) => `El ${t} es cuando más se escribe.`,
    nachrichten: mz('mensaje', 'mensajes'),
    wocheZeile: 'Solo contados, nunca leídos.',
    uhr: 'A esa hora hay más movimiento en el chat.',
    uhrZeile: (n) => `${n} mensajes en esa hora, hora alemana.`,
    events: mz('participó en Halloween y Navidad.', 'participaron en Halloween y Navidad.'),
    eventsEinheit: mz('jugador', 'jugadores'),
    teile: { pumpkins: 'Calabazas encontradas', tricks: 'Truco o trato', doors: 'Casillas abiertas', gifts: 'Regalos encontrados', presents: 'Regalos enviados' },
    freunde: (m) => `La mayoría empezó en ${m}.`,
    freundschaften: mz('amistad', 'amistades'),
    wuensche: mz('idea de la comunidad hecha realidad', 'ideas de la comunidad hechas realidad'),
    erfolge: mz('logro desbloqueado', 'logros desbloqueados'),
    umhaenge: mz('capa propia diseñada', 'capas propias diseñadas'),
    creator: mz('creador está con nosotros', 'creadores están con nosotros'),
    partner: (n, z) => `y ${n} ${z === 1 ? 'socio' : 'socios'}`,
    codes: mz('código canjeado', 'códigos canjeados'),
    nacht: 'Y siempre hay alguien vigilando.',
    nachtEnde: 'Los habéis revisado y decidido todos.',
    nachtEinheit: mz('caso', 'casos'),
    entschieden: mz('caso decidido', 'casos decididos'),
    meldungen: mz('reporte', 'reportes'),
    pruefungen: mz('subida', 'subidas'),
    einsprueche: mz('apelación', 'apelaciones'),
    bewerbungen: mz('solicitud', 'solicitudes'),
    bugs: 'Algunas cosas se rompieron.',
    bugsEinheit: mz('error', 'errores'),
    bugsEnde: 'Los habéis arreglado todos.',
    behoben: mz('error arreglado', 'errores arreglados'),
    team: 'Sois vosotros.',
    teamWeiter: 'Y vosotros.',
    finale: 'Gracias por 2026.',
    ausklang: 'Nos vemos en 2027.',
  },
}

export interface Sprache {
  zahl: (n: number) => string
  monat: (m: number) => string
  tag: (wt: number, kurz?: boolean) => string
  datum: (iso: string) => string
}

export function sprache(lang: Lang): Sprache {
  const ort = lang === 'en' ? 'en-GB' : lang
  const nf = new Intl.NumberFormat(ort, { useGrouping: 'always' } as Intl.NumberFormatOptions)
  const mf = new Intl.DateTimeFormat(ort, { month: 'long', timeZone: 'UTC' })
  const tf = { long: new Intl.DateTimeFormat(ort, { weekday: 'long', timeZone: 'UTC' }), short: new Intl.DateTimeFormat(ort, { weekday: 'short', timeZone: 'UTC' }) }
  const df = new Intl.DateTimeFormat(ort, { day: 'numeric', month: 'long', timeZone: 'UTC' })
  return {
    zahl: (n) => nf.format(Math.round(n)),
    monat: (m) => mf.format(Date.UTC(2026, m - 1, 1)),
    tag: (wt, kurz) => tf[kurz ? 'short' : 'long'].format(Date.UTC(2026, 0, 5 + wt)),
    datum: (iso) => df.format(Date.parse(`${iso}T00:00:00Z`)),
  }
}

const uhr = (h: number) => `${String(h).padStart(2, '0')}:00`

function spitze(werte: number[]): number {
  return werte.indexOf(Math.max(...werte))
}

export function textePlan(plan: Plan, d: TeamYearReview, w: ReviewTexte, sp: Sprache, rolle: (m: ReviewMember) => string): { texte: TextEintrag[], schilder: SchildEintrag[] } {
  const texte: TextEintrag[] = []
  const schilder: SchildEintrag[] = []
  let teamSeite = 0

  plan.szenen.forEach((s, k) => {
    const text = (e: Partial<TextEintrag> & { titel: string }) => texte.push({ von: s.start + 0.3, bis: s.ende - 0.15, ...e })
    const schild = (gruppe: number, inhalt: string, fett?: string) => schilder.push({ szene: k, gruppe, fett, text: inhalt, von: s.start + 0.8, bis: s.ende - 0.2 })
    const zahl = (titel: Mehrzahl, n: number, zeile?: string) => text({ titel: titel(n), zeile, mitte: true })
    switch (s.id) {
      case 'keim': {
        const erster = [d.releases?.days[0]?.day, d.players.days[0]?.day].filter((x) => x !== undefined).sort()[0]
        text({ von: 0.5, titel: erster ? w.keim(sp.datum(erster)) : w.titel, mitte: true })
        break
      }
      case 'spieler':
        zahl(w.spieler, d.players.total)
        break
      case 'wand': {
        const best = [...d.players.days].sort((a, b) => b.n - a.n)[0]!
        text({ titel: w.wand(sp.datum(best.day)), gross: sp.zahl(best.n), einheit: w.wandEinheit, zeile: w.wandZeile, links: true })
        break
      }
      case 'monate': {
        const best = [...plan.neueMonate].sort((a, b) => b.n - a.n)[0]!
        text({ titel: w.monate(sp.monat(best.monat)), gross: sp.zahl(best.n), einheit: w.neue(best.n), links: true })
        plan.neueMonate.forEach((m, i) => schild(i, sp.zahl(m.n), sp.monat(m.monat)))
        break
      }
      case 'downloads': {
        const r = d.releases!
        text({ titel: w.downloads(r.top[0]!.version), gross: sp.zahl(r.downloads), einheit: w.downloadsEinheit(r.downloads), zeile: w.downloadsZeile, links: true })
        r.top.forEach((v, i) => schild(i, sp.zahl(v.downloads), v.version))
        break
      }
      case 'versionen': {
        const r = d.releases!
        text({ titel: w.versionen, gross: sp.zahl(r.total), einheit: w.versionenEinheit(r.total), zeile: w.versionenZeile(sp.datum(r.days[0]!.day), sp.datum(r.days.at(-1)!.day), sp.zahl(r.days.length)), links: true })
        break
      }
      case 'woche':
        text({ titel: w.woche(sp.tag(spitze(d.messages.weekdays))), gross: sp.zahl(d.messages.total), einheit: w.nachrichten(d.messages.total), zeile: w.wocheZeile, links: true })
        d.messages.weekdays.forEach((n, i) => schild(i, sp.zahl(n), sp.tag(i, true)))
        break
      case 'uhr': {
        const h = spitze(d.messages.hours)
        text({ titel: w.uhr, gross: uhr(h), zeile: w.uhrZeile(sp.zahl(d.messages.hours[h]!)), links: true })
        for (const x of [0, 6, 12, 18]) schild(x, uhr(x))
        break
      }
      case 'events':
        text({ titel: w.events(d.events.participants), gross: sp.zahl(d.events.participants), einheit: w.eventsEinheit(d.events.participants), links: true })
        plan.eventTeile.forEach((e, i) => schild(i, sp.zahl(e.n), w.teile[e.id]))
        break
      case 'freunde': {
        const best = [...plan.freundeMonate].sort((a, b) => b.n - a.n)[0]!
        text({ titel: w.freunde(sp.monat(best.monat)), gross: sp.zahl(d.friendships.total), einheit: w.freundschaften(d.friendships.total), links: true })
        plan.freundeMonate.forEach((m, i) => schild(i, sp.zahl(m.n), sp.monat(m.monat)))
        break
      }
      case 'wuensche':
        zahl(w.wuensche, d.team.wishesDone)
        break
      case 'erfolge':
        zahl(w.erfolge, d.achievements)
        break
      case 'umhaenge':
        zahl(w.umhaenge, d.capes)
        break
      case 'creator':
        zahl(w.creator, d.creators, d.partners > 0 ? w.partner(sp.zahl(d.partners), d.partners) : undefined)
        break
      case 'codes':
        zahl(w.codes, d.codes)
        break
      case 'nacht': {
        const mitte = (s.start + s.ende) / 2
        const n = faelle(d)
        const teile = ([[d.team.reports, w.meldungen], [d.team.uploads, w.pruefungen], [d.team.appeals, w.einsprueche], [d.team.applications, w.bewerbungen]] as const)
          .filter(([x]) => x > 0).map(([x, wort]) => `${sp.zahl(x)} ${wort(x)}`)
        text({ titel: w.nacht, bis: mitte - 0.1 })
        text({ von: mitte + 0.12, titel: w.nachtEnde, gross: sp.zahl(n), einheit: w.nachtEinheit(n), zeile: teile.join(', ') })
        break
      }
      case 'fehler':
        text({ titel: w.bugs, abstuerze: d.team.bugsFixed, einheit: w.bugsEinheit(d.team.bugsFixed), links: true, bis: s.ende - TAKT - 0.1 })
        text({ von: s.ende - TAKT + 0.05, titel: w.bugsEnde, mitte: true })
        break
      case 'team':
        text({ titel: teamSeite++ ? w.teamWeiter : w.team, mitte: true })
        s.leute.forEach((m, i) => schild(i, rolle(m), m.name))
        break
      case 'finale': {
        const mitte = (s.start + s.ende) / 2
        text({ titel: w.finale, mitte: true, bis: mitte - 0.1 })
        text({ von: mitte + 0.1, bis: plan.ende, titel: w.ausklang, mitte: true })
        break
      }
    }
  })
  return { texte, schilder }
}

export function uebersicht(d: TeamYearReview, w: ReviewTexte, sp: Sprache): { zahl: string, wort: string }[] {
  const zeilen: [number, Mehrzahl][] = [
    [d.players.total, w.neue],
    [d.releases?.downloads ?? 0, w.downloadsEinheit],
    [d.releases?.total ?? 0, w.versionenEinheit],
    [d.messages.total, w.nachrichten],
    [d.friendships.total, w.freundschaften],
    [d.achievements, w.erfolge],
    [d.capes, w.umhaenge],
    [d.codes, w.codes],
    [d.team.wishesDone, w.wuensche],
    [d.team.bugsFixed, w.behoben],
    [faelle(d), w.entschieden],
  ]
  return zeilen.filter(([n]) => n > 0).map(([n, wort]) => ({ zahl: sp.zahl(n), wort: wort(n) }))
}
