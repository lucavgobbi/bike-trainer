import type { Route } from '../route/types'

/** Hand-made route with evenly spaced samples (grade left at 0). */
export function makeRoute(eles: number[], lengthM: number): Route {
  const n = eles.length
  return {
    name: 't',
    lengthM,
    spacingM: lengthM / (n - 1),
    samples: eles.map((eleM, i) => ({ distanceM: (i * lengthM) / (n - 1), lat: 0, lon: 0, eleM, gradePct: 0 })),
    ascentM: 0,
    descentM: 0,
    minEleM: Math.min(...eles),
    maxEleM: Math.max(...eles),
    hasElevation: true,
  }
}
