import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const wurzel = join(__dirname, '..')

function dateien(ordner: string): string[] {
  return readdirSync(ordner, { withFileTypes: true }).flatMap((e) => {
    const pfad = join(ordner, e.name)
    if (e.isDirectory()) return dateien(pfad)
    return /\.(vue|ts)$/.test(e.name) ? [pfad] : []
  })
}

describe('Bilder und CSP', () => {
  it('nutzt keine blob-Adressen, solange die App sie sperrt', () => {
    const csp = JSON.parse(readFileSync(join(wurzel, 'src-tauri/tauri.conf.json'), 'utf8')).app.security.csp as Record<string, string>
    const erlaubt = `${csp['img-src']} ${csp['media-src']}`.includes('blob:')
    const treffer = dateien(join(wurzel, 'app')).filter((f) => readFileSync(f, 'utf8').includes('createObjectURL'))
    expect(erlaubt ? [] : treffer).toEqual([])
  })
})
