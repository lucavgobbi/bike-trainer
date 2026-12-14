import { Decoder, Stream } from '@garmin/fitsdk'
import { describe, expect, it } from 'vitest'
import { encodeRideFit, fitFileName } from './fitExport'
import type { RideLap, RideMeta, RideSample, TimerEvent } from './types'

const START = Date.UTC(2026, 11, 14, 10, 0, 0)

function makeMeta(over: Partial<RideMeta> = {}): RideMeta {
  return {
    id: 'r1',
    name: 'Test ride',
    mode: 'route',
    startT: START,
    status: 'finished',
    laps: [{ startIndex: 0, startT: START, label: 'Ride' }],
    events: [{ t: START, kind: 'start' }],
    endT: START + 60_000,
    ...over,
  }
}

function makeSamples(n: number, over: (i: number) => Partial<RideSample> = () => ({}), offsetS = 0): RideSample[] {
  return Array.from({ length: n }, (_, i) => ({
    t: START + (offsetS + i + 1) * 1000,
    elapsedS: offsetS + i + 1,
    powerW: 200,
    cadenceRpm: 90,
    hrBpm: 140,
    speedMs: 8,
    distanceM: (i + 1) * 8,
    eleM: 100 + i,
    lat: 47.5 + i * 0.0001,
    lon: 8.25 + i * 0.0001,
    ...over(i),
  }))
}

type Loose = Record<string, unknown>

async function decode(bytes: Uint8Array) {
  const decoder = new Decoder(Stream.fromByteArray(Array.from(bytes)))
  const integrity = decoder.checkIntegrity()
  const { messages: raw, errors } = new Decoder(Stream.fromByteArray(Array.from(bytes))).read()
  const list = (mesgs: object[] | undefined) => (mesgs ?? []) as Loose[]
  const messages = {
    fileIdMesgs: list(raw.fileIdMesgs),
    recordMesgs: list(raw.recordMesgs),
    eventMesgs: list(raw.eventMesgs),
    lapMesgs: list(raw.lapMesgs),
    sessionMesgs: list(raw.sessionMesgs),
    activityMesgs: list(raw.activityMesgs),
  }
  return { integrity, messages, errors }
}

describe('encodeRideFit', () => {
  it('writes a valid route ride as virtual cycling with semicircle positions and one lap', async () => {
    const samples = makeSamples(60)
    const { integrity, messages, errors } = await decode(await encodeRideFit(makeMeta(), samples))
    expect(integrity).toBe(true)
    expect(errors).toEqual([])
    expect(messages.fileIdMesgs[0].type).toBe('activity')
    const session = messages.sessionMesgs[0]
    expect(session.sport).toBe('cycling')
    expect(session.subSport).toBe('virtualActivity')
    expect(messages.lapMesgs).toHaveLength(1)
    expect(messages.activityMesgs).toHaveLength(1)
    const records = messages.recordMesgs
    expect(records).toHaveLength(60)
    const deg = (sc: number) => (sc * 180) / 2 ** 31
    expect(Math.abs(deg(Number(records[10].positionLat)) - samples[10].lat!)).toBeLessThan(1e-6)
    expect(Math.abs(deg(Number(records[10].positionLong)) - samples[10].lon!)).toBeLessThan(1e-6)
    expect(records[0].power).toBe(200)
    expect(session.avgPower).toBe(200)
  })

  it('writes a workout ride as indoor cycling, without positions, one lap per step ridden', async () => {
    const laps: RideLap[] = [
      { startIndex: 0, startT: START, label: 'Warm up' },
      { startIndex: 20, startT: START + 20_000, label: 'Hard' },
      { startIndex: 25, startT: START + 25_000, label: 'Cool down' },
    ]
    const meta = makeMeta({ mode: 'workout', laps, endT: START + 60_000 })
    const samples = makeSamples(60, () => ({ lat: null, lon: null, eleM: null }))
    const { messages } = await decode(await encodeRideFit(meta, samples))
    expect(messages.sessionMesgs[0].subSport).toBe('indoorCycling')
    expect(messages.recordMesgs[0].positionLat).toBeUndefined()
    expect(messages.sessionMesgs[0].startPositionLat).toBeUndefined()
    expect(messages.lapMesgs).toHaveLength(3)
    // The skipped step's lap is short, and laps add up to the session.
    expect(messages.lapMesgs.map((l) => l.totalTimerTime)).toEqual([20, 5, 35])
    const lapDistance = messages.lapMesgs.reduce((sum, l) => sum + Number(l.totalDistance), 0)
    expect(lapDistance).toBeCloseTo(Number(messages.sessionMesgs[0].totalDistance), 3)
  })

  it('writes stop and start events around pauses and keeps timer time under elapsed time', async () => {
    const events: TimerEvent[] = [
      { t: START, kind: 'start' },
      { t: START + 20_500, kind: 'stop' },
      { t: START + 30_000, kind: 'start' },
      { t: START + 50_500, kind: 'stop' },
      { t: START + 60_000, kind: 'start' },
    ]
    const samples = [...makeSamples(20), ...makeSamples(20, () => ({}), 30), ...makeSamples(10, () => ({}), 60)]
    const meta = makeMeta({ events, endT: START + 70_000 })
    const { messages } = await decode(await encodeRideFit(meta, samples))
    const timer = messages.eventMesgs.filter((e) => e.event === 'timer')
    expect(timer.filter((e) => e.eventType === 'stopAll')).toHaveLength(3)
    expect(timer.filter((e) => e.eventType === 'start')).toHaveLength(3)
    // The last timer event closes the timer at the last record.
    expect(timer.at(-1)?.eventType).toBe('stopAll')
    expect((timer[timer.length - 1].timestamp as Date).getTime()).toBe(START + 70_000)
    const session = messages.sessionMesgs[0]
    expect(session.totalElapsedTime).toBe(70)
    expect(session.totalTimerTime).toBe(50)
    expect(Number(session.totalTimerTime)).toBeLessThan(Number(session.totalElapsedTime))
    // No records inside the pauses.
    for (const r of messages.recordMesgs) {
      const s = (r.timestamp as Date).getTime() - START
      expect(s <= 20_000 || (s > 30_000 && s <= 50_000) || s > 60_000).toBe(true)
    }
  })

  it('does not add a second stop when the ride ended while stopped', async () => {
    const events: TimerEvent[] = [
      { t: START, kind: 'start' },
      { t: START + 20_500, kind: 'stop' },
    ]
    const { messages } = await decode(await encodeRideFit(makeMeta({ events, endT: START + 30_000 }), makeSamples(20)))
    const timer = messages.eventMesgs.filter((e) => e.event === 'timer')
    expect(timer.map((e) => e.eventType)).toEqual(['start', 'stopAll'])
  })

  it('writes the activity local timestamp as local wall-clock time encoded as UTC', async () => {
    const { messages } = await decode(await encodeRideFit(makeMeta(), makeSamples(60)))
    const end = new Date(START + 60_000)
    const expected = Date.UTC(end.getFullYear(), end.getMonth(), end.getDate(), end.getHours(), end.getMinutes(), end.getSeconds())
    const activity = messages.activityMesgs[0]
    const local = activity.localTimestamp as number
    expect(Date.UTC(1989, 11, 31) + local * 1000).toBe(expected)
    expect((activity.timestamp as Date).getTime() - (Date.UTC(1989, 11, 31) + local * 1000)).toBe(end.getTimezoneOffset() * 60_000)
  })

  it('leaves out power, heart rate and cadence for sensor gaps instead of writing zeros', async () => {
    const samples = makeSamples(60, (i) => (i >= 20 && i < 40 ? { powerW: null, hrBpm: null, cadenceRpm: null } : {}))
    const { messages } = await decode(await encodeRideFit(makeMeta(), samples))
    const records = messages.recordMesgs
    expect(records).toHaveLength(60)
    for (let i = 20; i < 40; i++) {
      expect(records[i].power).toBeUndefined()
      expect(records[i].heartRate).toBeUndefined()
      expect(records[i].cadence).toBeUndefined()
    }
    expect(records[19].power).toBe(200)
    expect(records[40].power).toBe(200)
    expect(messages.sessionMesgs[0].avgPower).toBe(200)
  })
})

describe('fitFileName', () => {
  const at = (name: string) => fitFileName(makeMeta({ name, startT: new Date(2026, 11, 3, 7, 5).getTime() }))

  it('uses the local date, time and a sanitised name', () => {
    expect(at('Alpe d’Huez  climb!')).toBe('2026-12-03-0705-Alpe-dHuez-climb.fit')
  })

  it('collapses repeated dashes and limits the name to 40 characters', () => {
    expect(at('a --- b')).toBe('2026-12-03-0705-a-b.fit')
    const long = fitFileName(makeMeta({ name: 'x'.repeat(60) }))
    expect(long.split('-').slice(4).join('-')).toBe(`${'x'.repeat(40)}.fit`)
  })

  it('falls back to "ride" when nothing is left', () => {
    expect(at('???')).toBe('2026-12-03-0705-ride.fit')
  })
})
