<script setup lang="ts">
import type { LauncherGift } from '~/utils/christmas'

const props = withDefaults(defineProps<{ id: LauncherGift; size?: number }>(), { size: 14 })
const christmas = useChristmasStore()
const popping = ref(false)
const shown = computed(() => christmas.visible(props.id) || popping.value)

async function pop(e: Event) {
  e.stopPropagation()
  e.preventDefault()
  if (popping.value) return
  popping.value = true
  const ok = await christmas.findGift(props.id)
  setTimeout(() => (popping.value = false), ok ? 800 : 0)
}
</script>

<template>
  <button
    v-if="shown"
    type="button"
    class="xmas-gift"
    :class="{ found: popping }"
    :style="{ width: `${size}px`, height: `${size}px` }"
    :aria-label="t('christmas.hunt.giftLabel')"
    :data-testid="`gift-${id}`"
    @click="pop"
    @mousedown.stop
  >
    <ChristmasSprite name="gift" class="size-full" />
  </button>
</template>

<style scoped>
.xmas-gift {
  padding: 0;
  border: 0;
  background: none;
  opacity: 0.55;
  cursor: pointer;
  transition: opacity 0.3s, transform 0.3s;
  pointer-events: auto;
}
.xmas-gift:hover,
.xmas-gift:focus-visible {
  opacity: 1;
  transform: scale(1.25);
  outline: none;
}
.xmas-gift.found {
  animation: xmas-popout 0.8s forwards;
}
:root[data-reduced-motion] .xmas-gift {
  transition: none;
}
:root[data-reduced-motion] .xmas-gift.found {
  animation: none;
  opacity: 0;
}
@keyframes xmas-popout {
  40% {
    transform: scale(2.2);
    opacity: 1;
    filter: drop-shadow(0 0 8px #ffb650);
  }
  100% {
    transform: scale(0);
    opacity: 0;
  }
}
</style>
