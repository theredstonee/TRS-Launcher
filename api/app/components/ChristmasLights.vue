<script setup lang="ts">
// Lichterkette als Fortschrittsbalken: je Lampe ein Schritt, am Ende ein Stern.
const props = withDefaults(defineProps<{ value: number, max: number, label: string, lamps?: number }>(), { lamps: 12 })

const lit = computed(() => Math.round((props.value / props.max) * props.lamps))
const percent = computed(() => Math.round((props.value / props.max) * 100))
</script>

<template>
  <div class="kb" role="progressbar" :aria-valuenow="value" aria-valuemin="0" :aria-valuemax="max" :aria-label="label">
    <div class="kb-bahn">
      <i class="kb-draht" />
      <i class="kb-strom" :style="{ width: `${percent}%` }" />
      <span class="kb-lampen">
        <b v-for="i in lamps" :key="i" :class="{ on: i <= lit }" />
      </span>
    </div>
    <ChristmasSprite name="star" class="kb-stern" :class="{ on: value >= max }" />
    <output>{{ label }}</output>
  </div>
</template>

<style scoped>
.kb {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 6px 14px;
}
.kb-bahn {
  position: relative;
  flex: 1 1 10rem;
  min-width: 0;
  height: 24px;
  display: flex;
  align-items: center;
}
.kb-draht,
.kb-strom {
  position: absolute;
  left: 0;
  height: 4px;
}
.kb-draht {
  right: 0;
  background: #4a1511;
}
.kb-strom {
  background: #ff4a38;
  transition: width 0.55s steps(11);
}
.kb-lampen {
  position: relative;
  display: flex;
  justify-content: space-between;
  width: 100%;
}
.kb-lampen b {
  width: 14px;
  height: 14px;
  background: #3a2113;
  box-shadow: inset 0 0 0 2px #1f1008, inset 0 0 0 4px #5b3a22;
}
.kb-lampen b.on {
  background: #ffb650;
  box-shadow: inset 0 0 0 2px #8a4f10, inset 0 0 0 4px #ffe3a0, 0 0 10px 1px rgb(255 182 80 / 0.45);
}
.kb-stern {
  width: 30px;
  height: 24px;
  opacity: 0.35;
  filter: grayscale(1);
}
.kb-stern.on {
  opacity: 1;
  filter: none;
}
output {
  flex: 1 0 100%;
  text-align: left;
  font-size: 0.875rem;
  color: var(--color-base-200);
  font-variant-numeric: tabular-nums;
}
@media (max-width: 639px) {
  .kb-lampen b {
    width: 9px;
    height: 9px;
    box-shadow: inset 0 0 0 2px #1f1008;
  }
  .kb-lampen b.on {
    box-shadow: inset 0 0 0 2px #8a4f10, 0 0 8px 1px rgb(255 182 80 / 0.45);
  }
}
@media (min-width: 640px) {
  output {
    flex: 0 0 auto;
    min-width: 8rem;
    text-align: right;
  }
}
@media (prefers-reduced-motion: reduce) {
  .kb-strom {
    transition: none;
  }
}
</style>
