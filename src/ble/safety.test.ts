import { expect, test } from 'vitest'
import { clampGrade, clampTargetPower } from './safety'

test('clampGrade', () => {
  expect(clampGrade(-25)).toBe(-10)
  expect(clampGrade(40)).toBe(20)
  expect(clampGrade(Number.NaN)).toBe(0)
  expect(clampGrade(5.5)).toBe(5.5)
})

test('clampTargetPower', () => {
  expect(clampTargetPower(2500, { min: 0, max: 2000, increment: 1 })).toBe(2000)
  expect(clampTargetPower(-5)).toBe(0)
  expect(clampTargetPower(253, { min: 0, max: 2000, increment: 5 })).toBe(255)
  expect(clampTargetPower(2500)).toBe(1500)
  expect(clampTargetPower(Number.NaN)).toBe(0)
})
