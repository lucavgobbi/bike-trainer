import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, expect, it } from 'vitest'

const WORLD_DIR = __dirname

function filesUnder(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    return statSync(path).isDirectory() ? filesUnder(path) : [path]
  })
}

const isSource = (f: string) => /\.tsx?$/.test(f)
const isTest = (f: string) => /\.test(-util)?\.tsx?$/.test(f) || /\.test-util\.tsx?$/.test(f)

/** An import of `three` or of a `three/...` subpath: static, type-only, side-effect only, dynamic or required. */
export const THREE_IMPORT = /(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"]three(?:\/[^'"]*)?['"]/

/**
 * An import that reaches into the app from an engine: state, storage, Bluetooth, devices, the UI, anything in ride/,
 * or the route selection store. Relative paths, static or dynamic.
 */
export const APP_IMPORT =
  /(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"](?:\.\.\/)+(?:state|storage|ble|devices|ui|ride|route\/selection)(?:\/[^'"]*)?['"]/

/** An import of anything under an engine's `themes/` folder (from the core: `./engines/<id>/themes/...`). */
export const ENGINE_THEME_IMPORT = /(?:\bfrom|\bimport|\brequire)\s*\(?\s*['"][^'"]*\/engines\/[^'"]*\/themes(?:\/[^'"]*)?['"]/

describe('the boundary patterns', () => {
  it('engine themes: catches an import into engines/<id>/themes, and not the shared world/themes', () => {
    for (const line of [
      "import { waterfront } from './engines/modern/themes/waterfront'",
      "import('./engines/retro90s/themes')",
      "import { x } from '../world/engines/modern/themes'",
    ]) expect(line, line).toMatch(ENGINE_THEME_IMPORT)
    for (const line of [
      "import { waterfrontLayout } from './themes/waterfrontLayout'",
      "import { x } from '../../themes/waterfrontLayout'",
      "import { ENGINES } from './engines/registry'",
    ]) expect(line, line).not.toMatch(ENGINE_THEME_IMPORT)
  })

  it('three: catches every way of importing it, and nothing else', () => {
    for (const line of [
      "import * as THREE from 'three'",
      'import { Mesh } from "three"',
      "import type { Mesh } from 'three'",
      "import 'three'",
      "const t = await import('three')",
      'const t = await import( "three" )',
      "import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'",
      "export { Mesh } from 'three'",
      "const t = require('three')",
      "import('three/webgpu')",
    ]) {
      expect(line, line).toMatch(THREE_IMPORT)
    }
    for (const line of ["import { x } from './three-helpers'", "import { x } from 'threejs-other'", '// three is lazy', "const three = 3"]) {
      expect(line, line).not.toMatch(THREE_IMPORT)
    }
  })

  it('app: catches state, storage, ble, devices, ui, ride and route selection, static or dynamic', () => {
    for (const line of [
      "import { useX } from '../../state/settingsStore'",
      "import { y } from '../../../storage/settings'",
      "import { z } from '../../ble/ftms'",
      "import { z } from '../../devices/sim/simTrainer'",
      "import Panel from '../../../ui/SettingsPanel'",
      "import { IDLE_SNAPSHOT } from '../../../ride/rideStore'",
      "import type { RideSnapshot } from '../../../ride/rideSession'",
      "import { sel } from '../../../route/selection'",
      "const m = await import('../../../ui/WorldStage')",
      "import '../../state/settingsStore'",
    ]) {
      expect(line, line).toMatch(APP_IMPORT)
    }
    for (const line of [
      "import { buildRoute } from '../../../route/profile'",
      "import type { Route } from '../../route/types'",
      "import { x } from './state'",
      "import { x } from '../frameState'",
    ]) {
      expect(line, line).not.toMatch(APP_IMPORT)
    }
  })
})

describe('world core boundary', () => {
  it('core files (all of src/world except engines, testing and tests) do not import three', () => {
    const core = filesUnder(WORLD_DIR).filter((f) => {
      const rel = relative(WORLD_DIR, f)
      return isSource(f) && !isTest(f) && !/^(engines|testing)[\\/]/.test(rel)
    })
    expect(core.length).toBeGreaterThan(15)
    for (const file of core) expect(readFileSync(file, 'utf8'), relative(WORLD_DIR, file)).not.toMatch(THREE_IMPORT)
  })

  it('engines do not reach into the app: state, storage, Bluetooth, devices, ui, ride or the route selection', () => {
    const dir = join(WORLD_DIR, 'engines')
    const files = filesUnder(dir).filter((f) => isSource(f) && !/\.test\.tsx?$/.test(f)) // tests may build snapshots
    expect(files.length).toBeGreaterThan(10)
    for (const file of files) expect(readFileSync(file, 'utf8'), relative(WORLD_DIR, file)).not.toMatch(APP_IMPORT)
  })

  it('the core does not import an engine\'s themes (it only passes the theme id along)', () => {
    const core = filesUnder(WORLD_DIR).filter((f) => {
      const rel = relative(WORLD_DIR, f)
      return isSource(f) && !isTest(f) && !/^(engines|testing)[\\/]/.test(rel)
    })
    for (const file of core) {
      expect(readFileSync(file, 'utf8'), relative(WORLD_DIR, file)).not.toMatch(ENGINE_THEME_IMPORT)
    }
  })

  it('engines do not import each other', () => {
    const dir = join(WORLD_DIR, 'engines')
    for (const engine of readdirSync(dir).filter((n) => statSync(join(dir, n)).isDirectory())) {
      const files = filesUnder(join(dir, engine)).filter((f) => isSource(f) && !/\.test\.tsx?$/.test(f))
      for (const file of files) {
        const text = readFileSync(file, 'utf8')
        for (const other of readdirSync(dir).filter((n) => n !== engine && statSync(join(dir, n)).isDirectory())) {
          expect(text, `${relative(WORLD_DIR, file)} -> ${other}`).not.toMatch(new RegExp(`['"][^'"]*/${other}(/[^'"]*)?['"]`))
        }
      }
    }
  })
})
