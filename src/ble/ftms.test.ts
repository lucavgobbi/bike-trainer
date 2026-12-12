import { describe, expect, test } from 'vitest'
import {
  encodeRequestControl,
  encodeSetSimulation,
  encodeSetTargetPower,
  encodeStartOrResume,
  parseControlPointResponse,
  parseFtmsFeature,
  parseIndoorBikeData,
  parseSupportedPowerRange,
} from './ftms'

const dv = (b: number[]) => new DataView(new Uint8Array(b).buffer)
const arr = (u: Uint8Array) => Array.from(u)

describe('parseIndoorBikeData', () => {
  test('speed, cadence, power', () => {
    expect(parseIndoorBikeData(dv([0x44, 0x00, 0xf6, 0x09, 0xb4, 0x00, 0xfa, 0x00]))).toEqual({
      speedKmh: 25.5,
      cadence: 90,
      power: 250,
    })
  })

  test('more-data bit set: no speed; distance u24', () => {
    const d = parseIndoorBikeData(dv([0x55, 0x00, 0xa0, 0x00, 0xd2, 0x04, 0x00, 0xc8, 0x00]))
    expect(d).toEqual({ cadence: 80, totalDistanceM: 1234, power: 200 })
    expect(d.speedKmh).toBeUndefined()
  })

  test('resistance and heart rate', () => {
    expect(
      parseIndoorBikeData(dv([0x65, 0x02, 0xa0, 0x00, 0x0a, 0x00, 0xc8, 0x00, 0x8c])),
    ).toEqual({ cadence: 80, resistance: 10, power: 200, heartRate: 140 })
  })
})

describe('parseFtmsFeature', () => {
  test('all supported', () => {
    expect(parseFtmsFeature(dv([0x02, 0x40, 0, 0, 0x08, 0x20, 0, 0]))).toEqual({
      cadenceSupported: true,
      powerMeasurementSupported: true,
      ergSupported: true,
      simSupported: true,
    })
  })

  test('none supported', () => {
    expect(parseFtmsFeature(dv([0, 0, 0, 0, 0, 0, 0, 0]))).toEqual({
      cadenceSupported: false,
      powerMeasurementSupported: false,
      ergSupported: false,
      simSupported: false,
    })
  })
})

test('parseSupportedPowerRange', () => {
  expect(parseSupportedPowerRange(dv([0x00, 0x00, 0xd0, 0x07, 0x01, 0x00]))).toEqual({
    min: 0,
    max: 2000,
    increment: 1,
  })
})

describe('encoders', () => {
  test('request control, start, target power', () => {
    expect(arr(encodeRequestControl())).toEqual([0x00])
    expect(arr(encodeStartOrResume())).toEqual([0x07])
    expect(arr(encodeSetTargetPower(250))).toEqual([0x05, 0xfa, 0x00])
  })

  test('set simulation with defaults', () => {
    expect(arr(encodeSetSimulation({ gradePercent: 5.5 }))).toEqual([
      0x11, 0x00, 0x00, 0x26, 0x02, 0x28, 0x33,
    ])
  })

  test('negative grade is little-endian two’s complement', () => {
    expect(arr(encodeSetSimulation({ gradePercent: -3 }).slice(3, 5))).toEqual([0xd4, 0xfe])
  })
})

describe('parseControlPointResponse', () => {
  test('success', () => {
    expect(parseControlPointResponse(dv([0x80, 0x05, 0x01]))).toEqual({
      requestOpCode: 5,
      result: 'success',
    })
  })

  test('control not permitted', () => {
    expect(parseControlPointResponse(dv([0x80, 0x00, 0x05]))?.result).toBe('controlNotPermitted')
  })

  test('not a response → null', () => {
    expect(parseControlPointResponse(dv([0x01, 0x00]))).toBeNull()
  })
})
