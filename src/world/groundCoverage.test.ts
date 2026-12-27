import { describe, expect, it } from 'vitest'
import { chunkCount, chunkRange, wantedChunks } from './chunks'
import { buildStrip, type MeshArrays } from './meshArrays'
import { buildRoadPath, roadAt, type RoadPath, type RoadSource } from './roadPath'
import { outAndBack, range, src, type P } from './testPaths.test-util'

const SAMPLE_STEP_M = 5

function groundMeshes(path: RoadPath): MeshArrays[][] {
  return range(chunkCount(path.lengthM)).map((i) => {
    const { from, to } = chunkRange(i, path.lengthM)
    return [
      buildStrip(path, from, to, { innerM: 3.5, outerM: 500, dyM: -0.05 }),
      buildStrip(path, from, to, { innerM: -500, outerM: -3.5, dyM: -0.05 }),
    ]
  })
}

/** How many rider positions (every 5 m) have a live ground triangle over the centre line that is higher than the road. */
function groundAboveRoad(path: RoadPath): number {
  const chunks = groundMeshes(path)
  let count = 0
  for (let d = 0; d <= path.lengthM; d += SAMPLE_STEP_M) {
    const rider = roadAt(path, d)
    const w = wantedChunks(d, path.lengthM)
    let above = false
    for (let c = w.first; c <= w.last && !above; c++) {
      for (const m of chunks[c]) {
        for (let t = 0; t < m.indices.length && !above; t += 3) {
          const [a, b, v] = [m.indices[t] * 3, m.indices[t + 1] * 3, m.indices[t + 2] * 3]
          const [ax, az, bx, bz, vx, vz] = [
            m.positions[a], m.positions[a + 2], m.positions[b], m.positions[b + 2], m.positions[v], m.positions[v + 2],
          ]
          const det = (bz - vz) * (ax - vx) + (vx - bx) * (az - vz)
          if (Math.abs(det) < 1e-12) continue
          const l1 = ((bz - vz) * (rider.x - vx) + (vx - bx) * (rider.z - vz)) / det
          const l2 = ((vz - az) * (rider.x - vx) + (ax - vx) * (rider.z - vz)) / det
          const l3 = 1 - l1 - l2
          if (l1 < -1e-9 || l2 < -1e-9 || l3 < -1e-9) continue
          const y = l1 * m.positions[a + 1] + l2 * m.positions[b + 1] + l3 * m.positions[v + 1]
          if (y > rider.y + 1e-6) above = true
        }
      }
    }
    if (above) count++
  }
  return count
}

function withFullReach(path: RoadPath): RoadPath {
  return { ...path, nodes: path.nodes.map((n) => Object.assign({}, n, { reachRightM: 500, reachLeftM: 500 })) }
}

/** The return leg runs 1.5 m higher than the way out. */
function raisedReturn(): RoadSource {
  const s = outAndBack()
  return { ...s, points: s.points.map((p, i) => ({ x: p.x, y: i > 50 ? 1.5 : 0, z: p.z })) }
}

/** 150 m square, then back up the first side and 60 m along a line 6 m beside the start, 1.5 m lower. */
function closingLoop(): RoadSource {
  const pts: P[] = []
  for (let i = 0; i < 15; i++) pts.push({ x: 10 * i, y: 0, z: 0 })
  for (let i = 0; i < 15; i++) pts.push({ x: 150, y: 0, z: 10 * i })
  for (let i = 0; i < 15; i++) pts.push({ x: 150 - 10 * i, y: 0, z: 150 })
  for (let i = 0; i < 15; i++) pts.push({ x: 0, y: (-1.5 * i) / 14, z: 150 - 10 * i })
  for (let i = 0; i <= 6; i++) pts.push({ x: 10 * i, y: -1.5, z: 6 })
  return src(pts)
}

/** 200 m east, a 60 m link south dropping 2 m, then 200 m back west along a street 60 m from the first. */
function parallelStreets(): RoadSource {
  const pts: P[] = []
  for (let i = 0; i < 20; i++) pts.push({ x: 10 * i, y: 0, z: 0 })
  for (let i = 0; i < 6; i++) pts.push({ x: 200, y: (-2 * i) / 5, z: 10 * i })
  for (let i = 1; i <= 20; i++) pts.push({ x: 200 - 10 * i, y: -2, z: 60 })
  return src(pts)
}

describe('ground never lies above the rider\'s road', () => {
  it('control: out-and-back with reach forced to 500 shows the bug', () => {
    const n = groundAboveRoad(withFullReach(buildRoadPath(raisedReturn())))
    console.log(`control out-and-back (reach 500): ${n} samples`)
    expect(n).toBeGreaterThan(0)
  })

  it('out-and-back, return leg 1.5 m higher', () => {
    const n = groundAboveRoad(buildRoadPath(raisedReturn()))
    console.log(`out-and-back: ${n} samples`)
    expect(n).toBe(0)
  })

  it('two parallel streets 60 m apart joined by a link, the second 2 m lower', () => {
    const path = buildRoadPath(parallelStreets())
    const control = groundAboveRoad(withFullReach(path))
    const n = groundAboveRoad(path)
    console.log(`parallel streets: ${n} samples (control, reach 500: ${control})`)
    expect(control).toBeGreaterThan(0)
    expect(n).toBe(0)
  })

  it('loop whose end runs 6 m beside its start', () => {
    const path = buildRoadPath(closingLoop())
    const control = groundAboveRoad(withFullReach(path))
    const n = groundAboveRoad(path)
    console.log(`closing loop: ${n} samples (control, reach 500: ${control})`)
    expect(control).toBeGreaterThan(0)
    expect(n).toBe(0)
  })
})
