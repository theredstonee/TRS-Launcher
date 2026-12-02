<script setup lang="ts">
import type { XSpriteName } from '#shared/christmas-art'
import { DOORS, NEWYEAR_START_MS, doorOpensAt, todayDoor } from '#shared/christmas'

const { lang, fill } = useLang()
const xm = useChristmas()
const t = xm.t

usePageSeo(() => ({ path: '/advent', title: t.value.seoTitle, description: t.value.seoDescription }))

interface PresentItem { id: string, name: Lang3 }
interface PlayerRef { uuid: string, name: string }
interface Present {
  id: string
  from: PlayerRef
  to: PlayerRef
  kind: 'sticker' | 'emote' | 'cape'
  item: PresentItem | null
  paper: number
  createdAt: string
  openedAt: string | null
  canUnwrap: boolean
}
interface PresentsView {
  received: Present[]
  sent: Present[]
  unwrapFrom: string
  canUnwrap: boolean
  giftable: { kind: 'sticker' | 'emote' | 'cape', id: string, name: Lang3 }[]
  friends: PlayerRef[]
}

const SPRITE: Record<string, XSpriteName> = { sticker: 'candy', emote: 'bell', cape: 'gift', badge: 'star', cosmetic: 'tree' }
const PAPERS = [
  { a: '#ff4a38', A: '#a8211a', y: '#ffe3a0' },
  { a: '#2a8a64', A: '#14503c', y: '#ff4a38' },
  { a: '#ffb650', A: '#c97a1f', y: '#ff4a38' },
]

const nowMs = useState<number>('xm-now', () => Date.now())
const status = ref('')
const wobble = ref(0)
const presents = ref<PresentsView | null>(null)
const pick = reactive({ friend: 0, item: 0, paper: 0 })
const presentMsg = ref('')
const sending = ref(false)
const busyDoor = ref(0)
const wood = ref('')
const doorWood = ref('')
let tick: ReturnType<typeof setInterval> | undefined

const loggedIn = computed(() => !!xm.account.value)
const today = computed(() => xm.me.value?.today ?? todayDoor(nowMs.value))
const doors = computed(() => {
  const mine = xm.me.value?.doors
  return DOORS.map((def) => {
    const d = mine?.find((x) => x.door === def.door)
    const state = d?.state ?? (def.door > today.value ? 'locked' : def.door === today.value ? 'today' : 'missed')
    return { def, state, reward: d?.reward ?? null }
  })
})
const openCount = computed(() => doors.value.filter((d) => d.state === 'open').length)
const doorsActive = computed(() => xm.me.value?.doorsActive ?? xm.on.value)

const countdown = computed(() => {
  const d = NEWYEAR_START_MS - nowMs.value
  if (d <= 0) return t.value.happyNewYear
  const pad = (v: number) => String(v).padStart(2, '0')
  const time = `${pad(Math.floor(d / 36e5) % 24)}:${pad(Math.floor(d / 6e4) % 60)}:${pad(Math.floor(d / 1e3) % 60)}`
  return fill(t.value.newyearDays, { d: Math.floor(d / 864e5), time })
})

const hintGroups = computed(() => (['web', 'launcher', 'client'] as const).map((place) => ({
  place,
  items: (xm.me.value?.gifts.hints ?? []).filter((h) => h.place === place),
})))

const selectedFriend = computed(() => presents.value?.friends[pick.friend] ?? null)
const selectedItem = computed(() => presents.value?.giftable[pick.item] ?? null)

function nameOf(n: Lang3): string {
  return n[lang.value] ?? n.en
}

function kindLabel(kind: string, id: string): string {
  if (kind === 'cape') return DOORS.some((d) => d.id === id && !d.big) ? t.value.kinds.capeColor : t.value.kinds.cape
  return (t.value.kinds as Record<string, string>)[kind] ?? kind
}

async function loadPresents() {
  if (!loggedIn.value || !xm.on.value) return
  try {
    presents.value = await xm.api<PresentsView>('/v1/me/christmas/presents')
    pick.friend = Math.min(pick.friend, Math.max(0, presents.value.friends.length - 1))
    pick.item = Math.min(pick.item, Math.max(0, presents.value.giftable.length - 1))
  } catch {
    presents.value = null
  }
}

async function openDoor(n: number) {
  const d = doors.value[n - 1]!
  if (!loggedIn.value) {
    status.value = t.value.loginTitle
    return
  }
  if (d.state === 'locked') {
    wobble.value = n
    setTimeout(() => {
      if (wobble.value === n) wobble.value = 0
    }, 400)
    status.value = fill(t.value.opensOn, { n })
    return
  }
  if (d.state === 'open' && d.reward) {
    status.value = fill(t.value.opened, { n, kind: kindLabel(d.reward.kind, d.reward.id), name: nameOf(d.reward.name) })
    return
  }
  if (busyDoor.value) return
  busyDoor.value = n
  try {
    const r = await xm.api<{ door: number, reward: { kind: string, id: string, name: Lang3, available: boolean } }>(`/v1/me/christmas/doors/${n}`, { method: 'POST' })
    status.value = fill(t.value.opened, { n, kind: kindLabel(r.reward.kind, r.reward.id), name: nameOf(r.reward.name) }) + (r.reward.available ? '' : ` ${t.value.pending}`)
    await xm.refresh()
    await loadPresents()
  } catch (e) {
    const code = errorCodeOf(e)
    if (code === 'door_early') status.value = fill(t.value.opensOn, { n })
    else if (code === 'event_inactive') status.value = t.value.doorsEnded
    else if (code === 'door_opened') await xm.refresh()
    else status.value = t.value.error
  } finally {
    busyDoor.value = 0
  }
}

async function send() {
  const f = selectedFriend.value
  const it = selectedItem.value
  if (!f || !it || sending.value) return
  sending.value = true
  presentMsg.value = ''
  try {
    await xm.api('/v1/me/christmas/presents', { method: 'POST', body: { to: f.uuid, kind: it.kind, item: it.id, paper: pick.paper } })
    presentMsg.value = fill(t.value.sentOk, { item: nameOf(it.name), name: f.name })
    await Promise.all([loadPresents(), xm.refresh()])
  } catch (e) {
    presentMsg.value = t.value.presentErrors[errorCodeOf(e)] ?? t.value.error
    await loadPresents()
  } finally {
    sending.value = false
  }
}

async function unwrap(p: Present) {
  presentMsg.value = ''
  try {
    const r = await xm.api<{ reward: { name: Lang3 } }>(`/v1/me/christmas/presents/${p.id}/unwrap`, { method: 'POST' })
    presentMsg.value = fill(t.value.unwrapped, { item: nameOf(r.reward.name) })
    await Promise.all([loadPresents(), xm.refresh()])
  } catch (e) {
    presentMsg.value = t.value.presentErrors[errorCodeOf(e)] ?? t.value.error
    await loadPresents()
  }
}

onMounted(async () => {
  xm.loadPrefs()
  wood.value = woodTexture(64, 64, 3, '#4a2c1c', '#2e180d', '#5a3822', 16)
  doorWood.value = woodTexture(32, 32, 9, '#7a4a2c', '#5b3520', '#8a5632', 8)
  tick = setInterval(() => {
    nowMs.value = Date.now()
  }, 1000)
  await xm.refresh()
  await loadPresents()
})
onBeforeUnmount(() => clearInterval(tick))
watch(() => xm.account.value?.uuid, () => void loadPresents())
</script>

<template>
  <div class="xm-page mx-auto max-w-6xl px-4 pt-14 pb-10 sm:px-6" :style="{ '--xm-holz': wood, '--xm-tuer': doorWood }">
    <header>
      <p class="text-xs font-semibold tracking-[0.2em] text-lamp-300 uppercase">{{ t.eyebrow }}</p>
      <h1 class="display mt-2 text-3xl leading-tight break-words sm:text-5xl text-base-50">{{ t.title }}</h1>
      <p class="mt-3 max-w-2xl text-lg text-base-400">{{ t.lead }}</p>
    </header>

    <div v-if="!xm.on.value" class="card mt-8 p-5 text-base-200" role="status">{{ t.inactive }}</div>
    <div v-else-if="xm.meLoaded.value && !loggedIn" class="card mt-8 flex flex-wrap items-center gap-4 p-5">
      <div class="min-w-0 flex-1">
        <p class="font-semibold text-base-50">{{ t.loginTitle }}</p>
        <p class="text-sm text-base-400">{{ t.loginText }}</p>
      </div>
      <a :href="xm.loginUrl('/advent')" class="btn btn-primary">{{ t.login }}</a>
    </div>

    <!-- Kalender -->
    <section class="mt-10" aria-labelledby="xm-cal">
      <h2 id="xm-cal" class="heading">{{ t.title }}</h2>
      <p class="mt-2 text-sm text-base-400">
        <template v-if="today === 0">{{ t.notStarted }}</template>
        <template v-else>{{ fill(t.today, { n: today }) }}</template>
      </p>
      <ol class="brett mt-4">
        <li v-for="d in doors" :key="d.def.door" class="tuer-cell" :class="{ gross: d.def.big, d12: d.def.door === 12, d24: d.def.door === 24 }">
          <button
            type="button"
            class="tuer"
            :class="[`s-${d.state}`, { wackel: wobble === d.def.door }]"
            :aria-label="fill(t.doorAria, { n: d.def.door }) + (d.reward ? `: ${nameOf(d.reward.name)}` : '')"
            :aria-disabled="d.state === 'locked' || !doorsActive || undefined"
            @click="openDoor(d.def.door)"
          >
            <span class="nische">
              <template v-if="d.reward">
                <ChristmasSprite :name="SPRITE[d.reward.kind] ?? 'gift'" :class="d.def.big ? 'sp-big' : 'sp-small'" />
                <b>{{ nameOf(d.reward.name) }}</b>
                <i>{{ kindLabel(d.reward.kind, d.reward.id) }}</i>
              </template>
            </span>
            <span class="front">
              <ChristmasNumber :n="d.def.door" :scale="d.def.big ? 6 : 3" />
              <em v-if="d.state === 'missed'">{{ t.catchUp }}</em>
            </span>
          </button>
        </li>
      </ol>
      <p class="mt-3 min-h-6 text-sm text-base-300" role="status" aria-live="polite">{{ status }}</p>
      <ChristmasLights class="mt-2" :value="openCount" :max="24" :lamps="24" :label="fill(t.progress, { n: openCount })" />
    </section>

    <!-- Geschenke-Suche -->
    <section class="mt-16" aria-labelledby="xm-gifts">
      <h2 id="xm-gifts" class="heading">{{ t.giftsTitle }}</h2>
      <p class="mt-2 max-w-2xl text-sm text-base-400">{{ t.giftsLead }}</p>
      <ChristmasLights class="mt-4" :value="xm.me.value?.gifts.found.length ?? 0" :max="12" :lamps="12" :label="fill(t.giftCount, { n: xm.me.value?.gifts.found.length ?? 0 })" />
      <div class="mt-6 grid gap-6 md:grid-cols-3">
        <div v-for="g in hintGroups" :key="g.place">
          <h3 class="text-sm font-semibold tracking-wide text-base-50 uppercase">{{ t.places[g.place] }}</h3>
          <ul class="mt-2">
            <li v-for="h in g.items" :key="h.id" class="fund" :class="{ da: xm.me.value?.gifts.found.includes(h.id) }">
              <ChristmasSprite name="gift" class="fund-sprite" />
              <span>{{ h.hint[lang] ?? h.hint.en }}</span>
            </li>
          </ul>
        </div>
      </div>
      <p class="mt-4 text-sm text-base-400">{{ t.giftReward }}</p>
    </section>

    <!-- Wichteln -->
    <section class="mt-16" aria-labelledby="xm-presents">
      <h2 id="xm-presents" class="heading">{{ t.presentsTitle }}</h2>
      <p class="mt-2 max-w-2xl text-sm text-base-400">{{ t.presentsLead }}</p>
      <p v-if="!loggedIn" class="mt-4 text-sm text-base-300">{{ t.loginTitle }}</p>
      <template v-else-if="presents && xm.on.value">
        <div class="mt-5 grid gap-8 lg:grid-cols-[1fr_16rem]">
          <div>
            <p v-if="!presents.friends.length" class="text-sm text-base-300">{{ t.noFriends }}</p>
            <p v-else-if="!presents.giftable.length" class="text-sm text-base-300">{{ t.noGifts }}</p>
            <form v-else class="space-y-5" @submit.prevent="send">
              <fieldset>
                <legend class="label">{{ t.friendLabel }}</legend>
                <div class="chips">
                  <button v-for="(f, i) in presents.friends" :key="f.uuid" type="button" class="chip" :aria-pressed="pick.friend === i" @click="pick.friend = i">{{ f.name }}</button>
                </div>
              </fieldset>
              <fieldset>
                <legend class="label">{{ t.giftLabel }}</legend>
                <div class="chips">
                  <button v-for="(g, i) in presents.giftable" :key="g.id" type="button" class="chip" :aria-pressed="pick.item === i" @click="pick.item = i">{{ nameOf(g.name) }}</button>
                </div>
              </fieldset>
              <fieldset>
                <legend class="label">{{ t.paperLabel }}</legend>
                <div class="chips">
                  <button v-for="(p, i) in t.papers" :key="p" type="button" class="chip" :aria-pressed="pick.paper === i" @click="pick.paper = i">{{ p }}</button>
                </div>
              </fieldset>
              <button type="submit" class="btn btn-primary" :disabled="sending || !selectedFriend || !selectedItem">{{ t.send }}</button>
            </form>
          </div>
          <div v-if="selectedFriend && selectedItem" class="paket-box">
            <ChristmasSprite name="gift" :over="PAPERS[pick.paper]" class="paket" />
            <p class="tag">{{ fill(t.tag, { name: selectedFriend.name }) }}</p>
          </div>
        </div>
        <p class="mt-4 min-h-6 text-sm text-base-300" role="status" aria-live="polite">{{ presentMsg }}</p>

        <div class="mt-6 grid gap-8 md:grid-cols-2">
          <div>
            <h3 class="text-sm font-semibold tracking-wide text-base-50 uppercase">{{ t.received }}</h3>
            <p v-if="!presents.received.length" class="mt-2 text-sm text-base-400">–</p>
            <ul v-else class="mt-2 divide-y divide-base-800">
              <li v-for="p in presents.received" :key="p.id" class="flex items-center gap-3 py-3">
                <ChristmasSprite name="gift" :over="PAPERS[p.paper]" class="list-sprite" />
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm text-base-50">{{ p.item ? nameOf(p.item.name) : t.secret }}</p>
                  <p class="text-xs text-base-400">{{ fill(t.from, { name: p.from.name }) }}</p>
                </div>
                <button v-if="!p.openedAt" type="button" class="btn btn-ghost" :disabled="!p.canUnwrap" @click="unwrap(p)">{{ p.canUnwrap ? t.unwrap : t.unwrapEarly }}</button>
              </li>
            </ul>
          </div>
          <div>
            <h3 class="text-sm font-semibold tracking-wide text-base-50 uppercase">{{ t.sentList }}</h3>
            <p v-if="!presents.sent.length" class="mt-2 text-sm text-base-400">–</p>
            <ul v-else class="mt-2 divide-y divide-base-800">
              <li v-for="p in presents.sent" :key="p.id" class="flex items-center gap-3 py-3">
                <ChristmasSprite name="gift" :over="PAPERS[p.paper]" class="list-sprite" />
                <div class="min-w-0 flex-1">
                  <p class="truncate text-sm text-base-50">{{ p.item ? nameOf(p.item.name) : t.secret }}</p>
                  <p class="text-xs text-base-400">{{ fill(t.to, { name: p.to.name }) }}</p>
                </div>
              </li>
            </ul>
          </div>
        </div>
      </template>
    </section>

    <!-- Silvester -->
    <section class="mt-16" aria-labelledby="xm-ny">
      <h2 id="xm-ny" class="heading">{{ t.newyearTitle }}</h2>
      <p class="mt-2 max-w-2xl text-sm text-base-400">{{ t.newyearLead }}</p>
      <p class="zaehler mt-5" aria-live="off">{{ countdown }}</p>
      <div class="fw mt-4">
        <ChristmasFireworks />
      </div>
      <p class="mt-2 text-xs text-base-400">{{ t.fireworksHint }}</p>
    </section>

    <!-- Abzeichen -->
    <section class="mt-16" aria-labelledby="xm-badges">
      <h2 id="xm-badges" class="heading">{{ t.badgesTitle }}</h2>
      <p v-if="!xm.me.value?.badges.length" class="mt-2 text-sm text-base-400">{{ t.badgesNone }}</p>
      <ul v-else class="mt-3 flex flex-wrap gap-3">
        <li v-for="b in xm.me.value.badges" :key="b" class="chip gap-2">
          <img :src="`/v1/badges/${b}.png`" alt="" width="24" height="24" class="size-6 [image-rendering:pixelated]" />
          {{ t.badgeNames[b] ?? b }}
        </li>
      </ul>
    </section>
  </div>
</template>

<style scoped>
.brett {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-flow: dense;
  gap: 8px;
  padding: 12px;
  border: 4px solid #1f0f05;
  background: #4a2c1c var(--xm-holz) 0 0 / 128px 128px;
  image-rendering: pixelated;
  list-style: none;
}
.tuer-cell {
  min-width: 0;
}
.tuer-cell.gross {
  grid-column: span 2;
  grid-row: span 2;
}
@media (min-width: 640px) {
  .brett {
    grid-template-columns: repeat(6, minmax(0, 1fr));
    gap: 10px;
    padding: 14px;
  }
  .tuer-cell.gross {
    grid-column: 5 / span 2;
  }
  .tuer-cell.d12 {
    grid-row: 2 / span 2;
  }
  .tuer-cell.d24 {
    grid-row: 4 / span 2;
  }
}
.tuer {
  position: relative;
  display: block;
  width: 100%;
  height: 100%;
  aspect-ratio: 1;
  min-height: 0;
  padding: 0;
  border: 0;
  background: none;
  perspective: 700px;
  cursor: pointer;
}
.tuer-cell.gross .tuer {
  aspect-ratio: auto;
  min-height: 100%;
}
.nische {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 4px;
  padding: 4px;
  overflow: hidden;
  text-align: center;
  background: #0d130f;
  box-shadow: inset 0 0 0 3px #1f0f05, inset 0 7px 0 3px #060b08;
}
.nische b {
  font: 500 11px/1.2 var(--font-display);
  color: var(--color-base-50);
}
.nische i {
  font-size: 10px;
  font-style: normal;
  line-height: 1.2;
  color: var(--color-base-400);
}
.tuer-cell.gross .nische b {
  font-size: 15px;
}
.sp-small {
  width: 30px;
  height: 30px;
}
.sp-big {
  width: 60px;
  height: 60px;
}
.front {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #7a4a2c var(--xm-tuer) 0 0 / 64px 64px;
  image-rendering: pixelated;
  box-shadow: inset 0 0 0 3px #3a2113, inset 0 0 0 6px #9a6540;
  transform-origin: left center;
  transition: transform 0.5s cubic-bezier(0.5, 0, 0.2, 1);
  backface-visibility: hidden;
}
.front em {
  position: absolute;
  bottom: 5px;
  font-size: 10px;
  font-style: normal;
  color: #ffd0c8;
  text-shadow: 1px 1px 0 #2a170a;
}
.tuer.s-open .front {
  transform: rotateY(-112deg);
}
.tuer.s-locked .front {
  filter: brightness(0.78) saturate(0.8);
}
.tuer.s-today .front {
  animation: glimm 2.6s ease-in-out infinite;
}
@keyframes glimm {
  0%, 100% { box-shadow: inset 0 0 0 3px #3a2113, inset 0 0 0 6px #9a6540, 0 0 0 0 rgb(255 182 80 / 0); }
  50% { box-shadow: inset 0 0 0 3px #3a2113, inset 0 0 0 6px #ffd98a, 0 0 18px 4px rgb(255 182 80 / 0.55); }
}
.tuer.wackel {
  animation: wackel 0.35s;
}
@keyframes wackel {
  25% { transform: translateX(-4px); }
  75% { transform: translateX(4px); }
}
.tuer:focus-visible {
  outline: 3px solid #ffb650;
  outline-offset: 3px;
}
@media (prefers-reduced-motion: reduce) {
  .front {
    transition: none;
  }
  .tuer.s-today .front,
  .tuer.wackel {
    animation: none;
  }
}

.fund {
  display: grid;
  grid-template-columns: 28px 1fr;
  gap: 10px;
  align-items: start;
  padding: 8px 0;
  border-bottom: 1px solid var(--color-base-800);
  font-size: 0.875rem;
  color: var(--color-base-400);
}
.fund :deep(.fund-sprite) {
  width: 24px;
  height: 24px;
  filter: grayscale(1) brightness(0.45);
}
.fund.da {
  color: var(--color-base-50);
}
.fund.da :deep(.fund-sprite) {
  filter: none;
}

.chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}
.chip[aria-pressed] {
  border: 0;
  padding: 8px 14px;
  border-radius: 0;
  font-size: 0.875rem;
  background: var(--color-base-850);
  box-shadow: inset 0 0 0 2px var(--color-base-700);
  color: var(--color-base-200);
  cursor: pointer;
}
.chip[aria-pressed="true"] {
  background: #7a4a10;
  box-shadow: inset 0 0 0 2px #ffd98a;
  color: #fff;
}
.chip[aria-pressed]:focus-visible {
  outline: 2px solid #ffb650;
  outline-offset: 2px;
}
fieldset {
  min-width: 0;
  border: 0;
  padding: 0;
  margin: 0;
}

.paket-box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
}
.paket-box :deep(.paket) {
  width: 90px;
  height: 90px;
}
.tag {
  padding: 4px 10px;
  background: #eceee4;
  color: #2a170a;
  font-size: 0.8rem;
  font-weight: 600;
  clip-path: polygon(8px 0, 100% 0, 100% 100%, 8px 100%, 0 50%);
  padding-left: 16px;
}
.list-sprite {
  width: 28px;
  height: 28px;
}

.zaehler {
  font-family: var(--font-display);
  font-size: clamp(1.8rem, 6vw, 3.75rem);
  line-height: 1;
  font-variant-numeric: tabular-nums;
  color: var(--color-base-50);
}
.fw {
  max-width: 40rem;
  border: 4px solid #1f0f05;
}
</style>
