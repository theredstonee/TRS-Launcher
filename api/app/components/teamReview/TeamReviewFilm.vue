<script setup lang="ts">
import type { ReviewMember, TeamYearReview } from '#shared/team-year-review'
import ogg from '~/assets/team-review/musik.ogg?url'
import mp3 from '~/assets/team-review/musik.mp3?url'
import type { YearFilm } from '~/utils/teamReview/film'
import { ersatzKopf, kopfFarben, type Farbe } from '~/utils/teamReview/kopf'
import { YearMusik } from '~/utils/teamReview/musik'
import { planen, type Plan } from '~/utils/teamReview/plan'
import { reviewTexte, sprache, textePlan, uebersicht } from '~/utils/teamReview/texte'

const props = defineProps<{ daten: TeamYearReview }>()
const emit = defineEmits<{ schliessen: [] }>()

const { lang } = useLang()
const { t: teamText } = useTeamText()
const w = computed(() => reviewTexte[lang.value])
const sp = computed(() => sprache(lang.value))

const TON = 'trs-review-muted'
const SKIN_URL = /^https:\/\/textures\.minecraft\.net\/texture\/[0-9a-f]{1,128}$/
const root = useTemplateRef<HTMLElement>('root')
const bild = useTemplateRef<HTMLCanvasElement>('bild')
const host = useTemplateRef<HTMLElement>('host')

const phase = ref<'laden' | 'laeuft' | 'pause' | 'ende'>('laden')
const zeit = ref(0)
const tonAus = ref(false)
const plan = shallowRef<Plan | null>(null)
let film: YearFilm | null = null
let musik: YearMusik | null = null
let frame = 0
let groesseTimer: ReturnType<typeof setTimeout> | undefined
let weg = false
let vorher: HTMLElement | null = null

const ende = computed(() => plan.value?.ende ?? 1)
const fortschritt = computed(() => Math.min(1, zeit.value / ende.value))
const marken = computed(() => plan.value?.szenen.map((s) => s.start / ende.value) ?? [])
const zahlen = computed(() => uebersicht(props.daten, w.value, sp.value))

function rolle(m: ReviewMember): string {
  return m.titles[lang.value] ?? m.titles.en ?? m.roleName ?? teamText.value.adm.roleNames[m.roleId] ?? m.roleId
}

function kopfLaden(url: string | null): Promise<Farbe[]> {
  if (!url || !SKIN_URL.test(url)) return Promise.resolve(ersatzKopf())
  return new Promise((fertig) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.referrerPolicy = 'no-referrer'
    img.onload = () => {
      const c = document.createElement('canvas')
      c.width = img.naturalWidth
      c.height = img.naturalHeight
      const g = c.getContext('2d', { willReadFrequently: true })
      if (!g) return fertig(ersatzKopf())
      g.drawImage(img, 0, 0)
      fertig(kopfFarben(g.getImageData(0, 0, c.width, c.height).data, c.width))
    }
    img.onerror = () => fertig(ersatzKopf())
    img.src = url
  })
}

async function vorbereiten() {
  const koepfe = await Promise.all(props.daten.members.map(async (m) => [m, await kopfLaden(m.skin)] as const))
  const p = planen(props.daten, new Map(koepfe))
  const [{ YearFilm: Film }, ton] = await Promise.all([
    import('~/utils/teamReview/film'),
    YearMusik.laden(p, { ogg, mp3 }),
    document.fonts.load('800 40px "Bricolage Grotesque"', w.value.titel).catch(() => []),
  ])
  if (weg) return ton.dispose()
  musik = ton
  plan.value = p
  try {
    film = await Film.oeffnen(bild.value!, { plan: p, ...textePlan(p, props.daten, w.value, sp.value, rolle) }, host.value!, { ruhig: matchMedia('(prefers-reduced-motion: reduce)').matches })
  } catch {
    return enden()
  }
  if (weg) return film.dispose()
  film.einpassen()
  laufen(0)
}

function laufen(ab: number) {
  if (!musik) return
  phase.value = 'laeuft'
  musik.starten(ab)
  musik.tonAus(tonAus.value)
  cancelAnimationFrame(frame)
  const tick = () => {
    const t = musik!.zeit()
    if (t >= ende.value) return enden()
    zeit.value = t
    film?.zeige(t)
    frame = requestAnimationFrame(tick)
  }
  frame = requestAnimationFrame(tick)
}

function pausieren() {
  if (phase.value !== 'laeuft') return
  cancelAnimationFrame(frame)
  musik?.pause()
  phase.value = 'pause'
}

function umschalten() {
  if (phase.value === 'laeuft') pausieren()
  else if (phase.value === 'pause') laufen(zeit.value)
}

function enden() {
  cancelAnimationFrame(frame)
  musik?.pause()
  film?.blitzAus()
  zeit.value = ende.value
  phase.value = 'ende'
  void nextTick(() => root.value?.querySelector<HTMLButtonElement>('.tr-ende button')?.focus({ preventScroll: true }))
}

function springen(t: number) {
  zeit.value = Math.max(0, Math.min(ende.value - 0.05, t))
  if (phase.value === 'laeuft') laufen(zeit.value)
  else film?.zeige(zeit.value)
}

function szene(richtung: 1 | -1) {
  const starts = marken.value.map((f) => f * ende.value)
  const ziel = richtung > 0 ? starts.find((x) => x > zeit.value + 0.2) : starts.findLast((x) => x < zeit.value - 1.5)
  springen(ziel ?? (richtung > 0 ? zeit.value : 0))
}

function zeigerSprung(e: PointerEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect()
  springen(((e.clientX - r.left) / r.width) * ende.value)
}

function tonSchalten() {
  tonAus.value = !tonAus.value
  localStorage.setItem(TON, tonAus.value ? '1' : '0')
  musik?.tonAus(tonAus.value)
}

function tasten(e: KeyboardEvent) {
  e.stopPropagation()
  if (e.key === 'Escape') return emit('schliessen')
  if (e.key === 'Tab') return fokusHalten(e)
  if (phase.value === 'ende' || phase.value === 'laden') return
  if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) umschalten()
  else if (e.key === 'ArrowRight') szene(1)
  else if (e.key === 'ArrowLeft') szene(-1)
  else return
  e.preventDefault()
}

function fokusHalten(e: KeyboardEvent) {
  const liste = [...(root.value?.querySelectorAll<HTMLElement>('button, [tabindex="0"]') ?? [])]
  const rand = e.shiftKey ? liste[0] : liste.at(-1)
  if (!liste.length || (document.activeElement !== rand && document.activeElement !== root.value)) return
  e.preventDefault()
  ;(e.shiftKey ? liste.at(-1) : liste[0])?.focus()
}

function versteckt() {
  if (document.hidden) pausieren()
}

function groesse() {
  clearTimeout(groesseTimer)
  groesseTimer = setTimeout(() => {
    film?.groesse()
    film?.einpassen()
    if (phase.value !== 'ende') film?.zeige(zeit.value)
  }, 150)
}

onMounted(() => {
  vorher = document.activeElement as HTMLElement | null
  tonAus.value = localStorage.getItem(TON) === '1'
  document.documentElement.style.overflow = 'hidden'
  root.value?.focus({ preventScroll: true })
  addEventListener('resize', groesse)
  document.addEventListener('visibilitychange', versteckt)
  void vorbereiten()
  if (import.meta.dev) Object.assign(window, { trFilm: { springen, pausieren, enden, pruefe: () => film?.pruefe(), plan: () => plan.value, ton: () => musik?.hatAudio, einpassen: () => film?.einpassen() } })
})

onBeforeUnmount(() => {
  weg = true
  cancelAnimationFrame(frame)
  clearTimeout(groesseTimer)
  removeEventListener('resize', groesse)
  document.removeEventListener('visibilitychange', versteckt)
  document.documentElement.style.overflow = ''
  film?.dispose()
  musik?.dispose()
  vorher?.focus({ preventScroll: true })
})
</script>

<template>
  <Teleport to="body">
    <div ref="root" class="tr" role="dialog" aria-modal="true" :aria-label="w.titel" tabindex="-1" @keydown="tasten">
      <canvas v-show="phase !== 'ende'" ref="bild" class="tr-bild" aria-hidden="true" />
      <div v-show="phase !== 'ende'" ref="host" class="tr-host" :class="{ 'tr-unsichtbar': phase === 'laden' }">
        <div data-film="schleier" class="tr-schleier" />
        <div data-film="seite" class="tr-seite" />
        <div data-film="worte" class="tr-worte" />
        <div data-film="schilder" class="tr-schilder" />
        <div data-film="blitz" class="tr-blitz" />
      </div>

      <div v-if="phase === 'laden'" class="tr-laden" role="status">
        <div class="tr-lampen" aria-hidden="true"><i v-for="n in 7" :key="n" :style="{ animationDelay: `${n * 0.12}s` }" /></div>
        <p>{{ w.laden }}</p>
        <button type="button" class="tr-knopf neben" @click="emit('schliessen')">{{ w.zurueck }}</button>
      </div>

      <div v-else-if="phase !== 'ende'" class="tr-leiste">
        <button type="button" class="tr-knopf" @click="umschalten">{{ phase === 'laeuft' ? w.pause : w.weiter }}</button>
        <div class="tr-zeit" role="slider" tabindex="0" :aria-label="w.zeitleiste" :aria-valuenow="Math.round(fortschritt * 100)" aria-valuemin="0" aria-valuemax="100" @pointerdown="zeigerSprung">
          <i :style="{ transform: `scaleX(${fortschritt})` }" />
          <s v-for="(f, i) in marken" :key="i" :style="{ left: `${f * 100}%` }" />
        </div>
        <button type="button" class="tr-knopf" @click="tonSchalten">{{ tonAus ? w.tonAn : w.tonAus }}</button>
        <button type="button" class="tr-knopf" :aria-label="w.zurueck" :title="w.zurueck" @click="emit('schliessen')"><SiteIcon name="close" class="size-5" /></button>
      </div>

      <div v-else class="tr-ende">
        <h2>{{ w.ende }}</h2>
        <dl>
          <div v-for="z in zahlen" :key="z.wort"><dt>{{ z.wort }}</dt><dd>{{ z.zahl }}</dd></div>
        </dl>
        <p>{{ w.hinweis }}</p>
        <div class="tr-reihe">
          <button v-if="film" type="button" class="tr-knopf haupt" @click="laufen(0)">{{ w.nochmal }}</button>
          <button type="button" class="tr-knopf neben" @click="emit('schliessen')">{{ w.zurueck }}</button>
        </div>
      </div>
    </div>
  </Teleport>
</template>
