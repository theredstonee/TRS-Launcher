import { computed, ref } from 'vue'
import { listen, type UnlistenFn } from '@tauri-apps/api/event'
import { isTauri } from '@tauri-apps/api/core'
import { backend, BackendError } from '~/utils/backend'
import type { YearReview, YearReviewAvailable, YearReviewProgress, YearReviewShared } from '~/utils/yearReview/schema'

const OFFEN_KEY = (year: number) => `trs.yearReview.hidden.${year}`
const TON_KEY = 'trs.yearReview.muted'

export const yrAvailable = ref<YearReviewAvailable | null>(null)
export const yrOffen = ref(false)
export const yrSofort = ref(false)
export const yrDaten = ref<YearReview | null>(null)
export const yrFortschritt = ref<YearReviewProgress>({ done: 0, total: 0 })
export const yrFehler = ref<string | null>(null)
export const yrLaedt = ref(false)
export const yrTonAus = ref(readMuted())

function readMuted(): boolean {
  if (typeof localStorage === 'undefined') return false
  return localStorage.getItem(TON_KEY) === '1'
}

export function yrTonSpeichern(aus: boolean) {
  yrTonAus.value = aus
  if (typeof localStorage !== 'undefined') localStorage.setItem(TON_KEY, aus ? '1' : '0')
}

export function yrAusgeblendet(year: number): boolean {
  if (typeof localStorage === 'undefined') return false
  return localStorage.getItem(OFFEN_KEY(year)) === '1'
}

export function yrAusblenden(year: number) {
  if (typeof localStorage !== 'undefined') localStorage.setItem(OFFEN_KEY(year), '1')
  if (yrAvailable.value?.year === year) yrAvailable.value = null
}

export const yrKarteSichtbar = computed(() => {
  const a = yrAvailable.value
  return !!a && !yrAusgeblendet(a.year)
})

export async function yrPruefen(): Promise<void> {
  if (!isTauri()) return
  try {
    yrAvailable.value = await backend.yearReview.available()
  } catch (e) {
    yrAvailable.value = null
    if (!(e instanceof BackendError)) console.warn('year review', e)
  }
}

let unlisten: UnlistenFn | null = null

async function fortschrittHoeren() {
  if (unlisten) return
  unlisten = await listen<YearReviewProgress>('year-review-progress', (ev) => {
    yrFortschritt.value = ev.payload
  })
}

function fortschrittStoppen() {
  unlisten?.()
  unlisten = null
}

export async function yrOeffnen(year: number, sofort = false): Promise<void> {
  yrSofort.value = sofort
  yrOffen.value = true
  yrFehler.value = null
  yrDaten.value = null
  yrLaedt.value = true
  yrFortschritt.value = { done: 0, total: 0 }
  try {
    await fortschrittHoeren()
    yrDaten.value = await backend.yearReview.review(year)
  } catch (e) {
    yrFehler.value = e instanceof BackendError ? e.message : 'unexpected'
  } finally {
    yrLaedt.value = false
    fortschrittStoppen()
  }
}

export function yrSchliessen() {
  yrOffen.value = false
  yrDaten.value = null
  yrFehler.value = null
}

export async function yrSpeichern(jahr: number, png: Uint8Array): Promise<boolean> {
  return backend.yearReview.save(jahr, png)
}

export async function yrTeilen(png: Uint8Array): Promise<YearReviewShared> {
  return backend.yearReview.share(png)
}
