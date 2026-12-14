import type { RideSnapshot } from '../ride/rideSession'
import type { RideMeta, RideSample } from './types'

export interface RecorderInput {
  nowMs: number
  snapshot: RideSnapshot
  cadenceRpm: number | null
  hrBpm: number | null
}

/** Turns published ride snapshots into one sample per riding second, timer events and laps. */
export class Recorder {
  readonly meta: RideMeta
  private readonly all: RideSample[] = []
  private handed = 0
  private lastSecond = -1
  private paused = false
  private stepIndex: number | null = null
  private started = false

  constructor(meta: Omit<RideMeta, 'status' | 'laps' | 'events' | 'endT'>) {
    this.meta = { ...meta, status: 'recording', laps: [], events: [{ t: meta.startT, kind: 'start' }], endT: null }
  }

  get samples(): readonly RideSample[] {
    return this.all
  }

  observe({ nowMs, snapshot, cadenceRpm, hrBpm }: RecorderInput): void {
    if (this.meta.status === 'finished') return
    const { status } = snapshot
    if (status === 'paused') {
      if (!this.paused) {
        this.paused = true
        this.meta.events.push({ t: nowMs, kind: 'stop' })
      }
      return
    }
    if (status !== 'riding') return
    if (this.paused) {
      this.paused = false
      this.meta.events.push({ t: nowMs, kind: 'start' })
    }
    this.trackLap(nowMs, snapshot)
    const second = Math.floor(snapshot.elapsedS)
    if (second <= this.lastSecond || second < 1) return
    this.lastSecond = second
    const route = snapshot.mode === 'route'
    this.all.push({
      t: nowMs,
      elapsedS: second,
      powerW: snapshot.powerW,
      cadenceRpm,
      hrBpm,
      speedMs: snapshot.speedMs,
      distanceM: snapshot.distanceM,
      eleM: route ? snapshot.eleM : null,
      lat: route ? snapshot.lat : null,
      lon: route ? snapshot.lon : null,
    })
  }

  private trackLap(nowMs: number, snapshot: RideSnapshot): void {
    const { laps } = this.meta
    if (snapshot.mode === 'route') {
      if (!this.started) laps.push({ startIndex: 0, startT: nowMs, label: 'Ride' })
      this.started = true
      return
    }
    const step = snapshot.workout?.step
    if (!step || step.index === this.stepIndex) return
    this.stepIndex = step.index
    this.started = true
    const lap = { startIndex: this.all.length, startT: nowMs, label: step.label }
    // A lap that never got a sample is replaced rather than left empty.
    if (laps.at(-1)?.startIndex === lap.startIndex) laps[laps.length - 1] = lap
    else laps.push(lap)
  }

  finish(nowMs: number): void {
    if (this.meta.status === 'finished') return
    this.meta.status = 'finished'
    this.meta.endT = nowMs
    this.meta.distanceM = this.all.at(-1)?.distanceM ?? 0
  }

  /** Samples not yet handed to storage; returns them and marks them handed over. */
  drain(): RideSample[] {
    const out = this.all.slice(this.handed)
    this.handed = this.all.length
    return out
  }
}
