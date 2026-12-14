import type { ActivityMesg, EventMesg, FileIdMesg, LapMesg, RecordMesg, SessionMesg } from '@garmin/fitsdk'
import { computeTotals, lapTotals, type RideTotals } from './totals'
import type { RideMeta, RideSample } from './types'

const SEMICIRCLES_PER_DEGREE = 2 ** 31 / 180

const semicircles = (deg: number) => Math.round(deg * SEMICIRCLES_PER_DEGREE)
const p = (n: number) => String(n).padStart(2, '0')
const round = (v: number | null) => (v === null ? undefined : Math.round(v))

const FIT_EPOCH_MS = Date.UTC(1989, 11, 31)

/** Local wall-clock time of `d`, encoded as if it were UTC, in FIT seconds (the SDK only converts Dates for UTC fields). */
function fitLocalSeconds(d: Date): number {
  const asUtc = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds())
  return Math.round((asUtc - FIT_EPOCH_MS) / 1000)
}

/** Fields set to undefined are skipped by the encoder, so gaps never turn into zeros. */
function recordMesg(s: RideSample): RecordMesg {
  return {
    timestamp: new Date(s.t),
    positionLat: s.lat === null || s.lon === null ? undefined : semicircles(s.lat),
    positionLong: s.lat === null || s.lon === null ? undefined : semicircles(s.lon),
    altitude: s.eleM ?? undefined,
    heartRate: round(s.hrBpm),
    cadence: round(s.cadenceRpm),
    power: round(s.powerW),
    distance: s.distanceM,
    speed: s.speedMs,
  }
}

function summaryFields(totals: RideTotals) {
  return {
    totalElapsedTime: totals.elapsedS,
    totalTimerTime: totals.movingS,
    totalDistance: totals.distanceM,
    avgPower: round(totals.avgPowerW),
    maxPower: round(totals.maxPowerW),
    normalizedPower: round(totals.npW),
    avgHeartRate: round(totals.avgHrBpm),
    avgCadence: round(totals.avgCadenceRpm),
    totalAscent: round(totals.ascentM),
  }
}

/** Encodes a ride as a FIT activity file. The SDK is loaded on demand so it stays out of the main bundle. */
export async function encodeRideFit(meta: RideMeta, samples: readonly RideSample[]): Promise<Uint8Array> {
  const { Encoder, Profile } = await import('@garmin/fitsdk')
  const encoder = new Encoder()
  const num = Profile.MesgNum
  const route = meta.mode === 'route'
  const endT = meta.endT ?? samples.at(-1)?.t ?? meta.startT

  const fileId: FileIdMesg = { type: 'activity', manufacturer: 'development', product: 0, timeCreated: new Date(meta.startT) }
  encoder.onMesg(num.FILE_ID, fileId)

  // Records and timer events in time order; an event at the same instant as a record comes first.
  const events = meta.events.toSorted((a, b) => a.t - b.t)
  let e = 0
  const flushEvents = (until: number) => {
    while (e < events.length && events[e].t <= until) {
      const ev = events[e++]
      const timer: EventMesg = { timestamp: new Date(ev.t), event: 'timer', eventType: ev.kind === 'start' ? 'start' : 'stopAll' }
      encoder.onMesg(num.EVENT, timer)
    }
  }
  for (const s of samples) {
    flushEvents(s.t)
    encoder.onMesg(num.RECORD, recordMesg(s))
  }
  flushEvents(Infinity)
  // Close the timer unless the ride already ended while stopped.
  if (events.at(-1)?.kind !== 'stop') {
    const closing: EventMesg = { timestamp: new Date(samples.at(-1)?.t ?? endT), event: 'timer', eventType: 'stopAll' }
    encoder.onMesg(num.EVENT, closing)
  }

  const sport = 'cycling'
  const subSport = route ? 'virtualActivity' : 'indoorCycling'
  const laps = lapTotals(meta, samples)
  for (const [k, lap] of meta.laps.entries()) {
    const next = meta.laps[k + 1]
    const lapMesg: LapMesg = {
      messageIndex: k,
      timestamp: new Date(next?.startT ?? endT),
      startTime: new Date(lap.startT),
      event: 'lap',
      eventType: 'stop',
      lapTrigger: next ? 'manual' : 'sessionEnd',
      sport,
      subSport,
      ...summaryFields(laps[k]),
    }
    encoder.onMesg(num.LAP, lapMesg)
  }

  const totals = computeTotals(meta, samples)
  const firstPos = samples.find((s) => s.lat !== null && s.lon !== null)
  const session: SessionMesg = {
    messageIndex: 0,
    timestamp: new Date(endT),
    startTime: new Date(meta.startT),
    event: 'session',
    eventType: 'stop',
    trigger: 'activityEnd',
    sport,
    subSport,
    startPositionLat: firstPos?.lat == null ? undefined : semicircles(firstPos.lat),
    startPositionLong: firstPos?.lon == null ? undefined : semicircles(firstPos.lon),
    firstLapIndex: 0,
    numLaps: meta.laps.length,
    ...summaryFields(totals),
  }
  encoder.onMesg(num.SESSION, session)

  const end = new Date(endT)
  const activity: ActivityMesg = {
    timestamp: end,
    localTimestamp: fitLocalSeconds(end),
    totalTimerTime: totals.movingS,
    numSessions: 1,
    type: 'manual',
    event: 'activity',
    eventType: 'stop',
  }
  encoder.onMesg(num.ACTIVITY, activity)

  return encoder.close()
}

/** `YYYY-MM-DD-HHmm-<name>.fit` in local time, name reduced to letters, digits and dashes. */
export function fitFileName(meta: RideMeta): string {
  const d = new Date(meta.startT)
  const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`
  const name = meta.name
    .replace(/\s+/g, '-')
    .replace(/[^A-Za-z0-9-]/g, '')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
    .replace(/-$/, '')
  return `${stamp}-${name || 'ride'}.fit`
}
