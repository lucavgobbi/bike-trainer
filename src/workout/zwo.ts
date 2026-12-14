import { MAX_TOTAL_S, totalDurationS, validateWorkout } from './timeline'
import type { Block, Workout } from './types'

export class ZwoError extends Error {}

export interface ZwoResult {
  workout: Workout
  /** Elements skipped: unsupported, malformed or out of range. */
  ignored: number
}

/** Zwift power values are FTP fractions (0.75); anything above this is read as absolute watts. */
const MAX_FRACTION_ATTR = 10
const POWER_ATTRS = ['Power', 'PowerLow', 'PowerHigh', 'OnPower', 'OffPower']
const ABSOLUTE_MESSAGE = "This file uses absolute watts, which isn't supported"

function num(el: Element, attr: string): number {
  const raw = el.getAttribute(attr)
  if (raw === null || raw.trim() === '') return NaN
  return Number(raw)
}

const pct = (fraction: number) => Math.round(fraction * 10_000) / 100

function childCount(el: Element): number {
  let n = 0
  for (const c of Array.from(el.children)) n += 1 + childCount(c)
  return n
}

function toBlock(el: Element): Block | null {
  switch (el.tagName) {
    case 'SteadyState': {
      const p = num(el, 'Power')
      return Number.isFinite(p) ? { kind: 'steady', durationS: num(el, 'Duration'), targetPct: pct(p) } : null
    }
    case 'Warmup':
    case 'Cooldown':
    case 'Ramp': {
      const lo = num(el, 'PowerLow')
      const hi = num(el, 'PowerHigh')
      return Number.isFinite(lo) && Number.isFinite(hi)
        ? { kind: 'ramp', durationS: num(el, 'Duration'), fromPct: pct(lo), toPct: pct(hi) }
        : null
    }
    case 'IntervalsT': {
      const repeat = num(el, 'Repeat')
      const onP = num(el, 'OnPower')
      const offP = num(el, 'OffPower')
      if (!Number.isFinite(onP) || !Number.isFinite(offP)) return null
      return {
        kind: 'repeat',
        count: repeat,
        steps: [
          { kind: 'steady', durationS: num(el, 'OnDuration'), targetPct: pct(onP) },
          { kind: 'steady', durationS: num(el, 'OffDuration'), targetPct: pct(offP) },
        ],
      }
    }
    case 'FreeRide':
      return { kind: 'free', durationS: num(el, 'Duration') }
    default:
      return null
  }
}

const KNOWN = new Set(['SteadyState', 'Warmup', 'Cooldown', 'Ramp', 'IntervalsT', 'FreeRide'])

export function parseZwo(xml: string, id: string): ZwoResult {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  const root = doc.documentElement
  if (!root || doc.getElementsByTagName('parsererror').length > 0) {
    throw new ZwoError("This file isn't valid XML")
  }
  const workoutEl = root.tagName === 'workout' ? root : root.getElementsByTagName('workout')[0]
  if (!workoutEl) throw new ZwoError("This file isn't a Zwift workout (no <workout> found)")

  if (root.hasAttribute('ftpOverride')) throw new ZwoError(ABSOLUTE_MESSAGE)
  for (const el of Array.from(workoutEl.children)) {
    for (const attr of POWER_ATTRS) {
      if (num(el, attr) > MAX_FRACTION_ATTR) throw new ZwoError(ABSOLUTE_MESSAGE)
    }
  }

  const nameEl = Array.from(root.getElementsByTagName('name'))[0]
  const name = nameEl?.textContent?.trim() || 'Imported workout'

  const blocks: Block[] = []
  let ignored = 0
  for (const el of Array.from(workoutEl.children)) {
    const block = KNOWN.has(el.tagName) ? toBlock(el) : null
    // Validate the block alone; it also drops NaN, negative and absurd values.
    const ok = block !== null && validateWorkout({ id, name, blocks: [block] }).length === 0
    if (ok) {
      blocks.push(block)
      ignored += childCount(el) // text events etc. nested in a valid element
    } else {
      ignored += 1 + childCount(el)
    }
  }

  if (blocks.length === 0) throw new ZwoError('This workout has no valid steps')
  const workout: Workout = { id, name, blocks }
  if (totalDurationS(workout) > MAX_TOTAL_S) throw new ZwoError('This workout is longer than 6 hours')
  return { workout, ignored }
}
