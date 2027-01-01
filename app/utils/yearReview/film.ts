import { N, bodenForm, freundeForm, kalenderForm, monatForm, nachtForm, serverForm, sitzungForm, turmForm, uhrForm, wocheForm, zuf, ziffern, type Lampe } from './formen'
import { KAMERA_BILDER } from './kamera-bilder'
import type { Kalender } from './daten'
import { kleinsterAbstand, rahmenFuer, ueberstand, type Punkt, type Rahmen } from './einpassen'
import { ENDE, liedZeit, SCHLAG, T0, TAKT, type Plan, type SzenenArt } from './plan'
import type { SchildEintrag, TextEintrag } from './texte'
import type { YearReview } from './schema'

type Three = typeof import('three')
type Vec = [number, number, number]

export interface FilmDaten {
  plan: Plan
  daten: YearReview
  kal: Kalender
  kopfFarben: [number, number, number][][]
  texte: TextEintrag[]
  schilder: SchildEintrag[]
}

export interface FilmOptionen {
  ruhig: boolean
}

const KAM_INDEX: Record<SzenenArt, number> = {
  keim: 0,
  stunden: 1,
  wand: 2,
  monate: 3,
  turm: 4,
  serie: 5,
  woche: 6,
  uhr: 7,
  server: 8,
  freunde: 9,
  nachrichten: 10,
  mods: 11,
  clips: 12,
  screenshots: 13,
  nacht: 14,
  sitzungen: 14,
  sturz: 15,
  finale: 16,
}

const FREI: ReadonlySet<SzenenArt> = new Set(['keim', 'nacht', 'sitzungen'])

function stichproben(art: SzenenArt): number[] {
  return art === 'finale' ? [0.04, 0.2, 0.5, 1] : [0.12, 0.18, 0.26, 0.36, 0.5, 0.65, 0.82, 1]
}

const klemm = (v: number, a = 0, z = 1) => Math.min(z, Math.max(a, v))
const mix = (a: number, z: number, k: number) => a + (z - a) * k
const aus = (k: number) => 1 - Math.pow(1 - klemm(k), 4)
const io = (k: number) => {
  k = klemm(k)
  return k * k * (3 - 2 * k)
}
const feder = (k: number) => {
  k = klemm(k)
  return k === 0 || k === 1 ? k : 1 - Math.pow(2, -9 * k) * Math.cos(k * 9.4)
}
const smooth5 = (u: number) => u * u * u * (u * (6 * u - 15) + 10)

export function lichtStaerke(
  art: SzenenArt,
  i: number,
  f: Lampe,
  t: number,
  d: number,
  szene: { lied: number; schritt: number; serie: Map<number, number>; sturzAbBis: number; fallen: Map<number, number> },
): number {
  const puls = Math.exp(-(((((szene.lied - T0) / SCHLAG) % 1) + 1) % 1) * 3.2)
  switch (art) {
    case 'keim':
      return i === 0 ? 0.25 + 0.75 * Math.exp(-((t / 0.5) % 1) * 3) * klemm(t / 3.6) : 0
    case 'stunden':
    case 'nachrichten':
    case 'mods':
    case 'clips':
    case 'screenshots':
    case 'sitzungen':
      return f.l * (0.72 + 0.28 * puls)
    case 'wand':
      return f.l * aus((d - 0.35 - (f.v ?? 0)) / 0.35) * (0.85 + 0.15 * puls)
    case 'monate':
      return f.k === undefined ? 0 : f.l * aus((d - 0.35 - (f.j ?? 0) * 0.022) / 0.25) * (f.k === 1 ? 0.85 + 0.2 * puls : 1)
    case 'turm':
      return f.k === undefined ? 0 : f.l * (f.k === 0 ? aus((d - 0.5 - (f.j ?? 0) * 0.025) / 0.3) : aus((d - 2.6 - f.k * 0.25) / 0.4)) * (0.8 + 0.2 * puls)
    case 'serie': {
      const q = szene.serie.get(i)
      if (q === undefined) return 0
      const n = (d - 0.5) / szene.schritt
      return n > q ? 0.55 + 0.6 * Math.exp(-(n - q) * 0.7) : 0.08
    }
    case 'woche':
      return f.k === undefined ? 0 : f.l * aus((d - 0.3 - f.k * 0.16 - ((f.j ?? 0) >> 1) * 0.03) / 0.25) * (f.k > 4 ? 0.82 + 0.22 * puls : 1)
    case 'uhr': {
      if (f.st === undefined) return 0
      const n = (d / (TAKT * 2)) * 24
      return n < f.st ? 0 : f.l * 0.75
    }
    case 'server':
      return f.q === undefined ? 0 : f.l * aus((d - 0.5 - f.q * 1.9) / 0.2) * (f.k === 0 ? 0.84 + 0.2 * puls : 1)
    case 'freunde':
      return 0
    case 'nacht':
      return i === 0 ? 0.75 + 0.12 * Math.sin(t * 2.1) : 0
    case 'sturz': {
      const q = szene.fallen.get(i)
      if (q !== undefined && t > q && t < szene.sturzAbBis) return 0
      return f.l * 0.8
    }
    case 'finale': {
      const spalte = (f.v ?? 0) / 0.11
      return f.l * (0.7 + 0.55 * Math.exp(-Math.pow(spalte / 2 - ((d / SCHLAG / 2) % 8), 2) * 1.3))
    }
  }
}

function zielFuer(art: SzenenArt, feld: FilmDaten): Lampe[] {
  const { daten, kal, kopfFarben, plan } = feld
  const zahl = (n: number) => ziffern(String(Math.min(Math.round(n), 999999)))
  switch (art) {
    case 'keim':
      return Array.from({ length: N }, (_, i) => (i === 0 ? { x: 0, y: 2.6, z: 0, s: 1, l: 0.5 } : { x: (zuf(i, 0) - 0.5) * 30, y: (zuf(i, 1) - 0.35) * 12, z: -8 - zuf(i, 2) * 30, s: 0.35 + zuf(i, 3) * 0.5, l: 0 }))
    case 'stunden':
      return zahl(daten.totalSeconds / 3600)
    case 'nachrichten':
      return zahl(daten.messages)
    case 'mods':
      return zahl(daten.mods)
    case 'clips':
      return zahl(daten.clips)
    case 'screenshots':
      return zahl(daten.screenshots)
    case 'wand':
      return kalenderForm(kal)
    case 'monate':
      return monatForm(plan.kenn.monate)
    case 'turm':
      return turmForm(daten.instances)
    case 'serie':
      return bodenForm(kal)
    case 'woche':
      return wocheForm(plan.kenn.wochentage)
    case 'uhr':
      return uhrForm(daten.hours)
    case 'server':
      return serverForm(daten.servers)
    case 'freunde':
      return freundeForm(kopfFarben)
    case 'nacht':
      return nachtForm()
    case 'sitzungen':
      return sitzungForm(daten.sessions)
    case 'sturz':
    case 'finale':
      return kalenderForm(kal)
  }
}

function lichtFuer(art: SzenenArt): { st: number; pos: Vec[]; farbe: string } {
  const st = art === 'keim' ? 8 : art === 'nacht' ? 26 : art === 'serie' ? 34 : art === 'freunde' ? 120 : art === 'finale' ? 86 : art === 'sturz' ? 46 : 60
  const pos: Vec[] = [
    art === 'freunde' ? [-11, 5.5, 8] : [-5, 5.5, 4],
    art === 'freunde' ? [11, 5.5, 8] : [5, 5.5, 4],
    [0, 2, -3],
  ]
  return { st, pos, farbe: art === 'freunde' ? '#fff0dc' : '#ffa23e' }
}

export class YearFilm {
  private readonly R: any
  private readonly S: any
  private readonly K: any
  private readonly M: any
  private readonly FA: any
  private readonly mat: any
  private readonly geo: any
  private readonly comp: any
  private readonly bloom: any
  private readonly lampen: any[] = []
  private readonly rotL: any
  private readonly sonne: any
  private readonly sterne: any
  private readonly staub: any
  private readonly dom: any
  private readonly scheibe: any
  private readonly draht: any
  private readonly m4: any
  private readonly q4: any
  private readonly eu: any
  private readonly vp: any
  private readonly vs: any
  private readonly c3: any
  private readonly ziele: Lampe[][] = []
  private readonly serie = new Map<number, number>()
  private readonly serieListe: number[] = []
  private readonly fallen = new Map<number, number>()
  private readonly weit: number[] = []
  private readonly hub: number[] = []
  private readonly neben: number[] = []
  private readonly wortEls: { e: HTMLElement; w: TextEintrag; buchstaben: HTMLElement[]; gross?: HTMLElement; absatz?: HTMLElement; uhrEl?: HTMLElement; abEl?: HTMLElement }[] = []
  private readonly schildEls: { e: HTMLElement; s: SchildEintrag; breite?: number; hoehe?: number }[] = []
  private readonly rahmenEl: HTMLElement
  private readonly blitzEl: HTMLElement
  private readonly seiteEl: HTMLElement
  private readonly schleierEl: HTMLElement
  private readonly sturzZeiten: number[]
  private readonly sturzBis: number
  private readonly gezeichnet: { dispose(): void }[] = []
  private disposed = false
  private beendet = false
  private readonly ruhig: boolean
  private readonly T: Three

  private constructor(
    canvas: HTMLCanvasElement,
    private readonly feld: FilmDaten,
    private readonly host: HTMLElement,
    opt: FilmOptionen,
    T: Three,
    B: { EffectComposer: any; RenderPass: any; UnrealBloomPass: any; OutputPass: any },
  ) {
    this.ruhig = opt.ruhig
    this.T = T
    this.R = new T.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.R.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.R.toneMapping = T.ACESFilmicToneMapping
    this.R.toneMappingExposure = 1.05
    this.S = new T.Scene()
    this.K = new T.PerspectiveCamera(42, 1, 0.1, 220)
    this.S.background = new T.Color('#07060a')
    this.S.fog = new T.FogExp2('#07060a', 0.021)

    this.geo = new T.BoxGeometry(1, 1, 1)
    const aussehen = pixelTextur(T, 16, aussehenFarbe)
    const glut = pixelTextur(T, 16, glutFarbe)
    this.mat = new T.MeshStandardMaterial({ map: aussehen, emissiveMap: glut, emissive: '#ffffff', roughness: 0.62, metalness: 0.05 })
    this.mat.onBeforeCompile = (s: any) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 farbe;varying vec4 vF;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvF=farbe;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vF;')
        .replace('#include <color_fragment>', 'diffuseColor.rgb=mix(diffuseColor.rgb,vF.rgb,vF.a);')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance=mix(totalEmissiveRadiance*vColor*2.3,vF.rgb*.42,vF.a);')
    }
    this.M = new T.InstancedMesh(this.geo, this.mat, N)
    this.M.frustumCulled = false
    this.M.setColorAt(0, new T.Color(0, 0, 0))
    this.FA = new T.InstancedBufferAttribute(new Float32Array(N * 4), 4)
    this.FA.setUsage(T.DynamicDrawUsage)
    this.geo.setAttribute('farbe', this.FA)
    this.S.add(this.M)

    const stein = pixelTextur(T, 64, steinFarbe)
    stein.wrapS = stein.wrapT = T.RepeatWrapping
    stein.repeat.set(36, 36)
    const grund = new T.Mesh(new T.PlaneGeometry(160, 160), new T.MeshStandardMaterial({ map: stein, roughness: 0.5, metalness: 0.35 }))
    grund.rotation.x = -Math.PI / 2
    this.S.add(grund)

    for (let i = 0; i < 3; i++) {
      const l = new T.PointLight('#ffa23e', 0, 34, 1.7)
      this.S.add(l)
      this.lampen.push(l)
    }
    this.rotL = new T.PointLight('#ff2413', 0, 40, 1.6)
    this.S.add(this.rotL)
    this.S.add(new T.HemisphereLight('#5a5f86', '#120c0a', 0.5))
    this.sonne = new T.DirectionalLight('#ffb070', 0)
    this.sonne.position.set(-8, 5, -14)
    this.S.add(this.sonne)

    this.sterne = punktWolke(T, this.S, 900, () => {
      const a = zuf(Math.floor(Math.random() * 1e6), 0) * 6.283
      const h = Math.random() * 0.95 + 0.04
      const r = 95
      return [Math.cos(a) * r * Math.sqrt(1 - h * h), h * r, Math.sin(a) * r * Math.sqrt(1 - h * h)]
    }, 0.5, '#cfd8ff')
    this.staub = punktWolke(T, this.S, 420, () => [(Math.random() - 0.5) * 44, Math.random() * 15, (Math.random() - 0.5) * 34], 0.06, '#ffc98a')

    const serieLaenge = Math.max(1, feld.plan.kenn.serie?.laenge ?? 1)
    this.draht = new T.InstancedMesh(this.geo, new T.MeshBasicMaterial({ color: '#e01208' }), serieLaenge)
    this.draht.frustumCulled = false
    this.S.add(this.draht)

    this.dom = new T.Mesh(new T.SphereGeometry(110, 32, 48), new T.MeshBasicMaterial({ map: himmelsVerlauf(T), side: T.BackSide, transparent: true, opacity: 0, fog: false, depthWrite: false }))
    this.dom.renderOrder = -2
    this.S.add(this.dom)
    this.scheibe = new T.Mesh(new T.PlaneGeometry(11, 11), new T.MeshBasicMaterial({ map: pixelTextur(T, 8, sonnenFarbe), transparent: true, opacity: 0, fog: false, depthWrite: false }))
    this.scheibe.renderOrder = -1
    this.S.add(this.scheibe)

    this.m4 = new T.Matrix4()
    this.q4 = new T.Quaternion()
    this.eu = new T.Euler()
    this.vp = new T.Vector3()
    this.vs = new T.Vector3()
    this.c3 = new T.Color()

    const comp = new B.EffectComposer(this.R)
    comp.addPass(new B.RenderPass(this.S, this.K))
    this.bloom = new B.UnrealBloomPass(new T.Vector2(1, 1), 0.62, 0.55, 0.82)
    comp.addPass(this.bloom)
    comp.addPass(new B.OutputPass())
    this.comp = comp

    this.rahmenEl = host.querySelector<HTMLElement>('[data-film="worte"]')!
    this.blitzEl = host.querySelector<HTMLElement>('[data-film="blitz"]')!
    this.seiteEl = host.querySelector<HTMLElement>('[data-film="seite"]')!
    this.schleierEl = host.querySelector<HTMLElement>('[data-film="schleier"]')!
    this.sturzZeiten = feld.plan.sturzZeiten
    this.sturzBis = 0
    const sturz = feld.plan.szenen.find((s) => s.art === 'sturz')
    this.sturzBis = sturz ? sturz.ende - TAKT : 0

    this.ziele = feld.plan.szenen.map((s) => zielFuer(s.art, feld))
    this.serieAufbauen()
    this.sturzAufbauen()
    this.textAufbauen()
    this.schilderAufbauen()
    this.gezeichnet.push(this.geo, this.mat, this.M, this.draht, this.comp)
    this.groesse()
    this.R.compile(this.S, this.K)
  }

  static async oeffnen(canvas: HTMLCanvasElement, feld: FilmDaten, host: HTMLElement, opt: FilmOptionen): Promise<YearFilm> {
    const [T, EC, RP, UB, OP] = await Promise.all([
      import('three'),
      import('three/examples/jsm/postprocessing/EffectComposer.js'),
      import('three/examples/jsm/postprocessing/RenderPass.js'),
      import('three/examples/jsm/postprocessing/UnrealBloomPass.js'),
      import('three/examples/jsm/postprocessing/OutputPass.js'),
    ])
    if (!canvas.getContext('webgl2') && !canvas.getContext('webgl')) throw new Error('webgl')
    return new YearFilm(canvas, feld, host, opt, T, {
      EffectComposer: EC.EffectComposer,
      RenderPass: RP.RenderPass,
      UnrealBloomPass: UB.UnrealBloomPass,
      OutputPass: OP.OutputPass,
    })
  }

  private serieAufbauen() {
    const zellen = this.feld.kal.zellen
    zellen.forEach((z, i) => {
      if (z.seconds > 0) this.serieListe.push(i)
    })
    const streak = this.feld.plan.kenn.serie
    if (!streak) return
    const liste = this.serieListe.filter((i) => zellen[i]!.iso >= streak.start && zellen[i]!.iso <= streak.ende)
    liste.forEach((i, q) => this.serie.set(i, q))
    this.serieListe.length = 0
    this.serieListe.push(...liste)
  }

  private sturzAufbauen() {
    this.sturzZeiten.forEach((q, j) => this.fallen.set((11 + j * 37) % N, q))
  }

  private textAufbauen() {
    for (const w of this.feld.texte) {
      const e = document.createElement('div')
      e.className = 'wort' + (w.mitte ? ' mitte' : '') + (w.links ? ' links' : '')
      e.hidden = true
      let gross: HTMLElement | undefined
      if (w.gross !== undefined) {
        gross = document.createElement('div')
        gross.className = 'gross'
        gross.textContent = w.gross
        if (w.einheit) {
          const s = document.createElement('small')
          s.textContent = w.einheit
          gross.append(s)
        }
        e.append(gross)
      }
      const h = document.createElement('h2')
      h.setAttribute('aria-label', w.titel)
      const buchstaben: HTMLElement[] = []
      w.titel.split(' ').forEach((wort, n, liste) => {
        const teil = document.createElement('span')
        teil.className = 'wortteil'
        for (const c of [...wort]) {
          const b = document.createElement('span')
          b.setAttribute('aria-hidden', 'true')
          b.textContent = c
          teil.append(b)
          buchstaben.push(b)
        }
        h.append(teil)
        if (n < liste.length - 1) h.append(' ')
      })
      e.append(h)
      let absatz: HTMLElement | undefined
      if (w.zeile) {
        absatz = document.createElement('p')
        absatz.textContent = w.zeile
        e.append(absatz)
      }
      let uhrEl: HTMLElement | undefined
      if (w.uhr) {
        uhrEl = document.createElement('div')
        uhrEl.className = 'uhrwert'
        h.before(uhrEl)
      }
      let abEl: HTMLElement | undefined
      if (w.abstuerze !== undefined) {
        abEl = document.createElement('div')
        abEl.className = 'gross'
        const zahl = document.createElement('span')
        zahl.textContent = '0'
        abEl.append(zahl)
        if (w.einheit) {
          const einheit = document.createElement('small')
          einheit.textContent = w.einheit
          abEl.append(einheit)
        }
        h.before(abEl)
      }
      this.rahmenEl.append(e)
      this.wortEls.push({ e, w, buchstaben, gross, absatz, uhrEl, abEl })
    }
  }

  private schilderAufbauen() {
    const wrap = this.host.querySelector<HTMLElement>('[data-film="schilder"]')!
    for (const s of this.feld.schilder) {
      const e = document.createElement('div')
      e.className = 'schild'
      e.style.display = 'none'
      if (s.fett) {
        const b = document.createElement('b')
        b.textContent = s.fett
        e.append(b)
      }
      e.append(document.createTextNode(s.text))
      wrap.append(e)
      this.schildEls.push({ e, s })
    }
  }

  private ankerFuer(art: SzenenArt, gruppe: number, ziel: Lampe[]): Vec | null {
    if (art === 'uhr') {
      const w = -Math.PI / 2 + (gruppe / 24) * Math.PI * 2
      return [Math.cos(w) * 9.9, 0, Math.sin(w) * 9.9]
    }
    const treffer = ziel.filter((f) => {
      if (f.s < 0.9 || (f.l <= 0 && f.c === undefined)) return false
      switch (art) {
        case 'monate':
        case 'turm':
        case 'woche':
        case 'server':
          return f.k === gruppe
        case 'freunde':
          return f.kopf === gruppe
        default:
          return false
      }
    })
    if (!treffer.length) return null
    if (art === 'server') {
      if (gruppe === 0) return [0, 8.6, 0]
      const mitten = new Map<number, number[]>()
      for (const f of ziel) if (f.s >= 0.9 && f.k !== undefined && f.q !== undefined) mitten.set(f.k, [...(mitten.get(f.k) ?? []), f.q])
      let w = -Infinity
      for (const k of [...mitten.keys()].sort((a, b) => b - a)) {
        const q = mitten.get(k)!
        w = Math.max(Math.PI / 2 - (q.reduce((a, b) => a + b, 0) / q.length) * Math.PI * 2, w + 0.32)
        if (k === gruppe) break
      }
      return [Math.cos(w) * 11.4, 9.2 + Math.sin(w) * 10.2, 0]
    }
    const x = treffer.reduce((a, f) => a + f.x, 0) / treffer.length
    const z = treffer.reduce((a, f) => a + f.z, 0) / treffer.length
    const y = Math.max(...treffer.map((f) => f.y))
    return [x, y + (art === 'freunde' ? 1 : 0.85), z]
  }

  private fahrt(k: number, zt: number): { pos: Vec; blick: Vec } {
    const plan = this.feld.plan
    const szene = plan.szenen[k]!
    const c = KAMERA_BILDER[KAM_INDEX[szene.art]]!
    const wt = this.weit[k] || 1
    const u = (zt - szene.start) / (szene.ende - szene.start)
    const p = this.ruhig ? 0 : szene.art === 'stunden' || szene.art === 'finale' ? aus(u) : 1 - Math.pow(1 - klemm(u), 2.1) + Math.max(0, u - 1) * 0.1
    const blick: Vec = [0, 1, 2].map((x) => mix(c[1]![x]!, c[3]![x]!, p)) as Vec
    const pos0: Vec = [0, 1, 2].map((x) => mix(c[0]![x]!, c[2]![x]!, p)) as Vec
    const pos: Vec = [0, 1, 2].map((x) => blick[x]! + (pos0[x]! - blick[x]!) * wt) as Vec
    return { pos, blick }
  }

  einpassen(): void {
    const plan = this.feld.plan
    const B = innerWidth
    const H = innerHeight
    this.schildEls.forEach((x) => {
      x.e.style.display = ''
      x.breite = x.e.offsetWidth || 90
      x.hoehe = x.e.offsetHeight || 48
    })
    plan.szenen.forEach((szene, k) => {
      if (FREI.has(szene.art)) {
        this.hub[k] = k ? 0.13 : 0.1
        this.weit[k] = 1
        this.neben[k] = 0
        return
      }
      const punkte = this.punkteVon(k)
      const us = stichproben(szene.art)
      const moeglich = B / H > 1.25 && this.textVon(k).every((w) => !w.mitte)
      const erg: [number, number, number, boolean][] = []
      for (const neben of moeglich ? [false, true] : [false]) {
        const r = this.rahmen(k, neben)
        const hub = 0.5 - (r.oben + r.unten) / 2 / H
        const nb = neben ? 0.5 - (r.links + r.rechts) / 2 / B : 0
        this.hub[k] = hub
        this.neben[k] = nb
        const w = kleinsterAbstand((wert) => {
          this.weit[k] = wert
          let m = -1e6
          for (const u of us) m = Math.max(m, this.ueberstandBei(k, u, r, punkte))
          return m + 4
        }, 0.72, 6)
        erg.push([w, hub, nb, neben])
      }
      const best = erg.sort((a, b) => a[0] - b[0])[0]!
      this.weit[k] = best[0]
      this.hub[k] = best[1]
      this.neben[k] = best[2]
      for (const x of this.textVon(k)) {
        const el = this.wortEls.find((y) => y.w === x)
        el?.e.classList.toggle('links', best[3])
      }
    })
    this.schildEls.forEach((x) => (x.e.style.display = 'none'))
  }

  private textVon(k: number): TextEintrag[] {
    const s = this.feld.plan.szenen[k]!
    const ende = this.feld.plan.szenen[k + 1]?.start ?? this.feld.plan.ende
    return this.feld.texte.filter((w) => w.von >= s.start - 0.01 && w.von < ende)
  }

  private rahmen(k: number, neben: boolean): Rahmen {
    let h = 0
    const els = this.wortEls.filter((x) => this.textVon(k).includes(x.w))
    for (const x of els) {
      const v = x.e.hidden
      const links = x.e.classList.contains('links')
      x.e.classList.toggle('links', neben)
      x.e.hidden = false
      h = Math.max(h, x.e.offsetHeight)
      x.e.hidden = v
      x.e.classList.toggle('links', links)
    }
    return rahmenFuer(innerWidth, innerHeight, h, neben)
  }

  private punkteVon(k: number): { anker: Vec; halbB: number; hoehe: number }[] {
    const szene = this.feld.plan.szenen[k]!
    const out: { anker: Vec; halbB: number; hoehe: number }[] = []
    const kalender = this.feld.plan.szenen[k]!.art === 'serie' || this.feld.plan.szenen[k]!.art === 'wand' || this.feld.plan.szenen[k]!.art === 'finale' || this.feld.plan.szenen[k]!.art === 'sturz'
    for (const f of this.ziele[k]!) {
      if (f.s < 0.9 || (!kalender && f.l <= 0 && !f.c)) continue
      for (const dx of [-0.55, 0.55]) for (const dy of [-0.55, 0.55]) for (const dz of [-0.55, 0.55]) out.push({ anker: [f.x + dx, f.y + dy, f.z + dz], halbB: 0, hoehe: 0 })
    }
    for (const x of this.schildEls) {
      if (x.s.von < szene.start || x.s.von >= szene.ende) continue
      const anker = this.ankerFuer(szene.art, x.s.gruppe, this.ziele[k]!)
      if (anker) out.push({ anker, halbB: (x.breite ?? 90) / 2, hoehe: x.hoehe ?? 48 })
    }
    return out
  }

  private projiziere(a: Vec): { sx: number; sy: number } {
    const P = new this.T.Vector3(a[0], a[1], a[2])
    P.project(this.K)
    return { sx: (P.x * 0.5 + 0.5) * innerWidth, sy: (-P.y * 0.5 + 0.5) * innerHeight }
  }

  private ueberstandBei(k: number, u: number, r: Rahmen, punkte: { anker: Vec; halbB: number; hoehe: number }[]): number {
    const szene = this.feld.plan.szenen[k]!
    const zt = szene.start + (szene.ende - szene.start) * u
    const { pos, blick } = this.fahrt(k, zt)
    const K = this.K
    K.fov = 45
    K.aspect = innerWidth / innerHeight
    K.near = 0.1
    K.far = 220
    K.position.set(pos[0], pos[1], pos[2])
    K.up.set(0, 1, 0)
    K.lookAt(blick[0], blick[1], blick[2])
    K.setViewOffset(innerWidth, innerHeight, innerWidth * (this.neben[k] || 0), innerHeight * (this.hub[k] ?? 0.1), innerWidth, innerHeight)
    K.updateMatrixWorld()
    const mit: Punkt[] = punkte.map((x) => ({ ...this.projiziere(x.anker), halbB: x.halbB, hoehe: x.hoehe }))
    return ueberstand(r, mit)
  }

  pruefe(): [string, number, number][] {
    const out: [string, number, number][] = []
    this.feld.plan.szenen.forEach((s, k) => {
      if (FREI.has(s.art)) return
      const r = this.rahmen(k, !!this.neben[k])
      const punkte = this.punkteVon(k)
      const us = stichproben(s.art)
      out.push([s.art + (this.neben[k] ? '>' : ''), +(this.weit[k] || 0).toFixed(2), Math.round(Math.max(...us.map((u) => this.ueberstandBei(k, u, r, punkte))))])
    })
    return out
  }

  private szeneZu(t: number): number {
    let k = 0
    this.feld.plan.szenen.forEach((s, i) => {
      if (t >= s.start) k = i
    })
    return k
  }

  zeige(t: number): void {
    if (this.disposed) return
    const plan = this.feld.plan
    let k = 0
    plan.szenen.forEach((s, i) => {
      if (t >= s.start) k = i
    })
    this.welt(k, t, liedZeit(plan, t))
    this.texte(t)
    this.comp.render()
  }

  private welt(k: number, t: number, lied: number) {
    const plan = this.feld.plan
    const szene = plan.szenen[k]!
    const art = szene.art
    const d = t - szene.start
    const schnell = k > 1 && (art === 'nachrichten' || art === 'mods' || art === 'clips' || art === 'screenshots')
    const nach = this.ziele[k]!
    const von = this.ziele[Math.max(0, k - 1)]!
    const ruhig = this.ruhig
    const spanne = { lied, schritt: plan.serieSchritt, serie: this.serie, sturzAbBis: this.sturzBis, fallen: this.fallen }
    for (let i = 0; i < N; i++) {
      const a = von[i]!
      const n = nach[i]!
      const vz = n.v !== undefined ? n.v : schnell ? klemm(n.x / 26 + 0.5) * 0.16 : klemm(n.x / 30 + 0.5) * 0.42 + zuf(i, 4) * 0.1
      const dau = schnell ? 0.5 : 1.05
      const q = klemm((d - vz) / dau)
      const e = k === 0 ? 1 : ruhig ? q : q < 1 ? 1 - Math.pow(1 - q, 3.2) * Math.cos(q * 3.9) : 1
      const bo = ruhig ? 0 : Math.sin(Math.min(1, q) * Math.PI) * (schnell ? 1 : 2.2)
      const win = (1 - aus(q)) * (zuf(i, 3) > 0.5 ? 1 : -1)
      let x = mix(a.x, n.x, e) + Math.sin(i * 0.7) * bo * 0.35
      let y = mix(a.y, n.y, e) + bo * 0.75
      let w = mix(a.z, n.z, e) + bo * (0.5 + zuf(i, 1) * 0.9)
      const s = mix(a.s, n.s, klemm(e))
      const dr = ruhig ? 0 : win * Math.PI
      let rx = dr
      let ry = dr * 0.5 + mix(a.w ?? 0, n.w ?? 0, klemm(e))
      const rz = mix(a.rz ?? 0, n.rz ?? 0, klemm(e))
      const hell = lichtStaerke(art, i, n, t, d, spanne)
      if (n.c) this.FA.setXYZW(i, n.c[0], n.c[1], n.c[2], klemm(e))
      else this.FA.setW(i, 0)
      if (n.s < 0.9 && n.s > 0) {
        y += Math.sin(t * 0.5 + i) * 0.25
        rx += t * 0.12 + i
        ry += t * 0.09
      }
      if (art === 'sturz') {
        const f0 = this.fallen.get(i)
        if (f0 !== undefined && t > f0) {
          const f = t - f0
          const zur = feder((t - this.sturzBis - zuf(i, 2) * 0.25) / 0.9)
          const yf = Math.max(0.5 - n.y, 1.6 * f - 7 * f * f)
          y += yf * (1 - zur)
          w += Math.min(f * 3.2, 3.4) * (0.6 + zuf(i, 2)) * (1 - zur)
          rx += Math.min(f, 1.1) * (zuf(i, 0) * 6 - 3) * (1 - zur)
        }
      }
      if (art === 'freunde' && n.kopf !== undefined && q >= 1) {
        const g = Math.sin(t * 1.05 + n.kopf * 1.9) * 0.3
        const o = n.x - ((n.kopf % 3) * 11.5 - 11.5)
        x = (n.kopf % 3) * 11.5 - 11.5 + Math.cos(g) * o
        w = -Math.sin(g) * o
        ry = g
        y += ((((t - T0) / SCHLAG) | 0) % 3 === n.kopf % 3 ? 0.34 : 0) * Math.exp(-((((t - T0) / SCHLAG) % 1 + 1) % 1) * 4)
      }
      this.vp.set(x, y, w)
      this.eu.set(rx, ry, rz)
      this.q4.setFromEuler(this.eu)
      this.vs.setScalar(Math.max(0.0001, s))
      this.M.setMatrixAt(i, this.m4.compose(this.vp, this.q4, this.vs))
      this.c3.setScalar(hell)
      this.M.setColorAt(i, this.c3)
    }
    this.M.instanceMatrix.needsUpdate = true
    this.M.instanceColor.needsUpdate = true
    this.FA.needsUpdate = true

    this.leitungen(art, d, spanne)
    this.kamera(k, t, d)
    this.stimmung(k, t, art, d)
  }

  private leitungen(art: SzenenArt, d: number, spanne: { schritt: number }) {
    const boden = this.ziele[this.feld.plan.szenen.findIndex((s) => s.art === 'serie')]! ?? []
    const liste = this.serieListe
    for (let i = 0; i < this.draht.count; i++) {
      let da = 0
      if (art === 'serie' && i < liste.length - 1) {
        const u = boden[liste[i]!]!
        const v = boden[liste[i + 1]!]!
        const g = klemm((d - 0.5) / spanne.schritt - i)
        const l = Math.hypot(v.x - u.x, v.z - u.z)
        if (g > 0 && u && v) {
          da = 1
          this.eu.set(0, -Math.atan2(v.z - u.z, v.x - u.x), 0)
          this.q4.setFromEuler(this.eu)
          this.vp.set(mix(u.x, v.x, g / 2), 0.05, mix(u.z, v.z, g / 2))
          this.vs.set(l * g, 0.06, 0.16)
          this.m4.compose(this.vp, this.q4, this.vs)
        }
      }
      if (!da) this.m4.makeScale(0, 0, 0)
      this.draht.setMatrixAt(i, this.m4)
    }
    this.draht.instanceMatrix.needsUpdate = true
  }

  private kamera(k: number, t: number, d: number) {
    const plan = this.feld.plan
    const szene = plan.szenen[k]!
    const jz = this.fahrt(k, t)
    const vor = k ? this.fahrt(k - 1, Math.min(t, szene.start + 0.25)) : jz
    const schnell = k > 1 && ['nachrichten', 'mods', 'clips', 'screenshots'].includes(szene.art)
    const bl = this.ruhig || !k ? 1 : smooth5(klemm((d + 0.02) / (schnell ? 0.55 : 1.15)))
    const blick = jz.blick.map((v, j) => mix(vor.blick[j]!, v, bl))
    const pos = jz.pos.map((v, j) => mix(vor.pos[j]!, v, bl))
    const stoss = this.ruhig ? 0 : plan.szenen.reduce((s, q, i) => {
      const e = t - q.start
      return i && e > 0 && e < 1.2 ? Math.exp(-e * 6) : s
    }, 0)
    this.K.position.set(pos[0]! + Math.sin(t * 31) * stoss * 0.05, Math.max(0.5, pos[1]! + Math.sin(t * 37) * stoss * 0.04), pos[2]!)
    this.K.fov = 42 + stoss * 3 + Math.sin(bl * Math.PI) * (this.ruhig ? 0 : 5)
    this.K.updateProjectionMatrix()
    this.K.lookAt(blick[0], blick[1], blick[2])
    const nebenAlt = k ? this.neben[k - 1] || 0 : this.neben[k] || 0
    const nebenNeu = this.neben[k] || 0
    const hubAlt = k ? this.hub[k - 1] ?? 0.1 : this.hub[k] ?? 0.1
    const hubNeu = this.hub[k] ?? 0.1
    this.K.setViewOffset(innerWidth, innerHeight, innerWidth * mix(nebenAlt, nebenNeu, bl), innerHeight * mix(hubAlt, hubNeu, bl), innerWidth, innerHeight)
    const seitig = mix(k && this.neben[k - 1] ? 1 : 0, this.neben[k] ? 1 : 0, bl)
    this.seiteEl.style.opacity = String(seitig)
    this.schleierEl.style.opacity = String(1 - seitig)
  }

  private stimmung(k: number, t: number, art: SzenenArt, d: number) {
    const szene = this.feld.plan.szenen[k]!
    const nacht = art === 'nacht' ? 1 : 0
    const aufStart = szene.start + (szene.ende - szene.start) / 2
    const auf = io((t - aufStart + 0.05) / 2.4) * nacht
    const T = this.T
    const himmel = new T.Color('#07060a').lerp(new T.Color('#050816'), nacht * aus(d / 0.8)).lerp(new T.Color('#6b3420'), auf * 0.8)
    this.S.background.copy(himmel)
    this.S.fog.color.copy(himmel)
    this.S.fog.density = (art === 'finale' || art === 'freunde' || art === 'server' ? 0.011 : 0.019) / Math.max(1, this.weit[k] || 1)
    const ab = (this.feld.plan.szenen[k]!.art === 'finale' ? 0.5 * io(d / 5) : 0) + (k === 0 ? 0.35 : 0)
    this.sterne.material.opacity = nacht * aus(d) * (1 - auf) + ab
    this.sterne.rotation.y = t * 0.012
    this.staub.material.opacity = 0.55
    this.staub.rotation.y = t * 0.018
    this.staub.position.y = Math.sin(t * 0.2) * 0.6
    const puls = Math.exp(-(((((t - T0) / SCHLAG) % 1) + 1) % 1) * 3)
    const L = lichtFuer(art)
    const st = k === 0 ? 4 + 10 * Math.exp(-((t / 0.5) % 1) * 3) * klemm(t / 3.6) : nacht ? 26 : L.st
    this.lampen[0].position.set(k === 0 || nacht ? 0 : L.pos[0]![0]!, k === 0 ? 2.6 : nacht ? 1.4 : L.pos[0]![1]!, k === 0 ? 1.4 : nacht ? 1 : L.pos[0]![2]!)
    this.lampen[1]!.position.set(L.pos[1]![0]!, L.pos[1]![1]!, L.pos[1]![2]!)
    this.lampen[2].position.set(0, 2, -3)
    this.lampen[0].intensity = st * (0.75 + 0.35 * puls)
    this.lampen[1].intensity = k === 0 || nacht ? 0 : st * (0.75 + 0.35 * puls)
    this.lampen[2].intensity = k === 0 || nacht ? 0 : st * 0.4
    this.lampen.forEach((l) => l.color.set(L.farbe))
    const fallen = this.sturzZeiten.filter((q) => t > q)
    const letzter = fallen.length ? fallen[fallen.length - 1] : null
    this.rotL.position.set(0, 4, 6)
    this.rotL.intensity = art === 'sturz' && letzter !== null && t < this.sturzBis ? 70 * Math.exp(-(t - letzter!) * 5) : 0
    this.sonne.intensity = auf * 3.4
    this.dom.material.opacity = auf
    this.dom.visible = this.scheibe.visible = auf > 0.001
    this.scheibe.material.opacity = klemm(auf * 1.6)
    const ri = this.K.getWorldDirection(new T.Vector3()).setY(0).normalize()
    this.scheibe.position.copy(this.K.position).addScaledVector(ri, 88).add(new T.Vector3(ri.z, 0, -ri.x).multiplyScalar(20))
    this.scheibe.position.y = -7 + auf * 17
    this.scheibe.lookAt(this.K.position)
    this.bloom.strength = art === 'stunden' ? 0.62 + 0.9 * Math.exp(-d * 3.2) : art === 'finale' ? 0.6 + 0.5 * klemm((t - this.feld.plan.ende + 5) / 4) : art === 'freunde' ? 0.28 : 0.55
  }

  private texte(t: number) {
    const ruhig = this.ruhig
    for (const { e, w, buchstaben, gross, absatz, uhrEl, abEl } of this.wortEls) {
      const da = t >= w.von && t < w.bis
      if (e.hidden === da) e.hidden = !da
      if (!da) continue
      e.style.opacity = String(aus((w.bis - t) / 0.22))
      buchstaben.forEach((b, i) => {
        const v = ruhig ? 1 : aus((t - w.von - (gross ? 0.16 : 0) - i * 0.016) / 0.55)
        b.style.transform = `translateY(${(1 - v) * 115}%) rotate(${(1 - v) * 9}deg)`
        b.style.display = 'inline-block'
      })
      if (gross) {
        const v = ruhig ? 1 : aus((t - w.von) / 0.6)
        gross.style.transform = `translateX(${(1 - v) * -46}px)`
        gross.style.opacity = String(v)
      }
      if (absatz) {
        const v = aus((t - w.von - 0.55) / 0.5)
        absatz.style.opacity = String(v)
        absatz.style.transform = `translateY(${(1 - v) * 14}px)`
      }
      if (uhrEl && w.uhr) {
        const [h0, m0] = w.uhr.split(':').map(Number)
        const dauer = Math.max(1, (w.bis - w.von) * 0.7)
        const f = klemm((t - w.von) / dauer)
        const min = (Number(h0) * 60 + Number(m0) + Math.floor(f * (w.uhrMinuten ?? 600))) % 1440
        uhrEl.textContent = `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`
      }
      if (abEl && w.abstuerze !== undefined) {
        abEl.firstElementChild!.textContent = String(this.sturzZeiten.filter((q) => t > q).length)
      }
    }
    for (const x of this.schildEls) {
      const da = t > x.s.von && t < x.s.bis
      x.e.style.display = da ? "" : "none"
      if (!da) continue
      const k = this.szeneZu(t)
      const anker = this.ankerFuer(x.s.art, x.s.gruppe, this.ziele[k]!)
      if (!anker) {
        x.e.style.display = "none"
        continue
      }
      const p = this.projiziere(anker)
      x.e.style.opacity = String(aus((t - x.s.von) / 0.4) * aus((x.s.bis - t) / 0.2))
      x.e.style.transform = `translate(${p.sx}px, ${p.sy}px) translate(-50%, -100%)`
    }
    this.blitzEl.style.opacity = String(
      ruhig || this.beendet ? 0 : t >= T0 && t < T0 + 0.5 ? 0.5 * Math.exp(-(t - T0) * 9) : t >= this.feld.plan.ende ? 0.85 * Math.exp(-(t - this.feld.plan.ende) * 3.2) : 0,
    )
  }

  bildFuerKarte(): HTMLCanvasElement {
    const B = 1600
    const H = 900
    const mitte = this.feld.plan.szenen.find((s) => s.art === 'finale')
    this.zeige(mitte ? mitte.start + (mitte.ende - mitte.start) * 0.8 : this.feld.plan.ende - 0.2)
    this.K.clearViewOffset()
    this.K.aspect = B / H
    this.K.position.set(1.5, 5.6, 19.5)
    this.K.lookAt(0, 3.1, 0)
    this.K.fov = 42
    this.K.updateProjectionMatrix()
    this.R.setPixelRatio(1)
    this.R.setSize(B, H, false)
    this.comp.setPixelRatio(1)
    this.comp.setSize(B, H)
    this.comp.render()
    const kopie = document.createElement("canvas")
    kopie.width = B
    kopie.height = H
    kopie.getContext("2d")!.drawImage(this.R.domElement as HTMLCanvasElement, 0, 0, B, H)
    this.groesse()
    return kopie
  }

  speicher(): unknown {
    return this.R.info.memory
  }

  blitzAus(): void {
    this.beendet = true
    this.blitzEl.style.opacity = '0'
  }

  groesse(): void {
    const w = innerWidth
    const h = innerHeight
    this.R.setPixelRatio(Math.min(devicePixelRatio, 2))
    this.R.setSize(w, h, false)
    this.comp.setPixelRatio(this.R.getPixelRatio())
    this.comp.setSize(w, h)
    this.K.aspect = w / h
    this.K.updateProjectionMatrix()
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.scheibe.geometry?.dispose()
    this.dom.geometry?.dispose()
    this.sterne.geometry?.dispose()
    this.staub.geometry?.dispose()
    this.sterne.material?.dispose()
    this.staub.material?.dispose()
    this.scheibe.material?.dispose()
    this.dom.material?.dispose()
    this.draht.material?.dispose()
    this.draht.dispose()
    this.M.dispose()
    this.geo.dispose()
    this.mat.dispose()
    this.comp.dispose()
    for (const d of this.gezeichnet) d.dispose?.()
    this.R.renderLists?.dispose()
    this.R.dispose()
    this.R.forceContextLoss?.()
    this.wortEls.length = 0
    this.schildEls.length = 0
  }

}

function pixelTextur(T: Three, px: number, f: (x: number, y: number) => string) {
  const c = document.createElement('canvas')
  c.width = c.height = px
  const g = c.getContext('2d')!
  for (let y = 0; y < px; y++) {
    for (let x = 0; x < px; x++) {
      g.fillStyle = f(x, y)
      g.fillRect(x, y, 1, 1)
    }
  }
  const t = new T.CanvasTexture(c)
  t.magFilter = T.NearestFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.colorSpace = T.SRGBColorSpace
  return t
}

function punktWolke(T: Three, S: any, n: number, f: () => number[], gr: number, fa: string) {
  const p = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) p.set(f(), i * 3)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(p, 3))
  const o = new T.Points(g, new T.PointsMaterial({ size: gr, color: fa, transparent: true, opacity: 0, depthWrite: false, blending: T.AdditiveBlending, fog: false }))
  S.add(o)
  return o
}

function himmelsVerlauf(T: Three) {
  const hc = document.createElement('canvas')
  hc.width = 4
  hc.height = 256
  const g = hc.getContext('2d')!
  const v = g.createLinearGradient(0, 0, 0, 256)
  const stopps: [number, string][] = [[0, '#16203f'], [0.3, '#3c3458'], [0.42, '#a04f45'], [0.487, '#f09a4e'], [0.5, '#ffcf87'], [0.52, '#5a2c1c'], [1, '#120a08']]
  for (const [o, f] of stopps) v.addColorStop(o, f)
  g.fillStyle = v
  g.fillRect(0, 0, 4, 256)
  const t = new T.CanvasTexture(hc)
  t.colorSpace = T.SRGBColorSpace
  return t
}

function steinFarbe(x: number, y: number): string {
  const g = x % 16 === 0 || y % 16 === 0 ? 14 : 22 + ((Math.random() * 9) | 0)
  return `rgb(${g},${g},${g + 5})`
}

function kern(x: number, y: number): string {
  const r = Math.min(x, y, 15 - x, 15 - y)
  const d = Math.hypot(x - 7.5, y - 7.5)
  return r === 0 ? 'rand' : (x === 7 || x === 8 || y === 7 || y === 8) && r < 4 ? 'steg' : d < 3.4 ? 'kern' : d < 6 ? 'glas' : 'aussen'
}

function aussehenFarbe(x: number, y: number): string {
  return ({ rand: '#2a1a10', steg: '#3a2416', kern: '#7a4a22', glas: '#5b3519', aussen: '#462a15' } as Record<string, string>)[kern(x, y)] ?? '#462a15'
}

function glutFarbe(x: number, y: number): string {
  const z = Math.random()
  return ({ rand: '#1c0c02', steg: '#8a3d08', kern: z < 0.3 ? '#fff3cf' : '#ffd98a', glas: z < 0.25 ? '#ffc45c' : '#ff9f2e', aussen: z < 0.3 ? '#e07a16' : '#c9640c' } as Record<string, string>)[kern(x, y)] ?? '#c9640c'
}

function sonnenFarbe(x: number, y: number): string {
  const e = Math.min(x, y, 7 - x, 7 - y)
  return e === 0 ? '#ffb347' : e === 1 ? '#ffd980' : '#fff4cf'
}

