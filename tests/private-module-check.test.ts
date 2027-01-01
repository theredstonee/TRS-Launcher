import { describe, expect, it } from 'vitest'
import { basename } from 'node:path'
import { PRIVATE_SERVICE, fabricBuildsWithoutPrivateModule, hasPrivateModule, zipEntryNames } from '../scripts/private-module-check.mjs'

function zip(names: string[]): Buffer {
  const locals: Buffer[] = []
  const centrals: Buffer[] = []
  let offset = 0
  for (const name of names) {
    const raw = Buffer.from(name, 'utf8')
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(raw.length, 26)
    locals.push(local, raw)
    const central = Buffer.alloc(46)
    central.writeUInt32LE(0x02014b50, 0)
    central.writeUInt16LE(raw.length, 28)
    central.writeUInt32LE(offset, 42)
    centrals.push(central, raw)
    offset += 30 + raw.length
  }
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(names.length, 8)
  end.writeUInt16LE(names.length, 10)
  end.writeUInt32LE(centrals.reduce((n, b) => n + b.length, 0), 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...locals, ...centrals, end])
}

const WITH = zip(['dev/x/Main.class', PRIVATE_SERVICE])
const WITHOUT = zip(['dev/x/Main.class', 'fabric.mod.json'])

describe('private module check', () => {
  it('lists zip entry names', () => {
    expect(zipEntryNames(WITH)).toEqual(['dev/x/Main.class', PRIVATE_SERVICE])
  })

  it('detects the service file', () => {
    expect(hasPrivateModule(WITH)).toBe(true)
    expect(hasPrivateModule(WITHOUT)).toBe(false)
  })

  it('reports only fabric jars without the module', () => {
    const files: Record<string, Buffer> = {
      'trsclient-fabric-1.21.11.jar': WITH,
      'trsclient-fabric-26.3.jar': WITHOUT,
      'trsclient-forge-26.3.jar': WITHOUT,
      'trsclient-neoforge-26.3.jar': WITHOUT,
    }
    const builds = [
      { loader: 'fabric', file: 'trsclient-fabric-1.21.11.jar' },
      { loader: 'fabric', file: 'trsclient-fabric-26.3.jar' },
      { loader: 'forge', file: 'trsclient-forge-26.3.jar' },
      { loader: 'neoforge', file: 'trsclient-neoforge-26.3.jar' },
    ]
    const missing = fabricBuildsWithoutPrivateModule(builds, '/dist', (path) => files[basename(path)])
    expect(missing).toEqual(['trsclient-fabric-26.3.jar'])
  })

  it('passes when every fabric jar has the module', () => {
    const builds = [{ loader: 'fabric', file: 'a.jar' }, { loader: 'fabric', file: 'b.jar' }]
    expect(fabricBuildsWithoutPrivateModule(builds, '/dist', () => WITH)).toEqual([])
  })

  it('rejects a file without a zip directory', () => {
    expect(() => zipEntryNames(Buffer.from('keine zip datei'))).toThrow()
  })
})
