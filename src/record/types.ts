export interface RideSample {
  /** Epoch ms. */
  t: number
  elapsedS: number
  powerW: number | null
  cadenceRpm: number | null
  hrBpm: number | null
  speedMs: number
  distanceM: number
  eleM: number | null
  lat: number | null
  lon: number | null
}

export interface RideLap {
  startIndex: number
  startT: number
  label: string
}

export interface TimerEvent {
  t: number
  kind: 'start' | 'stop'
}

export interface RideMeta {
  id: string
  name: string
  mode: 'route' | 'workout'
  startT: number
  status: 'recording' | 'finished'
  laps: RideLap[]
  events: TimerEvent[]
  endT: number | null
  /** Distance at the end of the ride; set when it finishes so the Rides list needn't load every sample. */
  distanceM?: number
}
