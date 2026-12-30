import { describe, expect, it } from 'vitest'
import { chunkNeighbours } from './chunkNeighbours'
import { chunkCount } from './chunks'
import { buildRoadPath } from './roadPath'
import { range, src, type P } from './testPaths.test-util'

const leg = range(200).map((i) => ({ x: 0, y: 0, z: -10 * i }))

describe('chunkNeighbours', () => {
  it('the far leg of an out-and-back is one, near or almost touching; a straight road has none', () => {
    for (const gapM of [5, 40]) {
      const back = range(200).map((i) => ({ x: gapM, y: 0, z: -1990 + 10 * i }))
      const path = buildRoadPath(src([...leg, ...back]))
      const last = chunkCount(path.lengthM) - 1
      expect(chunkNeighbours(path)[0], `${gapM} m apart`).toContain(last)
      expect(chunkNeighbours(path)[last], `${gapM} m apart`).toContain(0)
    }
    expect(chunkNeighbours(buildRoadPath(src(leg))).flat()).toEqual([])
  })

  it('a street that crosses the road is left out: its pavement would lie on the road', () => {
    // 2 km north, 500 m east, 1 km back south, then west across the first leg
    const pts: P[] = [...leg]
    for (let i = 0; i < 50; i++) pts.push({ x: 10 * i, y: 0, z: -2000 })
    for (let i = 0; i < 100; i++) pts.push({ x: 500, y: 0, z: -2000 + 10 * i })
    const crossing = pts.length + 50
    for (let i = 0; i <= 100; i++) pts.push({ x: 500 - 10 * i, y: 0, z: -1000 })
    const near = chunkNeighbours(buildRoadPath(src(pts)))
    const crossingChunk = Math.floor(crossing / 20)
    for (const c of [3, 4, 5, 6]) expect(near[c]).not.toContain(crossingChunk)
  })

  it('stays quick on a 100 km route that is ridden twice', () => {
    const pts = range(10_000).map((i) => ({ x: i < 5000 ? 200 * Math.sin(i / 60) : 200 * Math.sin((9999 - i) / 60) + 12, y: 0, z: -10 * (i < 5000 ? i : 9999 - i) }))
    const path = buildRoadPath(src(pts))
    const t = performance.now()
    chunkNeighbours(path)
    expect(performance.now() - t).toBeLessThan(3000)
  })
})
