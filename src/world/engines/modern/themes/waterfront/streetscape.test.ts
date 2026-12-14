import { describe, expect, it } from 'vitest'
import { demoRoutePoints } from '../../../../../route/demo'
import { buildRoute } from '../../../../../route/profile'
import { clampLateral, ROAD_HALF_WIDTH_M } from '../../../../meshArrays'
import { buildRoadPath, roadAt, roadSourceFromRoute } from '../../../../roadPath'
import { waterfrontLayout } from '../../../../themes/waterfrontLayout'
import { extrasForChunk, LAMP_SPACING_M, type ExtraKind } from './extras'
import { patchBobShader } from './bobShader'
import { crosswalkDistances, crosswalkMesh, CROSSWALK_LENGTH_M, Slots } from './streetscape'
import { BOAT_OFFSET_M } from './waterlife'

const path = buildRoadPath(roadSourceFromRoute(buildRoute('d', demoRoutePoints())))
const KINDS: ExtraKind[] = ['kerbs', 'lamps', 'trees', 'railing', 'furniture', 'rocks', 'boats']
const seeds = [3, 4, 5, 6]
const chunkCount = Math.min(10, Math.floor(path.lengthM / 200))
const cases = seeds.flatMap((seed) =>
  Array.from({ length: chunkCount }, (_, i) => {
    const layout = waterfrontLayout(path, i, seed)
    return { seed, layout, extras: extrasForChunk(path, layout, seed), edge: Math.max(...layout.strips.filter((s) => s.kind === 'promenade').flatMap((s) => [Math.abs(s.innerM), Math.abs(s.outerM)])) }
  }),
)

describe('Slots', () => {
  it('refuses overlapping stretches and keeps the margin', () => {
    const s = new Slots()
    expect(s.tryReserve(10, 1)).toBe(true)
    expect(s.tryReserve(12, 1)).toBe(false)
    expect(s.tryReserve(14, 1)).toBe(true)
  })
})

describe('street furniture, nature and water life', () => {
  it('is deterministic per seed and chunk, and the seed changes it', () => {
    const c = cases[2]
    expect(extrasForChunk(path, c.layout, c.seed)).toEqual(c.extras)
    const other = extrasForChunk(path, c.layout, c.seed + 2)
    expect(other.furniture.mesh.positions).not.toEqual(c.extras.furniture.mesh.positions)
    expect(other.boats.mesh.positions).not.toEqual(c.extras.boats.mesh.positions)
  })

  it('every kind appears somewhere, each as one mesh per chunk', () => {
    for (const kind of KINDS) expect(cases.reduce((n, c) => n + c.extras[kind].mesh.indices.length, 0), kind).toBeGreaterThan(0)
  })

  it('puts nothing on the road: every vertex of every kind is beyond the road edge', { timeout: 30_000 }, () => {
    for (const c of cases)
      for (const kind of KINDS) for (const lat of c.extras[kind].lateralM) expect(Math.abs(lat), kind).toBeGreaterThanOrEqual(ROAD_HALF_WIDTH_M - 1e-4)
  })

  it('boats, buoys, gulls and rocks are on the water side and beyond the quay wall', { timeout: 30_000 }, () => {
    for (const c of cases) {
      for (const kind of ['boats', 'rocks'] as const) {
        for (const lat of c.extras[kind].lateralM) {
          expect(Math.sign(lat), kind).toBe(c.layout.waterSide)
          expect(Math.abs(lat), kind).toBeGreaterThan(c.edge)
        }
      }
      for (const lat of c.extras.rocks.lateralM) expect(Math.abs(lat)).toBeLessThan(c.edge + BOAT_OFFSET_M - 1) // clear of the boats
    }
  })

  it('boat parts carry a bob phase and amplitude per vertex', () => {
    for (const c of cases) {
      const m = c.extras.boats.mesh
      if (!m.indices.length) continue
      expect(m.facade!.length).toBe((m.positions.length / 3) * 2)
    }
  })

  it('keeps street furniture off the zebra crossings and the lamps', { timeout: 30_000 }, () => {
    let checked = 0
    for (const c of cases) {
      for (const d of crosswalkDistances(path, c.layout, c.seed)) {
        const n = roadAt(path, d)
        const s = Math.sin(n.headingRad)
        const co = Math.cos(n.headingRad)
        for (const kind of ['furniture', 'trees'] as const) {
          const p = c.extras[kind].mesh.positions
          for (let i = 0; i < p.length; i += 3) {
            const along = (p[i] - n.x) * s - (p[i + 2] - n.z) * co
            expect(along > -0.8 && along < CROSSWALK_LENGTH_M + 0.8, `${kind} on a crossing`).toBe(false)
            checked++
          }
        }
      }
    }
    expect(checked).toBeGreaterThan(0)
    // lamps: nothing but the lamp itself within a metre of a lamp post's road position, on the same side
    for (const c of cases) {
      const p = c.extras.furniture.mesh.positions
      for (let k = Math.ceil(c.layout.fromM / LAMP_SPACING_M); k * LAMP_SPACING_M < c.layout.toM; k++) {
        const n = roadAt(path, k * LAMP_SPACING_M)
        const lx = n.x + Math.cos(n.headingRad) * c.layout.waterSide * 5
        const lz = n.z + Math.sin(n.headingRad) * c.layout.waterSide * 5
        for (let i = 0; i < p.length; i += 3) expect(Math.hypot(p[i] - lx, p[i + 2] - lz)).toBeGreaterThan(0.6)
      }
    }
  })

  it('on a tight bend nothing is placed where the strips would fold over (inside offsets stay within 0.8 / curvature)', () => {
    const N = 24
    const R = 15
    const points = Array.from({ length: N + 1 }, (_, i) => ({ x: R * Math.sin((i / N) * 2 * Math.PI), y: 0, z: -R * (1 - Math.cos((i / N) * 2 * Math.PI)) }))
    const circle = buildRoadPath({ lengthM: 2 * Math.PI * R, spacingM: (2 * Math.PI * R) / N, points })
    for (const seed of [1, 2, 3, 4]) {
      const layout = waterfrontLayout(circle, 0, seed)
      const extras = extrasForChunk(circle, layout, seed)
      for (const kind of ['furniture', 'boats', 'rocks', 'trees'] as const) {
        const part = extras[kind]
        for (let i = 0; i < part.lateralM.length; i++) {
          const x = part.mesh.positions[i * 3]
          const z = part.mesh.positions[i * 3 + 2]
          // the nearest node (props are small next to the radius): its clamp must leave the offset alone, give or take the prop's size
          let best = circle.nodes[0]
          for (const n of circle.nodes) if (Math.hypot(n.x - x, n.z - z) < Math.hypot(best.x - x, best.z - z)) best = n
          const lat = (x - best.x) * Math.cos(best.headingRad) + (z - best.z) * Math.sin(best.headingRad)
          expect(Math.abs(clampLateral(lat, best.curvature) - lat), kind).toBeLessThan(2.5)
        }
      }
    }
  })
})

describe('zebra crossings', () => {
  it('are deterministic, on near-straight road, inside their chunk', () => {
    let total = 0
    for (const c of cases) {
      const a = crosswalkDistances(path, c.layout, c.seed)
      expect(crosswalkDistances(path, c.layout, c.seed)).toEqual(a)
      for (const d of a) {
        total++
        expect(d).toBeGreaterThanOrEqual(c.layout.fromM)
        expect(d + CROSSWALK_LENGTH_M).toBeLessThanOrEqual(c.layout.toM)
        expect(Math.abs(roadAt(path, d).curvature)).toBeLessThan(0.004)
      }
    }
    expect(total).toBeGreaterThan(0)
  })

  it('are painted flush on the road surface, inside its width, with UVs like the dashes', () => {
    const d = cases.flatMap((c) => crosswalkDistances(path, c.layout, c.seed))[0]
    const m = crosswalkMesh(path, [d])
    expect(m.uvs).toBeDefined()
    for (let i = 0; i < m.positions.length / 3; i++) {
      const n = roadAt(path, d + 1.5)
      const lat = (m.positions[i * 3] - n.x) * Math.cos(n.headingRad) + (m.positions[i * 3 + 2] - n.z) * Math.sin(n.headingRad)
      expect(Math.abs(lat)).toBeLessThanOrEqual(ROAD_HALF_WIDTH_M)
      expect(m.positions[i * 3 + 1] - roadAt(path, d + 1.5).y).toBeCloseTo(0.03, 1)
    }
  })
})

describe('bob shader', () => {
  it('shares the live time uniform, so a frame only writes a number', () => {
    const time = { value: 0 }
    const shader = { uniforms: {} as Record<string, { value: unknown }>, vertexShader: '#include <common>\n#include <begin_vertex>' }
    patchBobShader(time)(shader)
    expect(shader.uniforms.timeS).toBe(time)
    expect(shader.vertexShader).toContain('attribute vec2 aBob')
    expect(shader.vertexShader).toContain('transformed.y +=')
    time.value = 5
    expect(shader.uniforms.timeS.value).toBe(5)
  })
})
