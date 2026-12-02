<script setup lang="ts">
const cv = useTemplateRef<HTMLCanvasElement>('cv')
const reduced = useReducedMotion()
const xm = useChristmas()

let fw: ReturnType<typeof makeFireworks> | null = null
let raf = 0
let last = 0
let visible = true
let pageOn = true
let io: IntersectionObserver | undefined

function tick(now: number) {
  raf = 0
  if (now - last >= 70) {
    last = now
    fw?.frame(now / 1000)
  }
  if (!reduced.value && visible && pageOn) raf = requestAnimationFrame(tick)
}

function start() {
  cancelAnimationFrame(raf)
  raf = 0
  if (!fw) return
  if (reduced.value) {
    fw.still()
    return
  }
  if (visible && pageOn) raf = requestAnimationFrame(tick)
}

function onPage() {
  pageOn = document.visibilityState !== 'hidden'
  start()
}

function shootAt(e: MouseEvent) {
  const c = cv.value
  if (!c || reduced.value) return
  const r = c.getBoundingClientRect()
  // Tastatur-Klick (Enter/Leertaste) liefert Koordinaten 0,0: dann zufällig
  fw?.shoot(e.detail === 0 && e.clientX === 0 ? Math.random() : (e.clientX - r.left) / r.width)
}

onMounted(() => {
  if (!cv.value) return
  fw = makeFireworks(cv.value)
  io = new IntersectionObserver(([e]) => {
    visible = !!e?.isIntersecting
    start()
  })
  io.observe(cv.value)
  document.addEventListener('visibilitychange', onPage)
  start()
})
watch(reduced, start)
onBeforeUnmount(() => {
  cancelAnimationFrame(raf)
  io?.disconnect()
  document.removeEventListener('visibilitychange', onPage)
})
</script>

<template>
  <button type="button" class="xm-fw" :aria-label="xm.t.value.fireworksHint" @click="shootAt">
    <canvas ref="cv" />
  </button>
</template>

<style scoped>
.xm-fw {
  display: block;
  width: 100%;
  padding: 0;
  border: 0;
  background: #06121a;
  cursor: crosshair;
}
.xm-fw canvas {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 320 / 120;
  image-rendering: pixelated;
}
.xm-fw:focus-visible {
  outline: 2px solid #ffb650;
  outline-offset: 2px;
}
</style>
