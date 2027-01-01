<script setup lang="ts">
import { t } from '~/utils/i18n'
import { ZIFFERN } from '~/utils/yearReview/formen'
import { aussehenFarbe, glutFarbe, lampenKachel } from '~/utils/yearReview/lampe'
import { yrAusblenden, yrAvailable, yrKarteSichtbar, yrOeffnen, yrOffen } from '~/composables/useYearReview'

const REIHEN = 11
const BREITE = 23
const { reduced } = useMotion()
const flaeche = ref<HTMLCanvasElement | null>(null)

let kacheln: { aus: HTMLCanvasElement; an: HTMLCanvasElement } | null = null
let beginn = 0
let letztes = 0
let frame = 0

function zifferAn(spalte: number, reihe: number, jahr: string): boolean {
  if (spalte < 0 || reihe < 0 || reihe > 6) return false
  const glyph = ZIFFERN[jahr[Math.floor(spalte / 6)] ?? '']
  return !!glyph && spalte % 6 < 5 && glyph[reihe * 5 + (spalte % 6)] === '1'
}

function zeichnen(jetzt: number) {
  const c = flaeche.value
  const g = c?.getContext('2d')
  if (!c || !g || !yrAvailable.value) return
  const dpr = Math.min(2, devicePixelRatio || 1)
  const b = c.clientWidth
  const h = c.clientHeight
  if (!b || !h) return
  if (c.width !== Math.round(b * dpr) || c.height !== Math.round(h * dpr)) {
    c.width = Math.round(b * dpr)
    c.height = Math.round(h * dpr)
  }
  kacheln ??= { aus: lampenKachel(aussehenFarbe), an: lampenKachel(glutFarbe) }
  const schmal = b < 720
  const k = Math.floor(Math.min(h / (schmal ? 15 : REIHEN), (schmal ? b * 0.9 : b * 0.56) / BREITE) * dpr)
  const spalten = Math.ceil(c.width / k) + 1
  const links = Math.floor((schmal ? (c.width - BREITE * k) / 2 : c.width - (BREITE + 1.5) * k) / k)
  const versatz = schmal ? Math.round((c.width - BREITE * k) / 2) - links * k : Math.round(c.width - (BREITE + 1.5) * k) - links * k
  const oben = schmal ? 1 : Math.round((c.height / k - 7) / 2)
  const t = reduced.value ? 99 : (jetzt - beginn) / 1000
  const jahr = String(yrAvailable.value.year)
  g.imageSmoothingEnabled = false
  g.globalCompositeOperation = 'source-over'
  g.globalAlpha = 1
  g.fillStyle = '#07060a'
  g.fillRect(0, 0, c.width, c.height)
  const hell: [number, number, number][] = []
  for (let y = 0; y * k < c.height; y++) {
    for (let x = -1; x < spalten; x++) {
      const px = x * k + versatz
      const py = y * k
      const an = zifferAn(x - links, y - oben, jahr)
      const zufall = ((Math.imul(x + 7, 73856093) ^ Math.imul(y + 3, 19349663)) >>> 0) % 1000 / 1000
      const start = 0.25 + ((x - links) / BREITE) * 1.1 + zufall * 0.25
      const auf = Math.max(0, Math.min(1, (t - start) / 0.35))
      const atem = reduced.value ? 1 : 0.9 + 0.1 * Math.sin(t * 1.7 + zufall * 6.28)
      const licht = an ? auf * atem : 0.05 + 0.07 * zufall
      g.globalAlpha = an ? 1 : 0.34
      g.drawImage(kacheln.aus, px, py, k, k)
      g.globalAlpha = licht
      g.drawImage(kacheln.an, px, py, k, k)
      if (an && licht > 0.05) hell.push([px + k / 2, py + k / 2, licht])
    }
  }
  g.globalCompositeOperation = 'lighter'
  for (const [x, y, l] of hell) {
    const v = g.createRadialGradient(x, y, 0, x, y, k * 2)
    v.addColorStop(0, '#ff9a2e')
    v.addColorStop(1, '#ff9a2e00')
    g.globalAlpha = l * 0.16
    g.fillStyle = v
    g.fillRect(x - k * 2, y - k * 2, k * 4, k * 4)
  }
}

function schleife(jetzt: number) {
  frame = requestAnimationFrame(schleife)
  if (document.hidden || yrOffen.value || jetzt - letztes < (jetzt - beginn < 2500 ? 30 : 80)) return
  letztes = jetzt
  zeichnen(jetzt)
}

watch([flaeche, reduced], ([c], _, aufraeumen) => {
  if (!c) return
  beginn = performance.now()
  const beobachter = new ResizeObserver(() => zeichnen(performance.now()))
  beobachter.observe(c)
  if (!reduced.value) frame = requestAnimationFrame(schleife)
  aufraeumen(() => {
    beobachter.disconnect()
    cancelAnimationFrame(frame)
  })
}, { flush: 'post' })
</script>

<template>
  <section v-if="yrKarteSichtbar && yrAvailable" class="yr-banner" aria-labelledby="yr-banner-titel" data-testid="year-review-card">
    <canvas ref="flaeche" class="yr-banner-bild" aria-hidden="true" />
    <div class="yr-banner-text">
      <h2 id="yr-banner-titel" class="display">{{ t('yearReview.cardTitle') }}<span class="sr-only"> {{ yrAvailable.year }}</span></h2>
      <p>{{ t('yearReview.cardText') }}</p>
      <div class="flex flex-wrap items-center gap-3">
        <button type="button" class="btn btn-primary h-14 px-8 text-lg" @click="yrOeffnen(yrAvailable.year, true)">
          <svg viewBox="0 0 24 24" class="size-5" fill="currentColor" aria-hidden="true"><path :d="icons.play" /></svg>
          {{ t('yearReview.start') }}
        </button>
        <button type="button" class="yr-banner-weg" @click="yrAusblenden(yrAvailable.year)">{{ t('yearReview.cardHide') }}</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.yr-banner { position: relative; isolation: isolate; overflow: hidden; height: clamp(300px, 42vh, 420px); background: #07060a; color: #f6f1ea; }
.yr-banner-bild { position: absolute; inset: 0; z-index: -2; width: 100%; height: 100%; }
.yr-banner::after { content: ""; position: absolute; inset: 0; z-index: -1; background: linear-gradient(90deg, #07060af5, #07060ad9 28%, #07060a00 42%); }
.yr-banner-text { display: flex; height: 100%; max-width: 42%; flex-direction: column; justify-content: center; gap: 18px; padding: 0 32px; }
.yr-banner h2 { font-size: clamp(34px, 4.2vw, 64px); line-height: 1.02; text-wrap: balance; }
.yr-banner p { max-width: 34ch; color: #d9d0c6; }
.yr-banner-weg { padding: 10px 12px; color: #c9c0b8; }
.yr-banner-weg:hover { color: #fff; text-decoration: underline; text-underline-offset: 4px; }
.yr-banner-weg:focus-visible { outline: 3px solid #ffb84d; outline-offset: 2px; }
@media (max-width: 720px) {
  .yr-banner { height: 420px; }
  .yr-banner::after { background: linear-gradient(#07060a00 40%, #07060af0 62%); }
  .yr-banner-text { max-width: none; justify-content: flex-end; gap: 12px; padding: 0 16px 20px; }
}
</style>
