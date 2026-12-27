import type { RoadSource } from './roadPath'

export type P = { x: number; y: number; z: number }
export const range = (n: number) => Array.from({ length: n }, (_, i) => i)

export function src(points: P[], spacingM = 10): RoadSource {
  return { lengthM: (points.length - 1) * spacingM, spacingM, points }
}

/** 500 m north at x=0, a 40 m-diameter semicircle, 500 m south at x=40. */
export function outAndBack(): RoadSource {
  const pts: P[] = range(51).map((i) => ({ x: 0, y: 0, z: -10 * i }))
  for (let k = 1; k < 6; k++) {
    const a = (Math.PI * k) / 6
    pts.push({ x: 20 - 20 * Math.cos(a), y: 0, z: -500 - 20 * Math.sin(a) })
  }
  for (let i = 0; i <= 50; i++) pts.push({ x: 40, y: 0, z: -500 + 10 * i })
  return src(pts)
}

/** 300 m east to the vertex (300, 0), rounded with a ~15 m radius, then 300 m north; `descendM` drops over the part after the corner. */
export function lTurn(descendM = 0): RoadSource {
  const pts: P[] = range(29).map((i) => ({ x: 10 * i, y: 0, z: 0 }))
  for (let k = 1; k < 5; k++) {
    const a = (Math.PI / 2) * (k / 5)
    pts.push({ x: 285 + 15 * Math.sin(a), y: 0, z: -15 + 15 * Math.cos(a) })
  }
  for (let i = 0; i <= 30; i++) pts.push({ x: 300, y: -(descendM * i) / 30, z: -15 - 10 * i })
  return src(pts)
}
