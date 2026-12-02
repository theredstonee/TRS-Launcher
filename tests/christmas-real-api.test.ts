import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  christmasEventSchemas,
  christmasStateSchema,
  doorOpenedSchema,
  presentSchema,
  presentsSchema,
  waitingDoors,
} from '../app/utils/christmas'

const fx = (name: string) => JSON.parse(readFileSync(join(process.cwd(), 'tests/fixtures/christmas', `${name}.json`), 'utf8')) as { status?: number; body?: any }

describe('christmas real api answers', () => {
  it('parses the active view', () => {
    const s = christmasStateSchema.parse(fx('christmas-active').body)
    expect(s.doors).toHaveLength(24)
    expect(s.gifts.hints).toHaveLength(12)
    expect(s.today).toBe(2)
    expect(s.doors[0]?.opensAt).toBe('2026-11-30T23:00:00.000Z')
    expect(waitingDoors(s)).toBe(2)
  })

  it('parses the finished and inactive views', () => {
    const done = christmasStateSchema.parse(fx('christmas-found-all').body)
    expect(done.gifts.found).toHaveLength(12)
    expect(done.badges).toContain('gifthunter')
    const off = christmasStateSchema.parse(fx('christmas-inactive').body)
    expect([off.active, off.doorsActive, waitingDoors(off)]).toEqual([false, false, 0])
  })

  it('parses a door and a present', () => {
    const d = doorOpenedSchema.parse(fx('door-opened').body)
    expect(d.reward?.id).toBe('xmas_fir_green')
    expect(d.reward?.name.en).toBe('Fir Green')
    const p = presentSchema.parse(fx('present-created').body)
    expect([p.kind, p.paper, p.item?.id]).toEqual(['sticker', 1, 'xmas_snowball'])
  })

  it('parses both present lists', () => {
    const bob = presentsSchema.parse(fx('presents-bob').body)
    expect(bob.received).toHaveLength(2)
    expect(bob.received.every((r) => r.item === null)).toBe(true)
    expect(bob.friends[0]?.name).toBe('TestAlice')
    const alice = presentsSchema.parse(fx('presents-alice').body)
    expect(alice.sent).toHaveLength(2)
    expect(alice.sent[0]?.item?.id).toBeTruthy()
  })

  it('parses the live event with its type', () => {
    const ev = christmasEventSchemas[0].parse({ type: 'christmas_updated', ...fx('sse-update') })
    expect(ev.doors).toHaveLength(24)
    expect(ev.active).toBe(true)
  })

  it('keeps the error codes the ui maps', () => {
    for (const [name, code] of ([['door-early', 'door_early'], ['door-again', 'door_opened'], ['door-unknown', 'door_unknown'], ['unwrap-early', 'too_early'], ['not-owned', 'not_owned'], ['not-transferable', 'not_transferable'], ['invalid-recipient', 'invalid_recipient'], ['event-inactive', 'event_inactive']] as string[][])) {
      expect(fx(name).body.error.code).toBe(code)
    }
  })
})
