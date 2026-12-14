import type { RideMeta, RideSample } from '../record/types'

export const START = new Date(2026, 11, 14, 18, 30).getTime()

export const rideMeta = (over: Partial<RideMeta> = {}): RideMeta => ({
  id: 'r1',
  name: 'Lake loop',
  mode: 'route',
  startT: START,
  status: 'finished',
  laps: [{ startIndex: 0, startT: START, label: 'Ride' }],
  events: [{ t: START, kind: 'start' }],
  endT: START + 120_000,
  ...over,
})

export const rideSamples = (n: number, over: (i: number) => Partial<RideSample> = () => ({})): RideSample[] =>
  Array.from({ length: n }, (_, i) => ({
    t: START + (i + 1) * 1000,
    elapsedS: i + 1,
    powerW: 200,
    cadenceRpm: 90,
    hrBpm: 140,
    speedMs: 10,
    distanceM: (i + 1) * 10,
    eleM: 100 + i,
    lat: 47,
    lon: 8,
    ...over(i),
  }))
