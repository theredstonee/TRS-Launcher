import type { YearReview } from '../../app/utils/yearReview/schema'

export type Stufe = 'wenig' | 'mittel' | 'viel' | 'ganzes'

function folgetag(iso: string): string {
  return new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
}

function lcg(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

function tage(von: string, anzahl: number, schritt: number, seed: number, stunden: number) {
  const r = lcg(seed)
  const start = Date.parse(`${von}T00:00:00Z`)
  const out: { day: string; seconds: number }[] = []
  for (let i = 0; i < anzahl; i++) {
    const d = new Date(start + i * schritt * 86_400_000)
    const iso = d.toISOString().slice(0, 10)
    out.push({ day: iso, seconds: Math.round(r() * stunden * 3600) + 600 })
  }
  return out
}

const HEX = '0123456789abcdef'
const uuid = (n: number) => Array.from({ length: 32 }, (_, i) => HEX[(n * 7 + i * 3) % 16]).join('')

export function beispiel(stufe: Stufe): YearReview {
  if (stufe === 'wenig') {
    const days = tage('2026-11-20', 3, 1, 3, 2)
    return {
      year: 2026,
      firstDay: days[0].day,
      totalSeconds: days.reduce((a, d) => a + d.seconds, 0),
      days,
      hours: Array.from({ length: 24 }, (_, i) => (i === 18 ? 5000 : 0)),
      sessions: 3,
      crashes: 0,
      longest: { start: `${days[0].day}T18:00:00`, end: `${days[0].day}T19:00:00`, seconds: 3600 },
      instances: [{ name: 'Testwelt A', seconds: 12000, version: '1.21.11', loader: 'fabric' }],
      servers: [],
      friends: [],
      messages: 0,
      friendMessages: 0,
      topChat: null,
      mods: 0,
      clips: 0,
      screenshots: 0,
      canShare: false,
    }
  }
  if (stufe === 'mittel') {
    const days = tage('2026-10-03', 44, 2, 11, 4)
    return {
      year: 2026,
      firstDay: days[0].day,
      totalSeconds: days.reduce((a, d) => a + d.seconds, 0),
      days,
      hours: Array.from({ length: 24 }, (_, i) => (i >= 14 && i <= 20 ? 9000 : i < 2 ? 1200 : 0)),
      sessions: 60,
      crashes: 2,
      longest: { start: `${days[3].day}T20:00:00`, end: `${folgetag(days[3].day)}T05:30:00`, seconds: 9 * 3600 },
      instances: [
        { name: 'Testwelt A', seconds: 200000, version: '1.21.11', loader: 'fabric' },
        { name: 'Testwelt B', seconds: 40000, version: '1.8.9', loader: null },
      ],
      servers: [
        { host: 'alpha.example', seconds: 90000, joins: 120 },
        { host: 'beta.example', seconds: 8000, joins: 12 },
      ],
      friends: [{ uuid: uuid(1), name: 'Freund Eins', days: 9 }],
      messages: 140,
      friendMessages: 0,
      topChat: null,
      mods: 5,
      clips: 0,
      screenshots: 33,
      canShare: true,
    }
  }
  const langsam = stufe === 'viel' ? 95 : 330
  const days = tage(stufe === 'viel' ? '2026-09-25' : '2026-01-03', langsam, 1, 29, 6)
  const sortiert = days.sort((a, b) => a.day.localeCompare(b.day))
  return {
    year: 2026,
    firstDay: sortiert[0].day,
    totalSeconds: sortiert.reduce((a, d) => a + d.seconds, 0),
    days: sortiert,
    hours: Array.from({ length: 24 }, (_, i) => (i >= 12 && i <= 18 ? 30000 : 4000)),
    sessions: 500,
    crashes: 26,
    longest: { start: `${sortiert[10].day}T21:00:00`, end: `${sortiert[11].day}T06:00:00`, seconds: 9 * 3600 },
    instances: Array.from({ length: 8 }, (_, i) => ({ name: `Welt ${i + 1}`, seconds: 50000 - i * 4000, version: '1.21.11', loader: 'fabric' })),
    servers: Array.from({ length: 6 }, (_, i) => ({ host: `server${i}.example`, seconds: 90000 - i * 9000, joins: 400 - i * 40 })),
    friends: Array.from({ length: 6 }, (_, i) => ({ uuid: uuid(i + 2), name: `Freund ${i + 1}`, days: 30 - i * 3 })),
    messages: 1892,
    friendMessages: 648,
    topChat: { name: 'Freund 1', messages: 312 },
    mods: 153,
    clips: 22,
    screenshots: 287,
    canShare: true,
  }
}
