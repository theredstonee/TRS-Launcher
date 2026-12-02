<script setup lang="ts">
const FONT: Record<string, string> = {
  '0': '111101101101111',
  '1': '010110010010111',
  '2': '111001111100111',
  '3': '111001111001111',
  '4': '101101111001001',
  '5': '111100111001111',
  '6': '111100111101111',
  '7': '111001001010010',
  '8': '111101111101111',
  '9': '111101111001111',
}
const props = defineProps<{ value: number }>()
const chars = computed(() => String(props.value).split(''))
const width = computed(() => chars.value.length * 4 - 1)
const cells = computed(() => {
  const out: { x: number; y: number }[] = []
  chars.value.forEach((ch, i) => {
    const bits = FONT[ch] ?? ''
    for (let k = 0; k < bits.length; k++) if (bits[k] === '1') out.push({ x: i * 4 + (k % 3), y: Math.floor(k / 3) })
  })
  return out
})
</script>

<template>
  <svg class="xmas-digits" :viewBox="`0 0 ${width + 1} 6`" shape-rendering="crispEdges" aria-hidden="true">
    <g fill="#2a170a">
      <rect v-for="(c, i) in cells" :key="`s${i}`" :x="c.x + 1" :y="c.y + 1" width="1" height="1" />
    </g>
    <g fill="#ffe3a0">
      <rect v-for="(c, i) in cells" :key="`f${i}`" :x="c.x" :y="c.y" width="1" height="1" />
    </g>
  </svg>
</template>

<style scoped>
.xmas-digits {
  display: block;
  height: 1em;
  width: auto;
  overflow: visible;
}
</style>
