import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const WORLD_DIR = __dirname

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

const isSource = (f: string) => /\.tsx?$/.test(f)

describe('world core boundary', () => {
  it('core files do not import three', () => {
    const core = readdirSync(WORLD_DIR)
      .filter((f) => isSource(f) && !/\.test(-util)?\.tsx?$/.test(f))
      .map((f) => join(WORLD_DIR, f))
    expect(core.length).toBeGreaterThan(10)
    for (const file of core) expect(readFileSync(file, 'utf8'), file).not.toMatch(/from ['"]three/)
  })

  it('engines do not reach into app state, storage or Bluetooth', () => {
    const dir = join(WORLD_DIR, 'engines')
    const forbidden = /from ['"](\.\.\/)+(state|storage|ble|devices)\/|from ['"](\.\.\/)+ride\/rideStore/
    const files = filesUnder(dir).filter((f) => isSource(f) && !/\.test\.tsx?$/.test(f)) // tests may build snapshots
    expect(files.length).toBeGreaterThan(0)
    for (const file of files) expect(readFileSync(file, 'utf8'), file).not.toMatch(forbidden)
  })
})
