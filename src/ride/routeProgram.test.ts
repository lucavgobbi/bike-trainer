import { describe, expect, it, vi } from 'vitest'
import type { TrainerDevice } from '../devices/types'
import { buildRoute } from '../route/profile'
import { DEFAULT_SETTINGS } from '../storage/settings'
import type { ProgramTick } from './program'
import type { RideState } from './rideEngine'
import { RouteProgram } from './routeProgram'

const road = buildRoute('r', Array.from({ length: 6 }, (_, i) => ({ lat: i * 0.0009, lon: 0, eleM: 100 })))

const state = (o: Partial<RideState> = {}): RideState => ({
  distanceM: 0, elapsedS: 0, speedMs: 0, gradePct: 0, eleM: 0, lat: 0, lon: 0, finished: false, ...o,
})

function fakeTrainer() {
  const grades: number[] = []
  const fake = {
    status: 'connected',
    setSimulation: vi.fn<(g: number) => Promise<void>>((g) => {
      grades.push(g)
      return Promise.resolve()
    }),
  }
  return { grades, trainer: fake as unknown as TrainerDevice }
}

const tick = (trainer: TrainerDevice | null, nowMs: number, s: RideState, difficulty = 100): ProgramTick => ({
  nowMs,
  dtS: 0.25,
  state: s,
  trainer,
  trainerPowerW: null,
  settings: { ...DEFAULT_SETTINGS, trainerDifficultyPct: difficulty },
})

describe('RouteProgram', () => {
  it('is a plain SIM program on the given road', () => {
    const p = new RouteProgram(road)
    expect(p.mode).toBe('route')
    expect(p.road).toBe(road)
    expect(p.holdAtEnd).toBe(false)
    expect(p.snapshotPart()).toEqual({ mode: 'route', trainerGradePct: null, hasTrainer: false })
  })

  it('sends a 0% baseline, then the route grade × difficulty', async () => {
    const { grades, trainer } = fakeTrainer()
    const p = new RouteProgram(road)
    await p.start(tick(trainer, 0, state()))
    expect(grades).toEqual([0])
    p.tick(tick(trainer, 1000, state({ gradePct: 2 }), 50))
    await Promise.resolve()
    await Promise.resolve()
    expect(grades).toEqual([0, 1])
    expect(p.snapshotPart()).toEqual({ mode: 'route', trainerGradePct: 1, hasTrainer: true })
  })

  it('releases to 0% on pause and on release', async () => {
    const { grades, trainer } = fakeTrainer()
    const p = new RouteProgram(road)
    await p.start(tick(trainer, 0, state()))
    await p.pause()
    await p.release()
    expect(grades).toEqual([0, 0, 0])
  })

  it('finishes with the engine state and never touches ERG', async () => {
    const p = new RouteProgram(road)
    expect(p.finished(state())).toBe(false)
    expect(p.finished(state({ finished: true }))).toBe(true)
    await p.pause() // no trainer: nothing to release
    await p.release()
  })
})
