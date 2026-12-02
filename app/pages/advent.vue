<script setup lang="ts">
import { BIG_DOORS, DOOR_COUNT, DOOR_REWARDS, doorState, GIFT_TOTAL, SPRITE_FOR_KIND } from '~/utils/christmas'
import { woodTexture } from '~/utils/christmas/wood'
import { localText } from '~/utils/halloween'

const christmas = useChristmasStore()
const events = useEventsStore()
const trs = useTrsStore()
const toasts = useToasts()

const status = ref('')
const wobble = ref<number | null>(null)
const board = useTemplateRef<HTMLElement>('board')
const doors = Array.from({ length: DOOR_COUNT }, (_, i) => i + 1)

onMounted(() => {
  void christmas.load()
  const el = board.value
  if (!el) return
  el.style.setProperty('--holz', woodTexture(64, 64, 3, '#4a2c1c', '#2e180d', '#5a3822', 16))
  el.style.setProperty('--tuer', woodTexture(32, 32, 9, '#7a4a2c', '#5b3520', '#8a5632', 8))
})

const ready = computed(() => !!christmas.state)
const unavailable = computed(() => !events.christmas || (!trs.enabled && !christmas.demo))
const hint = computed(() => localText(christmas.state?.gifts.nextHint, currentLocale.value))
const bulbs = computed(() => Array.from({ length: christmas.total }, (_, i) => i < christmas.found))
const badges = computed(() => christmas.state?.badges ?? [])

function stateOf(n: number) {
  return doorState(n, christmas.today, christmas.opened)
}

function rewardName(n: number): string {
  return tKey(`christmas.rewards.${n}`)
}

function kindLabel(n: number): string {
  return tKey(`christmas.kinds.${DOOR_REWARDS[n - 1]}`)
}

function sprite(n: number) {
  return SPRITE_FOR_KIND[DOOR_REWARDS[n - 1] ?? 'other']
}

async function pick(n: number) {
  const s = stateOf(n)
  if (s === 'locked') {
    wobble.value = null
    await nextTick()
    wobble.value = n
    status.value = t('christmas.advent.locked', { n })
    return
  }
  if (s === 'open') {
    status.value = t('christmas.advent.reward', { n, kind: kindLabel(n), name: rewardName(n) })
    return
  }
  if (!christmas.on) {
    status.value = t('christmas.advent.ended')
    return
  }
  const r = await christmas.openDoor(n)
  if (!r) return
  status.value = t('christmas.advent.opened', { n, kind: kindLabel(n), name: r.reward ? rewardLabel(r.reward) : rewardName(n) })
  toasts.ok(t('christmas.advent.toast', { n }))
}

function rewardLabel(r: { name: { de: string; en: string; es: string } }): string {
  return localText(r.name, currentLocale.value)
}
</script>

<template>
  <div class="p-6 mobile:p-4" data-testid="advent-page">
    <PageHeader :title="t('christmas.advent.title')" :subtitle="t('christmas.advent.subtitle')" />

    <p v-if="unavailable" class="card p-5 text-sm text-base-400">{{ t('christmas.advent.needsTrs') }}</p>
    <p v-else-if="!ready && !christmas.loading" class="card p-5 text-sm text-base-400">{{ t('christmas.advent.noData') }}</p>

    <div v-else class="grid items-start gap-6 xl:grid-cols-[minmax(0,44rem)_minmax(16rem,1fr)]">
      <div>
        <div ref="board" class="board" data-testid="advent-board">
          <button
            v-for="n in doors"
            :key="n"
            type="button"
            class="door"
            :class="[
              `is-${stateOf(n)}`,
              { big: BIG_DOORS.includes(n as 12 | 24), d12: n === 12, d24: n === 24, wobble: wobble === n },
            ]"
            :aria-label="t('christmas.advent.doorLabel', { n })"
            :data-testid="`door-${n}`"
            @click="pick(n)"
            @animationend="wobble = null"
          >
            <span class="niche">
              <ChristmasSprite :name="sprite(n)" class="niche-sprite" :class="{ large: BIG_DOORS.includes(n as 12 | 24) }" />
              <b>{{ rewardName(n) }}</b>
              <i>{{ kindLabel(n) }}</i>
            </span>
            <span class="front">
              <ChristmasDigits :value="n" class="num" />
              <em>{{ t('christmas.advent.catchUp') }}</em>
            </span>
          </button>
        </div>
        <p class="mt-3 min-h-5 text-sm text-base-200" aria-live="polite" data-testid="advent-status">{{ status }}</p>
      </div>

      <aside class="space-y-4">
        <section class="card p-4" data-testid="gift-hunt">
          <h2 class="display text-base text-base-50">{{ t('christmas.hunt.title') }}</h2>
          <p class="mt-1 text-xs text-base-400">{{ t('christmas.hunt.text') }}</p>
          <div class="mt-3 flex flex-wrap gap-1.5" :aria-label="t('christmas.hunt.count', { n: christmas.found, total: christmas.total })">
            <i v-for="(on, i) in bulbs" :key="i" class="bulb" :class="{ on }" />
          </div>
          <p class="mt-2 text-xs text-base-200">{{ t('christmas.hunt.count', { n: christmas.found, total: GIFT_TOTAL }) }}</p>
          <p v-if="hint && christmas.found < christmas.total" class="mt-2 text-xs text-lamp-300">{{ t('christmas.hunt.hint', { text: hint }) }}</p>
          <p class="mt-2 text-xs text-base-400">{{ t('christmas.hunt.reward') }}</p>
        </section>

        <section v-if="badges.length" class="card p-4">
          <h2 class="display text-base text-base-50">{{ t('christmas.badges.title') }}</h2>
          <ul class="mt-2 space-y-1 text-sm text-base-200">
            <li v-for="id in badges" :key="id" class="flex items-center gap-2">
              <HalloweenBadges :badges="[id]" :size="20" />{{ hasKey(`christmas.badges.${id}`) ? tKey(`christmas.badges.${id}`) : id }}
            </li>
          </ul>
        </section>

        <p class="text-xs text-base-400">{{ t('christmas.advent.until') }}</p>
      </aside>
    </div>
  </div>
</template>

<style scoped>
.board {
  --holz: none;
  --tuer: none;
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 10px;
  padding: 14px;
  border: 4px solid #1f0f05;
  background: #4a2c1c var(--holz) 0 0 / 128px 128px;
  image-rendering: pixelated;
}
.door {
  position: relative;
  min-width: 0;
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  background: none;
  perspective: 700px;
  cursor: pointer;
}
.door.big {
  aspect-ratio: auto;
  grid-column: 5 / span 2;
}
.door.d12 {
  grid-row: 2 / span 2;
}
.door.d24 {
  grid-row: 4 / span 2;
}
.door:focus-visible {
  outline: 2px solid var(--color-lamp-400);
  outline-offset: 2px;
}
.niche {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 6px;
  text-align: center;
  background: #0d130f;
  box-shadow: inset 0 0 0 3px #1f0f05, inset 0 7px 0 3px #060b08;
}
.niche b {
  font: 600 11px/1.2 var(--font-display);
  color: var(--color-base-50);
}
.niche i {
  font-size: 10px;
  font-style: normal;
  line-height: 1.2;
  color: var(--color-base-400);
}
.door.big .niche b {
  font-size: 15px;
}
.niche-sprite {
  width: 30px;
  height: 30px;
}
.niche-sprite.large {
  width: 60px;
  height: 60px;
}
.front {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #7a4a2c var(--tuer) 0 0 / 64px 64px;
  box-shadow: inset 0 0 0 3px #3a2113, inset 0 0 0 6px #9a6540;
  transform-origin: left center;
  transition: transform 0.5s cubic-bezier(0.5, 0, 0.2, 1);
  backface-visibility: hidden;
  image-rendering: pixelated;
}
.num {
  font-size: clamp(11px, 1.9vw, 20px);
}
.door.big .num {
  font-size: clamp(22px, 4vw, 40px);
}
.front em {
  position: absolute;
  bottom: 6px;
  display: none;
  font-size: 10px;
  font-style: normal;
  color: #ffd0c8;
  text-shadow: 1px 1px 0 #2a170a;
}
.door.is-missed .front em {
  display: block;
}
.door.is-open .front {
  transform: rotateY(-112deg);
}
.door.is-locked .front {
  filter: brightness(0.78) saturate(0.8);
}
.door.is-today .front {
  animation: glimmer 2.6s ease-in-out infinite;
}
.door.wobble {
  animation: wobble 0.35s;
}
.bulb {
  width: 12px;
  height: 12px;
  background: #3a2a22;
  box-shadow: inset 0 0 0 2px #1f0f05;
}
.bulb.on {
  background: var(--color-lamp-400);
  box-shadow: inset 0 0 0 2px #1f0f05, 0 0 8px var(--color-lamp-400);
}
@keyframes glimmer {
  50% {
    box-shadow: inset 0 0 0 3px #3a2113, inset 0 0 0 6px #9a6540, 0 0 14px #ffb650;
  }
}
@keyframes wobble {
  25% {
    transform: translateX(-4px);
  }
  75% {
    transform: translateX(4px);
  }
}
:root[data-reduced-motion] .front {
  transition: none;
}
:root[data-reduced-motion] .door.is-today .front {
  animation: none;
}
</style>
