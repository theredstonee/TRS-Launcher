<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import { t, tKey, currentLocale } from '~/utils/i18n'
import { BackendError } from '~/utils/backend'
import { playerSkinUrl } from '~/utils/playerSkins'
import { kalender } from '~/utils/yearReview/daten'
import { planen, ENDE, type Plan } from '~/utils/yearReview/plan'
import { serverName, sprache, textePlan } from '~/utils/yearReview/texte'
import { kopfFarben, ersatzKopf, type Farbe } from '~/utils/yearReview/kopf'
import { teilenBild, TEILEN_B, TEILEN_H, type TeilenWerte } from '~/utils/yearReview/karte'
import { YearMusik } from '~/utils/yearReview/musik'
import { YearFilm, type FilmDaten } from '~/utils/yearReview/film'
import {
  yrDaten,
  yrFehler,
  yrFortschritt,
  yrLaedt,
  yrSchliessen, yrSofort,
  yrSpeichern, yrTeilen,
  yrTonAus,
  yrTonSpeichern,
} from '~/composables/useYearReview'

const musikDateien = import.meta.glob<string>('../../assets/year-review/*.{ogg,mp3}', { eager: true, query: '?url', import: 'default' })
const musikQuelle = {
  ogg: Object.entries(musikDateien).find(([p]) => p.endsWith('.ogg'))?.[1],
  mp3: Object.entries(musikDateien).find(([p]) => p.endsWith('.mp3'))?.[1],
}

const { reduced } = useMotion()
const root = ref<HTMLElement | null>(null)
const bild = ref<HTMLCanvasElement | null>(null)
const host = ref<HTMLElement | null>(null)

type Phase = 'start' | 'laeuft' | 'pause' | 'ende'
const phase = ref<Phase>('start')
const zeit = ref(0)
const bereit = ref(false)
const fehlerText = ref<string | null>(null)
const plan = ref<Plan | null>(null)
const film = shallowRef<YearFilm | null>(null)
const musik = shallowRef<YearMusik | null>(null)

const optInstanz = ref(true)
const optServer = ref(true)
const optUhr = ref(true)
const linkUrl = ref<string | null>(null)
const linkFrist = ref('')
const teilBusy = ref(false)
const teilFehler = ref<string | null>(null)
const kopiert = ref(false)
const gespeichert = ref(false)
const vorschau = ref<HTMLCanvasElement | null>(null)
const vorschauQuelle = ref<HTMLCanvasElement | null>(null)
const vorschauUrl = ref<string | null>(null)
const speicherBusy = ref(false)

const sp = computed(() => sprache(currentLocale.value))
const tr = (key: string, params?: Record<string, string | number>, anzahl?: number) =>
  anzahl !== undefined ? tKey(key, params ?? {}, anzahl) : tKey(key, params)
const fortschrittText = computed(() =>
  yrFortschritt.value.total > 0 ? tr('yearReview.loadingProgress', { done: yrFortschritt.value.done, total: yrFortschritt.value.total }) : '',
)
const ende = computed(() => plan.value?.ende ?? ENDE)
const fortschritt = computed(() => Math.min(1, zeit.value / ende.value))

const werte = computed<TeilenWerte | null>(() => {
  const d = yrDaten.value
  const p = plan.value
  if (!d || !p) return null
  const k = p.kenn
  const top = [...d.instances].sort((a, b) => b.seconds - a.seconds)[0]
  const spitze = d.hours.indexOf(Math.max(...d.hours))
  return {
    year: d.year,
    stunden: Math.round(d.totalSeconds / 3600),
    tage: k.tage,
    serie: k.serie?.laenge ?? 0,
    instanz: top?.name ?? null,
    server: d.servers[0] ? serverName(d.servers[0].host) : null,
    uhrzeit: d.hours.some((h) => h > 0) ? sp.value.uhr(spitze) : null,
  }
})

watch([optInstanz, optServer, optUhr, werte], () => void aktualisiereVorschau())

async function aktualisiereVorschau() {
  if (!werte.value) return
  const c = teilenBild(vorschauQuelle.value, werte.value, { instanz: optInstanz.value, server: optServer.value, uhr: optUhr.value }, tr, sp.value)
  vorschau.value = c
  vorschauUrl.value = c.toDataURL('image/png')
}

const markierungen = computed(() => (plan.value ? plan.value.szenen.map((s) => s.start / ende.value) : []))

function fokusRoot() {
  root.value?.focus({ preventScroll: true })
}

function inertSetzen(an: boolean) {
  const app = document.querySelector('#__nuxt') as HTMLElement | null
  if (!app) return
  if (an) app.setAttribute('inert', '')
  else app.removeAttribute('inert')
}

async function kopfBilder(daten: NonNullable<typeof yrDaten.value>): Promise<Farbe[][]> {
  const liste = await Promise.all(
    daten.friends.map(async (f) => {
      try {
        const url = await playerSkinUrl(f.uuid)
        if (!url) return ersatzKopf()
        return await skinKopf(url)
      } catch {
        return ersatzKopf()
      }
    }),
  )
  return liste
}

function skinKopf(url: string): Promise<Farbe[]> {
  return new Promise((res) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = img.naturalWidth
        c.height = img.naturalHeight
        const g = c.getContext('2d', { willReadFrequently: true })!
        g.drawImage(img, 0, 0)
        const px = g.getImageData(0, 0, c.width, c.height).data
        res(kopfFarben(px, c.width))
      } catch {
        res(ersatzKopf())
      }
    }
    img.onerror = () => res(ersatzKopf())
    img.src = url
  })
}

async function vorbereiten() {
  const d = yrDaten.value
  if (!d) return
  try {
    const p = planen(d)
    plan.value = p
    const kal = kalender(d)
    const farben = await kopfBilder(d)
    const texte = textePlan(p, d, tr, sp.value)
    const feld: FilmDaten = { plan: p, daten: d, kal, kopfFarben: farben, texte: texte.texte, schilder: texte.schilder }
    await document.fonts.load('800 40px "Bricolage Grotesque"', tKey('yearReview.title')).catch(() => {})
    await nextTick()
    if (bild.value && host.value) {
      try {
        film.value = await YearFilm.oeffnen(bild.value, feld, host.value, { ruhig: reduced.value })
        film.value.einpassen()
        film.value.zeige(0)
      } catch {
        film.value = null
      }
    }
    musik.value = await YearMusik.laden(p, musikQuelle)
    bereit.value = true
    await aktualisiereVorschau()
  } catch (e) {
    fehlerText.value = e instanceof BackendError ? e.message : tKey('yearReview.error')
  }
}

let frame = 0
function schleife() {
  cancelAnimationFrame(frame)
  const tick = () => {
    const p = plan.value
    if (!p || !musik.value) return
    const t = musik.value.zeit()
    if (t >= p.ende) {
      enden()
      return
    }
    zeit.value = t
    film.value?.zeige(t)
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}

function laufen() {
  if (!plan.value || !musik.value || !bereit.value) return
  phase.value = 'laeuft'
  musik.value.starten(zeit.value >= ende.value ? 0 : zeit.value)
  musik.value.tonAus(yrTonAus.value)
  schleife()
}

function pausieren() {
  if (phase.value !== 'laeuft') return
  musik.value?.pause()
  cancelAnimationFrame(frame)
  phase.value = 'pause'
}

function weiter() {
  if (phase.value === 'pause') laufen()
}

function umschalten() {
  if (phase.value === 'laeuft') pausieren()
  else if (phase.value === 'pause') weiter()
}

function enden() {
  cancelAnimationFrame(frame)
  musik.value?.pause()
  zeit.value = ende.value
  film.value?.zeige(ende.value + 3)
  phase.value = 'ende'
  vorschauQuelle.value = film.value ? film.value.bildFuerKarte() : null
  film.value?.blitzAus()
  void aktualisiereVorschau()
  nextTick(() => {
    const b = root.value?.querySelector<HTMLButtonElement>('[data-yr="teilen"]')
    b?.focus({ preventScroll: true })
  })
}

function springen(t: number) {
  const ziel = Math.max(0, Math.min(ende.value, t))
  zeit.value = ziel
  film.value?.zeige(ziel)
  if (phase.value === 'laeuft') {
    musik.value?.starten(ziel)
    schleife()
  } else if (phase.value === 'ende') {
    phase.value = 'pause'
  }
}

function zeitleiste(e: PointerEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  springen(Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * ende.value)
}

function sprung(richtung: 1 | -1) {
  const m = markierungen.value.map((f) => f * ende.value)
  if (richtung > 0) springen(m.find((x) => x > zeit.value + 0.2) ?? zeit.value)
  else springen([...m].reverse().find((x) => x < zeit.value - 1.5) ?? 0)
}

const geladen = ref(false)
const ladeAnteil = computed(() => (yrDaten.value ? 0.95 : yrFortschritt.value.total > 0 ? 0.92 * (yrFortschritt.value.done / yrFortschritt.value.total) : 0))

function ladenFertig() {
  geladen.value = true
  if (!yrSofort.value) return
  yrSofort.value = false
  void start()
}

async function start() {
  if (!bereit.value) return
  zeit.value = 0
  if (!film.value) {
    enden()
    return
  }
  laufen()
}

function nochmal() {
  zeit.value = 0
  film.value?.zeige(0)
  phase.value = 'start'
  linkUrl.value = null
  teilFehler.value = null
  start()
}

function tasten(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    schliessen()
    return
  }
  if (phase.value === 'start' || phase.value === 'ende') {
    if (e.key === 'Enter' && phase.value === 'start' && !(e.target instanceof HTMLButtonElement)) start()
    return
  }
  if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
    e.preventDefault()
    umschalten()
  } else if (e.key === 'ArrowRight') {
    e.preventDefault()
    sprung(1)
  } else if (e.key === 'ArrowLeft') {
    e.preventDefault()
    sprung(-1)
  }
}

function tonUmschalten() {
  yrTonSpeichern(!yrTonAus.value)
  musik.value?.tonAus(yrTonAus.value)
}

function sichtbarkeit() {
  if (document.hidden && phase.value === 'laeuft') pausieren()
}

async function pngBytes(c: HTMLCanvasElement): Promise<Uint8Array> {
  const blob = await new Promise<Blob | null>((res) => c.toBlob(res, 'image/png'))
  if (!blob) throw new Error('png')
  return new Uint8Array(await blob.arrayBuffer())
}

async function teilen() {
  const c = vorschau.value
  if (!c || !werte.value || teilBusy.value) return
  teilBusy.value = true
  teilFehler.value = null
  try {
    const antwort = await yrTeilen(await pngBytes(c))
    linkUrl.value = antwort.url
    linkFrist.value = antwort.expiresAt ?? ''
    await nextTick()
    root.value?.querySelector<HTMLInputElement>('[data-yr="link"]')?.select()
  } catch (e) {
    if (e instanceof BackendError && e.kind === 'messe_blocked') teilFehler.value = tKey('yearReview.shareBlocked')
    else if (e instanceof BackendError && e.apiCode?.includes('limit')) teilFehler.value = tKey('yearReview.shareLimit')
    else teilFehler.value = tKey('yearReview.shareError')
  } finally {
    teilBusy.value = false
  }
}

async function kopieren() {
  if (!linkUrl.value) return
  try {
    await navigator.clipboard.writeText(linkUrl.value)
  } catch {
    root.value?.querySelector<HTMLInputElement>('[data-yr="link"]')?.select()
    document.execCommand('copy')
  }
  kopiert.value = true
  setTimeout(() => (kopiert.value = false), 1800)
}

async function speichern() {
  const c = vorschau.value
  const jahr = yrDaten.value?.year
  if (!c || !jahr || speicherBusy.value) return
  speicherBusy.value = true
  teilFehler.value = null
  try {
    if (!(await yrSpeichern(jahr, await pngBytes(c)))) return
    gespeichert.value = true
    setTimeout(() => (gespeichert.value = false), 1800)
  } catch {
    teilFehler.value = tKey('yearReview.saveError')
  } finally {
    speicherBusy.value = false
  }
}

const kannTeilen = computed(() => !!yrDaten.value?.canShare)

function schliessen() {
  yrSchliessen()
}

let groesseTimer = 0
function beimGroesse() {
  clearTimeout(groesseTimer)
  groesseTimer = window.setTimeout(() => {
    if (!film.value) return
    film.value.groesse()
    film.value.einpassen()
    film.value.zeige(zeit.value)
  }, 150)
}

onMounted(() => {
  inertSetzen(true)
  fokusRoot()
  void vorbereiten()
  addEventListener('resize', beimGroesse)
  if (import.meta.dev) {
    const w = window as unknown as { __yrSpringen?: (t: number) => void; __yrEinpassen?: () => void; __yrEnde?: () => void; pruefe?: () => unknown; __yrSpeicher?: () => unknown; __yrAudio?: () => unknown }
    w.__yrSpringen = springen
    w.__yrEinpassen = () => film.value?.einpassen()
    w.__yrEnde = enden
    w.pruefe = () => film.value?.pruefe() ?? []
    w.__yrSpeicher = () => film.value?.speicher() ?? null
    w.__yrAudio = () => musik.value?.hatAudio ?? null
  }
  document.addEventListener('visibilitychange', sichtbarkeit)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  clearTimeout(groesseTimer)
  removeEventListener('resize', beimGroesse)
  document.removeEventListener('visibilitychange', sichtbarkeit)
  inertSetzen(false)
  film.value?.dispose()
  film.value = null
  musik.value?.dispose()
  musik.value = null
  if (import.meta.dev) {
    const w = window as unknown as Record<string, unknown>
    for (const k of ['__yrSpringen', '__yrEinpassen', '__yrEnde', 'pruefe', '__yrSpeicher', '__yrAudio']) delete w[k]
  }
})

watch(yrDaten, (d) => {
  if (d && !plan.value) void vorbereiten()
})

useOverlay(schliessen)
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="yr" role="dialog" aria-modal="true" :aria-label="t('yearReview.title')" tabindex="-1" @keydown="tasten">
      <canvas ref="bild" class="yr-bild" :class="{ 'yr-bild-aus': phase === 'ende' }" aria-hidden="true" />
      <div v-show="phase !== 'ende'" ref="host" class="yr-host">
        <div data-film="schleier" class="yr-schleier" />
        <div data-film="seite" class="yr-seite" />
        <div data-film="worte" class="yr-worte" aria-live="polite" />
        <div data-film="schilder" class="yr-schilder" />
        <div data-film="blitz" class="yr-blitz" />
      </div>

      <YearReviewLoading v-if="phase === 'start' && !geladen && !fehlerText && !yrFehler" :anteil="ladeAnteil" :bereit="bereit" :detail="fortschrittText" @fertig="ladenFertig" @schliessen="schliessen" />
      <div v-else-if="phase === 'start'" class="yr-start">
        <h1>{{ t('yearReview.title') }}</h1>
        <p v-if="fehlerText || yrFehler">{{ fehlerText ?? t('yearReview.error') }}</p>
        <p v-else>{{ t('yearReview.startIntro') }}</p>
        <button v-if="bereit" type="button" class="yr-knopf haupt" @click="start">{{ t('yearReview.start') }}</button>
        <button type="button" class="yr-knopf neben" @click="schliessen">{{ t('yearReview.close') }}</button>
      </div>

      <div v-if="phase === 'laeuft' || phase === 'pause'" class="yr-leiste">
        <button type="button" class="yr-knopf" @click="umschalten">{{ phase === 'laeuft' ? t('yearReview.pause') : t('yearReview.resume') }}</button>
        <div class="yr-zeit" role="slider" tabindex="0" :aria-label="t('yearReview.timeline')" :aria-valuenow="Math.round(fortschritt * 100)" aria-valuemin="0" aria-valuemax="100" @pointerdown="zeitleiste">
          <i :style="{ transform: `scaleX(${fortschritt})` }" />
          <s v-for="(f, i) in markierungen" :key="i" :style="{ left: `${f * 100}%` }" />
        </div>
        <button type="button" class="yr-knopf" @click="tonUmschalten">{{ yrTonAus ? t('yearReview.soundOn') : t('yearReview.soundOff') }}</button>
      </div>

      <div v-if="phase === 'ende'" class="yr-ende">
        <div class="yr-karte">
          <img v-if="vorschauUrl" :src="vorschauUrl" :width="TEILEN_B / 2" :height="TEILEN_H / 2" :alt="t('yearReview.endTitle')" class="yr-vorschau">
        </div>
        <div class="yr-rechts">
          <h2>{{ t('yearReview.endTitle') }}</h2>
          <p>{{ t('yearReview.endText') }}</p>
          <label><input v-model="optInstanz" type="checkbox"> {{ t('yearReview.showInstance') }}</label>
          <label><input v-model="optServer" type="checkbox"> {{ t('yearReview.showServer') }}</label>
          <label><input v-model="optUhr" type="checkbox"> {{ t('yearReview.showTime') }}</label>
          <div class="yr-reihe">
            <button type="button" class="yr-knopf haupt" data-yr="teilen" :disabled="!kannTeilen || teilBusy || !!linkUrl" @click="teilen">
              {{ teilBusy ? t('yearReview.shareBusy') : t('yearReview.share') }}
            </button>
            <button type="button" class="yr-knopf neben" :disabled="!vorschauUrl || speicherBusy" @click="speichern">{{ gespeichert ? t('yearReview.saved') : t('yearReview.save') }}</button>
            <button type="button" class="yr-knopf neben" @click="nochmal">{{ t('yearReview.replay') }}</button>
          </div>
          <p v-if="!kannTeilen" class="yr-hinweis">{{ t('yearReview.shareNoAccount') }}</p>
          <p v-if="teilFehler" class="yr-hinweis fehler" role="alert">{{ teilFehler }}</p>
          <div v-if="linkUrl" class="yr-link">
            <span>{{ t('yearReview.linkLabel') }}</span>
            <input data-yr="link" class="yr-url" readonly :value="linkUrl" :aria-label="t('yearReview.linkLabel')">
            <button type="button" class="yr-knopf neben" @click="kopieren">{{ kopiert ? t('yearReview.copied') : t('yearReview.copy') }}</button>
            <p>{{ t('yearReview.shareNote') }}</p>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>

<style>

.yr .yr-worte { position: absolute; left: clamp(20px, 6vw, 110px); right: clamp(20px, 6vw, 110px); bottom: calc(7vh + 30px); z-index: 3; pointer-events: none; }
.yr .yr-schilder, .yr .yr-host > div { z-index: 3; }
.yr .wort { position: absolute; left: 0; bottom: 0; width: 100%; text-shadow: 0 2px 26px #000c; }
.yr .wort.links { width: 37vw; }
.yr .wort.links h2 { text-wrap: balance; }
.yr .wort.mitte { left: 50%; transform: translateX(-50%); text-align: center; width: 100%; }
.yr .wort h2 { font: 800 clamp(28px, 3.7vw, 60px)/1.06 "Bricolage Grotesque", "Segoe UI", sans-serif; letter-spacing: -0.022em; margin: 0; overflow: hidden; padding-bottom: 0.14em; }
.yr .wort h2 .wortteil { display: inline-block; white-space: nowrap; }
.yr .wort h2 span > span { display: inline-block; white-space: pre; will-change: transform; }
.yr .wort p { margin: 4px 0 0; font-size: clamp(17px, 1.6vw, 24px); color: #e7ddd2; }
.yr .wort .gross { display: block; color: #ffb84d; font: 800 clamp(46px, 7.4vw, 118px)/0.95 "Bricolage Grotesque", "Segoe UI", sans-serif; font-variant-numeric: tabular-nums; letter-spacing: -0.045em; margin-bottom: 10px; }
.yr .wort .gross small { font-size: 0.36em; letter-spacing: -0.01em; color: #fff; margin-left: 0.3em; }
.yr .wort .uhrwert { color: #ffb84d; font: 800 clamp(46px, 7.4vw, 118px)/0.95 "Bricolage Grotesque", "Segoe UI", sans-serif; }
.yr .wort b { font-weight: 700; color: #ffb84d; }
.yr .schild { position: absolute; left: 0; top: 0; text-align: center; font-size: clamp(14px, 1.2vw, 19px); line-height: 1.25; white-space: nowrap; text-shadow: 0 1px 10px #000; pointer-events: none; }
.yr .schild b { display: -webkit-box; max-width: 10em; margin: 0 auto; overflow: hidden; font-weight: 700; line-height: 1.15; white-space: normal; overflow-wrap: anywhere; text-wrap: balance; -webkit-box-orient: vertical; -webkit-line-clamp: 2; }
.yr .schild[data-art="server"] b { display: block; max-width: none; white-space: nowrap; }
@font-face {
  font-family: "Bricolage Grotesque";
  src: url("../../assets/fonts/bricolage-grotesque-latin.woff2") format("woff2");
  font-weight: 200 900;
  font-display: block;
  unicode-range: U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD;
}
@font-face {
  font-family: "Bricolage Grotesque";
  src: url("../../assets/fonts/bricolage-grotesque-latin-ext.woff2") format("woff2");
  font-weight: 200 900;
  font-display: block;
  unicode-range: U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+1E00-1E9F, U+1EF2-1EFF, U+20A0-20AB, U+20AD-20C0, U+2113, U+2C60-2C7F, U+A720-A7FF;
}
.yr { position: fixed; inset: 0; z-index: 60; background: #07060a; color: #f6f1ea; font-family: "Bricolage Grotesque", "Segoe UI", system-ui, sans-serif; outline: none; }
.yr-bild { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.yr-bild-aus { display: none; }
.yr-host { position: absolute; inset: 0; pointer-events: none; }
.yr-host > div { position: absolute; }
.yr-schleier, .yr-seite { inset: 0; }
.yr-schleier { left: 0; right: 0; top: auto; bottom: 0; height: 46vh; background: linear-gradient(#07060a00, #07060ab8 52%, #07060ae6); }
.yr-seite { background: linear-gradient(90deg, #07060ac8, #07060a80 30%, #07060a00 48%); opacity: 0; }
.yr-blitz { inset: 0; background: #ffe9c4; opacity: 0; }
.yr-worte { position: absolute; inset: 0; }
.yr-schilder { position: absolute; inset: 0; }
.yr-knopf { font: inherit; padding: 10px 18px; border: 0; background: none; color: inherit; cursor: pointer; }
.yr-knopf:disabled { opacity: 0.45; cursor: default; }
.yr-knopf.haupt { font-weight: 800; background: #e0281e; box-shadow: inset 0 -5px 0 #8f150e; }
.yr-knopf.neben { box-shadow: inset 0 0 0 2px #ffffff40; }
.yr-knopf:focus-visible, .yr-zeit:focus-visible { outline: 3px solid #ffb84d; outline-offset: 3px; }
.yr-start { position: absolute; inset: 0; display: grid; place-content: center; justify-items: center; text-align: center; gap: 20px; padding: 24px; background: radial-gradient(circle at 50% 46%, #0000 0, #07060acc 75%); pointer-events: auto; }
.yr-start h1 { font-weight: 800; font-size: clamp(38px, 6.4vw, 92px); line-height: 1; margin: 0; }
.yr-start p { margin: 0; color: #b9b2b0; max-width: 44ch; }
.yr-leiste { position: absolute; z-index: 4; left: 0; right: 0; bottom: 0; height: 7vh; min-height: 48px; display: flex; align-items: center; gap: 16px; padding: 0 clamp(14px, 3vw, 44px); pointer-events: auto; }
.yr-leiste .yr-knopf { padding: 6px 10px; font-size: 15px; }
.yr-zeit { position: relative; flex: 1; height: 30px; cursor: pointer; }
.yr-zeit::before, .yr-zeit i { content: ""; position: absolute; left: 0; top: 13px; height: 4px; }
.yr-zeit::before { right: 0; background: #4a1511; }
.yr-zeit i { width: 100%; background: #ff3a2c; transform-origin: 0 50%; transform: scaleX(0); }
.yr-zeit s { position: absolute; top: 8px; width: 14px; height: 14px; margin-left: -7px; background: #3b2415; box-shadow: inset 0 0 0 3px #1d120a; }
.yr-ende { position: absolute; inset: 0; display: grid; grid-template-columns: minmax(0, 1.7fr) minmax(250px, 1fr); gap: clamp(20px, 4vw, 64px); align-items: center; padding: clamp(20px, 5vw, 80px); background: #07060ad0; pointer-events: auto; overflow: auto; background-color: #07060a; }
.yr-vorschau { width: 100%; height: auto; display: block; box-shadow: 0 30px 90px #000; }
.yr-ende h2 { font-weight: 800; font-size: clamp(28px, 3.2vw, 46px); line-height: 1.05; margin: 0 0 12px; }
.yr-ende p { margin: 0 0 18px; color: #b9b2b0; }
.yr-ende label { display: flex; gap: 10px; align-items: center; margin: 0 0 12px; cursor: pointer; }
.yr-ende input[type="checkbox"] { width: 20px; height: 20px; accent-color: #e0281e; }
.yr-reihe { display: flex; flex-wrap: wrap; gap: 12px; margin-top: 22px; }
.yr-hinweis { font-size: 15px; }
.yr-hinweis.fehler { color: #ff8a80; }
.yr-link { margin-top: 20px; display: grid; grid-template-columns: 1fr auto; gap: 10px; align-items: stretch; }
.yr-link > span { grid-column: 1 / -1; font-size: 15px; }
.yr-url { width: 100%; padding: 11px 12px; font: inherit; color: #fff; background: #15131a; border: 2px solid #ffffff33; }
.yr-link p { grid-column: 1 / -1; margin: 0; font-size: 15px; }
@media (max-width: 820px) {
  .yr-ende { grid-template-columns: 1fr; align-content: center; }
}
</style>
