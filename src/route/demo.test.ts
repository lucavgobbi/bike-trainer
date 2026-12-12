import { expect, it } from 'vitest'
import { demoRoutePoints } from './demo'
import { buildRoute } from './profile'

it('demo route is 4 km with an 8% climb and an −11% descent', () => {
  const r = buildRoute('d', demoRoutePoints())
  expect(Math.abs(r.lengthM - 4000)).toBeLessThan(40)
  expect(Math.abs(r.ascentM - 110)).toBeLessThan(15)
  const grades = r.samples.map((s) => s.gradePct)
  expect(Math.max(...grades)).toBeGreaterThan(7.5)
  expect(Math.max(...grades)).toBeLessThan(8.5)
  expect(Math.min(...grades)).toBeGreaterThan(-11.5)
  expect(Math.min(...grades)).toBeLessThan(-10.5)
})
