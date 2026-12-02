<script setup lang="ts">
import { drawSprite, spriteSize, type SpriteName } from '~/utils/christmas/pixel'

const props = defineProps<{ name: SpriteName; colors?: Record<string, string> }>()
const canvas = useTemplateRef<HTMLCanvasElement>('canvas')
const size = computed(() => spriteSize(props.name))
function paint() {
  if (canvas.value) drawSprite(canvas.value, props.name, props.colors)
}
onMounted(paint)
watch(() => [props.name, props.colors], () => nextTick(paint))
</script>

<template>
  <canvas ref="canvas" class="xmas-sprite" :width="size.w" :height="size.h" aria-hidden="true" />
</template>

<style scoped>
.xmas-sprite {
  display: block;
  image-rendering: pixelated;
}
</style>
