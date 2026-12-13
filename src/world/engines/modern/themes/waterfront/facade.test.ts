import { describe, expect, it } from 'vitest'
import { demoRoutePoints } from '../../../../../route/demo'
import { buildRoute } from '../../../../../route/profile'
import { buildRoadPath, roadSourceFromRoute } from '../../../../roadPath'
import { waterfrontLayout } from '../../../../themes/waterfrontLayout'
import { buildingDetailMesh } from './buildingDetail'
import { facadeVariant, withFacade } from './facade'
import { patchFacadeShader } from './facadeShader'
import { FACADE_STYLES } from '../../textures'

const path = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
const placements = [0, 1, 2, 3].flatMap((i) => waterfrontLayout(path, i, 11).buildings)

describe('facadeVariant', () => {
  it('is deterministic, independent of list order, and uses every style over a few chunks', () => {
    const a = placements.map((p) => facadeVariant(11, p))
    expect(placements.map((p) => facadeVariant(11, p))).toEqual(a)
    expect([...placements].reverse().map((p) => facadeVariant(11, p))).toEqual([...a].reverse())
    expect(new Set(a.map((v) => v.style))).toEqual(new Set(Array.from({ length: FACADE_STYLES }, (_, i) => i)))
    for (const v of a) expect(v.seed).toBeGreaterThanOrEqual(0)
    expect(placements.map((p) => facadeVariant(12, p))).not.toEqual(a)
  })

  it('stamps every vertex of every building part, roofs included', () => {
    const m = buildingDetailMesh(path, placements.slice(0, 3), 11)
    expect(m.facade!.length).toBe((m.positions.length / 3) * 2)
    const styles = new Set<number>()
    for (let i = 0; i < m.facade!.length; i += 2) styles.add(m.facade![i])
    expect(styles.size).toBeGreaterThan(0)
    const one = withFacade(m, { style: 2, seed: 0.5 })
    expect(Array.from(one.facade!.slice(0, 4))).toEqual([2, 0.5, 2, 0.5])
  })
})

describe('patchFacadeShader', () => {
  it('declares the attribute, replaces the map chunk and leaves nothing of it behind', () => {
    const shader = {
      vertexShader: '#include <common>\n#include <begin_vertex>',
      fragmentShader: '#include <common>\n#include <map_fragment>',
    }
    patchFacadeShader(shader)
    expect(shader.vertexShader).toContain('attribute vec2 aFacade')
    expect(shader.vertexShader).toContain('vFacade = aFacade')
    expect(shader.fragmentShader).not.toContain('#include <map_fragment>')
    expect(shader.fragmentShader).toContain('textureGrad(map')
    expect(shader.fragmentShader).toContain('totalEmissiveRadiance +=')
  })
})
