// Weihnachten 2026 (API.md §45): Sticker (12×12 ×8) und Abzeichen (×8) nach assets/christmas.
//
//   node api/scripts/generate-christmas.mjs

import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { PNG } from 'pngjs'
import { STICKER_SPRITES, XSPR } from '../shared/christmas-art.ts'
import { CHRISTMAS_BADGES, CHRISTMAS_STICKER_IDS } from '../shared/christmas.ts'

const ART = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'christmas')

function hex(c) {
  const n = Number.parseInt(c.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}

function spritePng(name, scale = 8) {
  const s = XSPR[name]
  const w = s.m[0].length
  const h = s.m.length
  for (const row of s.m) if (row.length !== w) throw new Error(`${name}: row width ${row.length} != ${w}`)
  const out = Buffer.alloc(w * scale * h * scale * 4)
  s.m.forEach((row, y) => [...row].forEach((ch, x) => {
    const c = s.pal[ch]
    if (!c) return
    const [r, g, b] = hex(c)
    for (let dy = 0; dy < scale; dy++) {
      for (let dx = 0; dx < scale; dx++) {
        const o = ((y * scale + dy) * w * scale + x * scale + dx) * 4
        out[o] = r
        out[o + 1] = g
        out[o + 2] = b
        out[o + 3] = 255
      }
    }
  }))
  const png = new PNG({ width: w * scale, height: h * scale, colorType: 6 })
  out.copy(png.data)
  return PNG.sync.write(png, { colorType: 6, deflateLevel: 9 })
}

mkdirSync(join(ART, 'stickers'), { recursive: true })
mkdirSync(join(ART, 'badges'), { recursive: true })
for (const id of CHRISTMAS_STICKER_IDS) writeFileSync(join(ART, 'stickers', `${id}.png`), spritePng(STICKER_SPRITES[id]))
for (const [id, b] of Object.entries(CHRISTMAS_BADGES)) writeFileSync(join(ART, 'badges', `${id}.png`), spritePng(b.icon))
console.log(`${CHRISTMAS_STICKER_IDS.length} stickers, ${Object.keys(CHRISTMAS_BADGES).length} badges`)
