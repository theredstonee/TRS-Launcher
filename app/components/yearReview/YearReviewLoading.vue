<script setup lang="ts">
import { t } from '~/utils/i18n'
import { ZIFFERN } from '~/utils/yearReview/formen'
import { aussehenFarbe, glutFarbe, lampenKachel } from '~/utils/yearReview/lampe'

const props = defineProps<{ anteil: number; bereit: boolean; detail: string }>()
const emit = defineEmits<{ fertig: []; schliessen: [] }>()

const PROZENT = '11001110100001000100010000101110011'
const AUFLEUCHTEN = 0.55
const AUSGEHEN = 0.5
const { reduced } = useMotion()
const flaeche = ref<HTMLCanvasElement | null>(null)
const prozent = ref(0)

let stand = 0
let zuletzt = 0
let schluss = 0
let gemeldet = false
let frame = 0
let spalten = 0
let hell = new Float32Array(0)
let kacheln: { aus: HTMLCanvasElement; an: HTMLCanvasElement; schein: HTMLCanvasElement } | null = null

function scheinKachel(): HTMLCanvasElement {
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  if (!g) return c
  const v = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  v.addColorStop(0, '#ff9a2e')
  v.addColorStop(1, '#ff9a2e00')
  g.fillStyle = v
  g.fillRect(0, 0, 64, 64)
  return c
}

function streuung(x: number, y: number): number {
  return (((Math.imul(x + 11, 73856093) ^ Math.imul(y + 5, 19349663)) >>> 0) % 997) / 997
}

function zeichenAn(text: string, x: number, y: number): boolean {
  if (x < 0 || y < 0 || y > 6 || x % 6 > 4) return false
  const z = text[Math.floor(x / 6)]
  if (!z) return false
  return (z === '%' ? PROZENT : ZIFFERN[z])?.[y * 5 + (x % 6)] === '1'
}

function zeichnen(jetzt: number, dt: number) {
  const c = flaeche.value
  const g = c?.getContext('2d')
  if (!c || !g) return
  const dpr = Math.min(1.5, devicePixelRatio || 1)
  const b = Math.round(c.clientWidth * dpr)
  const h = Math.round(c.clientHeight * dpr)
  if (!b || !h) return
  if (c.width !== b || c.height !== h) {
    c.width = b
    c.height = h
  }
  kacheln ??= { aus: lampenKachel(aussehenFarbe), an: lampenKachel(glutFarbe), schein: scheinKachel() }
  const k = Math.max(8, Math.floor(Math.min(b / 27, h / 17)))
  const sp = Math.ceil(b / k) + 1
  const re = Math.ceil(h / k)
  if (sp !== spalten || hell.length !== sp * re) {
    spalten = sp
    hell = new Float32Array(sp * re)
  }
  const text = `${prozent.value}%`
  const links = Math.round((sp - 1 - (text.length * 6 - 1)) / 2)
  const oben = Math.max(1, Math.round(re * 0.16))
  const versatz = Math.round((b - (sp - 1) * k) / 2)
  const sek = jetzt / 1000
  const seitSchluss = schluss ? (jetzt - schluss) / 1000 : -1
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.fillStyle = '#07060a'
  g.fillRect(0, 0, b, h)
  g.imageSmoothingEnabled = false
  for (let y = 0; y < re; y++) {
    for (let x = 0; x < sp; x++) {
      const i = y * sp + x
      const z = streuung(x, y)
      const ziffer = zeichenAn(text, x - links, y - oben)
      const tiefe = stand * 1.16 - ((re - 1 - y) / re + z * 0.16)
      let ziel = 0.03
      if (tiefe > 0) ziel = 0.2 + 0.06 * Math.sin(sek * 2 + z * 6.28) + 0.5 * Math.max(0, 1 - tiefe * 9)
      else if (!reduced.value) ziel += 0.16 * Math.max(0, Math.sin(sek * 2.4 - (x + y) * 0.32 + z)) ** 8
      if (ziffer) ziel = 1
      if (seitSchluss >= 0) ziel = seitSchluss < AUFLEUCHTEN ? 0.72 : 0
      const tempo = seitSchluss >= AUFLEUCHTEN ? 7 + z * 8 : 9
      hell[i]! += (ziel - hell[i]!) * (reduced.value ? 1 : 1 - Math.exp(-dt * tempo))
      const aus = seitSchluss > AUFLEUCHTEN ? Math.max(0, 1 - (seitSchluss - AUFLEUCHTEN) / AUSGEHEN) : 1
      g.globalAlpha = 0.34 * aus
      g.drawImage(kacheln.aus, x * k + versatz, y * k, k, k)
      g.globalAlpha = Math.min(1, hell[i]!)
      g.drawImage(kacheln.an, x * k + versatz, y * k, k, k)
    }
  }
  g.globalCompositeOperation = 'lighter'
  for (let y = 0; y < re; y++) {
    for (let x = 0; x < sp; x++) {
      const l = hell[y * sp + x]!
      if (l < 0.35) continue
      g.globalAlpha = l * l * 0.17
      g.drawImage(kacheln.schein, (x - 1.5) * k + versatz, (y - 1.5) * k, k * 4, k * 4)
    }
  }
}

function melden() {
  if (gemeldet) return
  gemeldet = true
  emit('fertig')
}

function schleife(jetzt: number) {
  frame = requestAnimationFrame(schleife)
  const dt = Math.min(0.05, zuletzt ? (jetzt - zuletzt) / 1000 : 0.016)
  zuletzt = jetzt
  const ziel = props.bereit ? 1 : Math.min(0.99, props.anteil)
  stand = reduced.value ? ziel : Math.min(ziel, stand + Math.max((ziel - stand) * 4, 0.12) * dt)
  prozent.value = Math.floor(stand * 100 + 0.001)
  if (props.bereit && stand >= 1) {
    if (reduced.value) melden()
    else schluss ||= jetzt
  }
  zeichnen(jetzt, dt)
  if (schluss && jetzt - schluss > (AUFLEUCHTEN + AUSGEHEN) * 1000) melden()
}

onMounted(() => (frame = requestAnimationFrame(schleife)))
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <div class="yr-laden">
    <canvas ref="flaeche" aria-hidden="true" />
    <div class="yr-laden-text">
      <h1>{{ t('yearReview.loading') }}</h1>
      <p>{{ detail }}&nbsp;</p>
      <div class="sr-only" role="progressbar" aria-valuemin="0" aria-valuemax="100" :aria-valuenow="prozent" :aria-label="t('yearReview.loading')" />
      <button type="button" class="yr-knopf neben" @click="emit('schliessen')">{{ t('yearReview.close') }}</button>
    </div>
  </div>
</template>

<style scoped>
.yr-laden { position: absolute; inset: 0; z-index: 4; background: #07060a; pointer-events: auto; }
.yr-laden canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.yr-laden-text { position: absolute; inset: auto 0 0; display: grid; justify-items: center; gap: 10px; padding: 14vh 24px 7vh; text-align: center; background: linear-gradient(#07060a00, #07060ae6 38%, #07060a); }
.yr-laden-text h1 { margin: 0; font-weight: 800; font-size: clamp(28px, 3.6vw, 56px); line-height: 1.05; }
.yr-laden-text p { margin: 0 0 12px; color: #d9d0c6; font-size: clamp(16px, 1.4vw, 21px); font-variant-numeric: tabular-nums; }
</style>
