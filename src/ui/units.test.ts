import { expect, test } from 'vitest'
import {
  formatDistance, formatDuration, formatElevation, kgToWeight, kmhToSpeed, metersToDistance, metersToElevation, weightToKg,
} from './units'

test('conversions', () => {
  expect(kmhToSpeed(32.18688, 'imperial')).toBeCloseTo(20, 2)
  expect(kmhToSpeed(32.18688, 'metric')).toBe(32.18688)
  expect(metersToDistance(1000, 'imperial')).toBeCloseTo(0.621, 3)
  expect(metersToElevation(100, 'imperial')).toBeCloseTo(328.1, 1)
  expect(kgToWeight(75, 'imperial')).toBeCloseTo(165.35, 2)
  expect(weightToKg(kgToWeight(75, 'imperial'), 'imperial')).toBeCloseTo(75, 6)
})

test('formatters', () => {
  expect(formatDistance(12345, 'metric')).toBe('12.3 km')
  expect(formatDistance(12345, 'imperial')).toBe('7.7 mi')
  expect(formatElevation(120, 'metric')).toBe('120 m')
  expect(formatElevation(120, 'imperial')).toBe('394 ft')
  expect(formatDuration(247)).toBe('4:07')
  expect(formatDuration(3723)).toBe('1:02:03')
  expect(formatDuration(0)).toBe('0:00')
  expect(formatDuration(-5)).toBe('0:00')
  expect(formatDuration(NaN)).toBe('0:00')
})
