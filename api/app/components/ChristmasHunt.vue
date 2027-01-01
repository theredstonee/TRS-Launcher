<script setup lang="ts">
const props = withDefaults(defineProps<{ id: string, delay?: number }>(), { delay: 0 })

const xm = useChristmas()
const found = computed(() => xm.me.value?.gifts.found.includes(props.id) ?? false)
const mounted = ref(false)
const ready = ref(props.delay === 0)
const popping = ref(false)
const gone = ref(false)
const show = computed(() => mounted.value && ready.value && xm.open.value && !found.value && !gone.value)
let timer: ReturnType<typeof setTimeout> | undefined

onMounted(() => {
  mounted.value = true
  if (!xm.meLoaded.value) void xm.refresh()
  if (props.delay > 0) timer = setTimeout(() => { ready.value = true }, props.delay)
})
onBeforeUnmount(() => clearTimeout(timer))

async function click() {
  if (popping.value) return
  const counted = await xm.findGift(props.id)
  if (!counted) return
  popping.value = true
  setTimeout(() => {
    gone.value = true
  }, 800)
}
</script>

<template>
  <button v-if="show" type="button" class="xm-hunt" :class="{ popping }" :aria-label="xm.t.value.giftHidden" @click.stop="click">
    <ChristmasSprite name="gift" />
  </button>
</template>

<style scoped>
.xm-hunt {
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  background: none;
  opacity: 0.5;
  cursor: pointer;
  transition: opacity 0.3s, transform 0.3s;
  z-index: 5;
}
.xm-hunt:hover,
.xm-hunt:focus-visible {
  opacity: 1;
  transform: scale(1.2);
}
.xm-hunt :deep(canvas) {
  width: 100%;
  height: 100%;
}
.xm-hunt.popping {
  animation: xm-pop 0.8s forwards;
  pointer-events: none;
}
@keyframes xm-pop {
  40% { transform: scale(2.2); opacity: 1; filter: drop-shadow(0 0 8px #ffb650); }
  100% { transform: scale(0); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .xm-hunt.popping { animation: none; opacity: 0; }
}
</style>
