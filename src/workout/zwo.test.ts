import { describe, expect, it } from 'vitest'
import { totalDurationS } from './timeline'
import { parseZwo, ZwoError } from './zwo'

const wrap = (body: string, name = '<name>Test</name>') =>
  `<workout_file><author>a</author>${name}<workout>${body}</workout></workout_file>`

describe('parseZwo', () => {
  it('maps SteadyState, Warmup, Cooldown, Ramp, IntervalsT and FreeRide', () => {
    const { workout, ignored } = parseZwo(
      wrap(`
        <Warmup Duration="300" PowerLow="0.4" PowerHigh="0.75"/>
        <SteadyState Duration="600" Power="0.9"/>
        <IntervalsT Repeat="3" OnDuration="60" OffDuration="30" OnPower="1.2" OffPower="0.5"/>
        <Ramp Duration="120" PowerLow="0.5" PowerHigh="1.0"/>
        <FreeRide Duration="60"/>
        <Cooldown Duration="300" PowerLow="0.75" PowerHigh="0.45"/>`),
      'id1',
    )
    expect(ignored).toBe(0)
    expect(workout.id).toBe('id1')
    expect(workout.name).toBe('Test')
    expect(workout.blocks).toEqual([
      { kind: 'ramp', durationS: 300, fromPct: 40, toPct: 75 },
      { kind: 'steady', durationS: 600, targetPct: 90 },
      {
        kind: 'repeat',
        count: 3,
        steps: [
          { kind: 'steady', durationS: 60, targetPct: 120 },
          { kind: 'steady', durationS: 30, targetPct: 50 },
        ],
      },
      { kind: 'ramp', durationS: 120, fromPct: 50, toPct: 100 },
      { kind: 'free', durationS: 60 },
      { kind: 'ramp', durationS: 300, fromPct: 75, toPct: 45 },
    ])
  })

  it('a Cooldown written high to low ramps down', () => {
    const { workout } = parseZwo(wrap('<Cooldown Duration="300" PowerLow="0.75" PowerHigh="0.45"/>'), 'c')
    const b = workout.blocks[0]
    expect(b.kind === 'ramp' && b.toPct < b.fromPct).toBe(true)
  })

  it('names an unnamed workout', () => {
    const { workout } = parseZwo(wrap('<FreeRide Duration="60"/>', ''), 'n')
    expect(workout.name).toBe('Imported workout')
  })

  it('skips and counts garbage elements; no NaN or null in the result', () => {
    const { workout, ignored } = parseZwo(
      wrap(`
        <SteadyState Duration="-5" Power="0.8"/>
        <SteadyState Duration="60" Power="NaN"/>
        <SteadyState Duration="60" Power="9"/>
        <SteadyState Power="0.8"/>
        <SteadyState Duration="60"/>
        <SteadyState Duration="99999" Power="0.8"/>
        <SteadyState Duration="60" Power="-0.1"/>
        <Ramp Duration="60" PowerLow="0.5"/>
        <IntervalsT Repeat="0" OnDuration="60" OffDuration="30" OnPower="1" OffPower="0.5"/>
        <IntervalsT Repeat="2" OnDuration="x" OffDuration="30" OnPower="1" OffPower="0.5"/>
        <textevent timeoffset="0" message="hi"><nested><deeper/></nested></textevent>
        <Mystery/>
        <SteadyState Duration="120" Power="0.7"><textevent message="go"/></SteadyState>`),
      'g',
    )
    expect(workout.blocks).toEqual([{ kind: 'steady', durationS: 120, targetPct: 70 }])
    expect(ignored).toBe(15) // 10 bad steps + textevent×3 (with nested) + Mystery + 1 nested in a valid step
    const json = JSON.stringify(workout)
    expect(json).not.toMatch(/null|NaN/)
  })

  it('rejects non-XML, non-workout, absolute watts, empty and over-long files', () => {
    const msg = (xml: string) => {
      let err: unknown
      try {
        parseZwo(xml, 'x')
      } catch (e) {
        err = e
      }
      expect(err).toBeInstanceOf(ZwoError)
      return (err as ZwoError).message
    }
    expect(msg('this is not xml <<')).toMatch(/valid XML/)
    expect(msg('<foo/>')).toMatch(/no <workout>/)
    expect(msg(wrap('<SteadyState Duration="60" Power="250"/>'))).toMatch(/absolute watts/)
    expect(msg(wrap('<Warmup Duration="60" PowerLow="100" PowerHigh="200"/>'))).toMatch(/absolute watts/)
    expect(msg('<workout_file ftpOverride="250"><workout><FreeRide Duration="60"/></workout></workout_file>')).toMatch(/absolute watts/)
    expect(msg(wrap(''))).toMatch(/no valid steps/)
    expect(msg(wrap('<SteadyState Duration="-1" Power="1"/>'))).toMatch(/no valid steps/)
    const long = Array.from({ length: 3 }, () => '<SteadyState Duration="10000" Power="0.5"/>').join('')
    expect(msg(wrap(long))).toMatch(/6 hours/)
  })

  it('accepts a file just under 6 h', () => {
    const { workout } = parseZwo(wrap('<SteadyState Duration="14400" Power="0.5"/><SteadyState Duration="7200" Power="0.5"/>'), 'ok')
    expect(totalDurationS(workout)).toBe(21_600)
  })
})
