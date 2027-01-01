import { readFileSync } from 'node:fs'
import { join } from 'node:path'

export const PRIVATE_SERVICE = 'META-INF/services/dev.theredstonee.trsclient.core.ext.TrsExtension'

const END_OF_CENTRAL_DIR = 0x06054b50
const CENTRAL_HEADER = 0x02014b50
const END_RECORD_MIN = 22
const END_RECORD_MAX = END_RECORD_MIN + 0xffff

export function zipEntryNames(buffer) {
  let end = -1
  for (let i = buffer.length - END_RECORD_MIN; i >= Math.max(0, buffer.length - END_RECORD_MAX); i--) {
    if (buffer.readUInt32LE(i) === END_OF_CENTRAL_DIR) {
      end = i
      break
    }
  }
  if (end < 0) throw new Error('kein ZIP-Verzeichnis')
  const count = buffer.readUInt16LE(end + 10)
  let pos = buffer.readUInt32LE(end + 16)
  const names = []
  for (let n = 0; n < count; n++) {
    if (pos + 46 > buffer.length || buffer.readUInt32LE(pos) !== CENTRAL_HEADER) throw new Error('ZIP-Verzeichnis beschädigt')
    const nameLength = buffer.readUInt16LE(pos + 28)
    const extraLength = buffer.readUInt16LE(pos + 30)
    const commentLength = buffer.readUInt16LE(pos + 32)
    names.push(buffer.toString('utf8', pos + 46, pos + 46 + nameLength))
    pos += 46 + nameLength + extraLength + commentLength
  }
  return names
}

export function hasPrivateModule(jar) {
  return zipEntryNames(jar).includes(PRIVATE_SERVICE)
}

export function fabricBuildsWithoutPrivateModule(builds, dist, read = (path) => readFileSync(path)) {
  return builds
    .filter((build) => build.loader === 'fabric')
    .filter((build) => !hasPrivateModule(read(join(dist, build.file))))
    .map((build) => build.file)
}
