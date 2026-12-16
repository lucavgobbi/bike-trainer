import { expect, test } from 'vitest'
import { placePopover } from './placePopover'

const view = { width: 800, height: 600 }
const size = { width: 200, height: 80 }
const anchor = (top: number, left: number) => ({ top, left, bottom: top + 40, right: left + 40 })

test('places below the anchor when it fits', () => {
  expect(placePopover(anchor(100, 100), size, view)).toEqual({ top: 148, left: 100 })
})

test('flips above near the bottom of the viewport', () => {
  expect(placePopover(anchor(540, 100), size, view)).toEqual({ top: 452, left: 100 })
})

test('stays below when it fits in neither direction', () => {
  expect(placePopover(anchor(20, 100), size, { width: 800, height: 100 })).toEqual({ top: 68, left: 100 })
})

test('clamps horizontally to the viewport', () => {
  expect(placePopover(anchor(100, 760), size, view).left).toBe(592)
  expect(placePopover(anchor(100, -30), size, view).left).toBe(8)
})
