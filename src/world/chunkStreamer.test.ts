import { Group, Mesh, MeshLambertMaterial } from 'three'
import { describe, expect, it } from 'vitest'
import { chunkRange, wantedChunks } from './chunks'
import { buildChunkObject, ChunkStreamer } from './chunkStreamer'
import { createDisposalLedger } from './disposalLedger.test-util'
import type { MaterialSpec } from './engines/retro90s/chunkMeshes'
import { EMPTY_MESH, type MeshArrays } from './meshArrays'
import { buildRoadPath, type RoadPath } from './roadPath'
import type { Theme } from './theme'
import { RETRO_MATERIALS } from './engines/retro90s/chunkMeshes'
import { WorldMaterials } from './worldMaterials'

const range = (n: number) => Array.from({ length: n }, (_, i) => i)
function straight(lengthM: number): RoadPath {
  const n = Math.ceil(lengthM / 10)
  const spacing = lengthM / n
  return buildRoadPath({ lengthM, spacingM: spacing, points: range(n + 1).map((i) => ({ x: 0, y: 0, z: -spacing * i })) })
}

const tri: MeshArrays = {
  positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 0, 1]),
  normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
  indices: new Uint32Array([0, 1, 2]),
}
const ranges: number[][] = []
const stubSpecs: Record<string, MaterialSpec> = {
  a: { color: 0xffffff, vertexColors: true },
  b: { color: 0x123456, polygonOffset: { factor: -1, units: -1 } },
}
// two strips become two non-empty layers (road, ground); everything else is empty and skipped
const stubTheme: Theme = {
  id: 'stub',
  palette: { sky: 0, fog: 0, water: 0, ground: 0, promenade: 0, road: 0, markings: 0, buildings: [0] },
  fogNear: 1,
  fogFar: 2,
  buildLayout(path, index) {
    ranges.push([index, path.lengthM])
    const { from, to } = chunkRange(index, path.lengthM)
    return {
      index, fromM: from, toM: to, dashes: false, buildings: [], waterSide: 1,
      strips: [
        { kind: 'road', innerM: -3.5, outerM: 3.5, dyM: 0 },
        { kind: 'ground', innerM: 3.5, outerM: 20, dyM: 0 },
      ],
    }
  },
}

function setup(lengthM = 4000) {
  const parent = new Group()
  const materials = new WorldMaterials(RETRO_MATERIALS)
  const streamer = new ChunkStreamer(parent, straight(lengthM), stubTheme, 1, materials)
  const ledger = createDisposalLedger()
  const update = (d: number, max?: number) => {
    streamer.update(d, max)
    ledger.observe(parent)
  }
  return { parent, materials, streamer, ledger, update }
}

describe('ChunkStreamer', () => {
  it('builds the first window', () => {
    const { parent, streamer, update } = setup()
    update(0)
    expect(streamer.liveChunks).toEqual([0, 1, 2, 3])
    expect(streamer.stats.built).toBe(4)
    expect(parent.children).toHaveLength(4)
    for (const c of parent.children) expect(c.children).toHaveLength(2)
  })

  it('rides the whole route with bounded chunks and exact accounting', () => {
    const { streamer, ledger, update } = setup()
    for (let d = 0; d <= 4000; d += 5) {
      update(d)
      const w = wantedChunks(d, 4000)
      for (const i of streamer.liveChunks) {
        expect(i).toBeGreaterThanOrEqual(w.first - 1)
        expect(i).toBeLessThanOrEqual(w.last + 1)
      }
      expect(streamer.liveChunks.length).toBeLessThanOrEqual(7)
    }
    const s = streamer.stats
    expect(s.built).toBe(20)
    expect(s.built).toBe(s.disposed + s.live)
    expect(ledger.geometriesSeen).toBe(2 * s.built)
    expect(ledger.geometriesDisposed()).toBe(2 * s.disposed)
    expect(ledger.geometryDisposeEvents()).toBe(2 * s.disposed)
    expect(ledger.undisposedGeometries()).toBe(2 * s.live)
  })

  it('dispose() frees geometry but leaves shared materials to their owner', () => {
    const { parent, materials, streamer, ledger, update } = setup()
    update(0)
    update(1000)
    streamer.dispose()
    expect(streamer.liveChunks).toEqual([])
    expect(parent.children).toHaveLength(0)
    expect(ledger.undisposedGeometries()).toBe(0)
    expect(ledger.geometryDisposeEvents()).toBe(ledger.geometriesSeen)
    expect(ledger.materialDisposeEvents()).toBe(0)
    materials.dispose()
    expect(ledger.materialDisposeEvents()).toBe(ledger.materialsSeen)
    materials.dispose()
    expect(ledger.materialDisposeEvents()).toBe(ledger.materialsSeen)
  })

  it('limits builds per call, nearest first', () => {
    const { streamer, update } = setup()
    update(0, 1)
    expect(streamer.liveChunks).toEqual([0])
    update(0, 1)
    expect(streamer.liveChunks).toEqual([0, 1])
    update(0, 1)
    expect(streamer.liveChunks).toEqual([0, 1, 2])
    update(0, 1)
    expect(streamer.liveChunks).toEqual([0, 1, 2, 3])
    update(0, 1)
    expect(streamer.stats.built).toBe(4)
  })

  it('handles jumping back', () => {
    const { streamer, update } = setup()
    update(3900)
    update(0)
    expect(streamer.liveChunks).toEqual([0, 1, 2, 3])
    const s = streamer.stats
    expect(s.built).toBe(s.disposed + s.live)
  })

  it('does not thrash at a boundary', () => {
    const { streamer, update } = setup()
    update(399)
    for (let i = 0; i < 100; i++) update(i % 2 === 0 ? 401 : 399)
    expect(streamer.stats.built).toBe(6)
    expect(streamer.stats.disposed).toBe(0)
  })

  it('builds one chunk for a 100 m route wherever the rider is', () => {
    ranges.length = 0
    const { streamer, update } = setup(100)
    for (const d of [-5, NaN, 1e9, 50]) update(d)
    expect(streamer.liveChunks).toEqual([0])
    expect(streamer.stats.built).toBe(1)
    expect(ranges).toEqual([[0, 100]])
  })
})

describe('WorldMaterials / buildChunkObject', () => {
  it('copies the specs', () => {
    const m = new WorldMaterials(stubSpecs)
    const a = m.get('a') as MeshLambertMaterial
    expect(a.color.getHex()).toBe(0xffffff)
    expect(a.vertexColors).toBe(true)
    expect(a.polygonOffset).toBe(false)
    const b = m.get('b') as MeshLambertMaterial
    expect(b.polygonOffset).toBe(true)
    expect(b.polygonOffsetFactor).toBe(-1)
    expect(b.polygonOffsetUnits).toBe(-1)
    expect(() => m.get('unknown')).toThrow()
    m.dispose()
  })

  it('skips empty layers and shares materials', () => {
    const m = new WorldMaterials(stubSpecs)
    const g = buildChunkObject([{ key: 'a', mesh: EMPTY_MESH }, { key: 'b', mesh: tri }], m)
    expect(g.children).toHaveLength(1)
    const mesh = g.children[0] as Mesh
    expect(mesh.name).toBe('b')
    expect(mesh.material).toBe(m.get('b'))
    mesh.geometry.dispose()
    m.dispose()
  })
})
