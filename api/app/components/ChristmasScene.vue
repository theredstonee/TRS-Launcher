<script setup lang="ts">
const emit = defineEmits<{ anchor: [pos: { left: number, top: number }] }>()

const root = useTemplateRef<HTMLDivElement>('root')
const pix = useTemplateRef<HTMLCanvasElement>('pix')
const reduced = useReducedMotion()

let frame: ((t: number) => void) | null = null
let garland = { x: 160, y: 120 }
let raf = 0
let visible = true
let pageOn = true
let t0 = 0
let resize: ResizeObserver | undefined
let intersect: IntersectionObserver | undefined

function place() {
  const el = root.value
  if (!el) return
  const w = el.clientWidth
  const h = el.clientHeight
  const k = Math.max(w / SCENE_W, h / SCENE_H)
  emit('anchor', { left: (w - SCENE_W * k) / 2 + garland.x * k, top: Math.min((h - SCENE_H * k) / 2 + garland.y * k, h - 48) })
}

function stop() {
  cancelAnimationFrame(raf)
  raf = 0
}

function tick(now: number) {
  raf = 0
  frame?.((now - t0) / 1000)
  if (!reduced.value && visible && pageOn) raf = requestAnimationFrame(tick)
}

function start() {
  if (!frame) return
  if (reduced.value) {
    stop()
    frame(4)
    return
  }
  if (!raf && visible && pageOn) raf = requestAnimationFrame(tick)
}

function onPage() {
  pageOn = document.visibilityState !== 'hidden'
  if (pageOn) start()
  else stop()
}

onMounted(() => {
  const c = pix.value
  if (!c) return
  const scene = makeChristmasScene(c)
  frame = scene.frame
  const g = scene.info.garland
  garland = g[Math.floor(g.length / 2)] ?? garland
  t0 = performance.now()
  frame(reduced.value ? 4 : 0)
  resize = new ResizeObserver(place)
  if (root.value) resize.observe(root.value)
  intersect = new IntersectionObserver(([e]) => {
    visible = !!e?.isIntersecting
    if (visible) start()
    else stop()
  })
  if (root.value) intersect.observe(root.value)
  document.addEventListener('visibilitychange', onPage)
  place()
  start()
})
watch(reduced, () => start())

onBeforeUnmount(() => {
  stop()
  resize?.disconnect()
  intersect?.disconnect()
  document.removeEventListener('visibilitychange', onPage)
})
</script>

<template>
  <div ref="root" class="scene" aria-hidden="true">
    <canvas ref="pix" class="pix" />
    <slot />
  </div>
</template>

<style scoped>
.scene {
  position: absolute;
  z-index: 0;
  inset: 0;
  overflow: hidden;
  pointer-events: none;
  background: #06121a;
  contain: strict;
}
.pix {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  image-rendering: pixelated;
}
</style>
