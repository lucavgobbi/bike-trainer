import { expect, test } from 'vitest'
import { ByteReader, toHex } from './bytes'

test('toHex formats uppercase, space-separated', () => {
  expect(toHex(new Uint8Array([0x44, 0x00, 0xf6, 0x09]))).toBe('44 00 F6 09')
})

test('toHex accepts a DataView with an offset', () => {
  const buf = new Uint8Array([0, 0xab, 0xcd]).buffer
  expect(toHex(new DataView(buf, 1))).toBe('AB CD')
})

test('ByteReader reads little-endian values and advances', () => {
  const r = new ByteReader(new DataView(new Uint8Array([0xd4, 0xfe, 0xd2, 0x04, 0x00]).buffer))
  expect(r.s16()).toBe(-300)
  expect(r.u24()).toBe(1234)
  expect(r.remaining()).toBe(0)
})

test('ByteReader u8/u16/u32/skip', () => {
  const r = new ByteReader(
    new DataView(new Uint8Array([1, 0x02, 0x01, 9, 0x78, 0x56, 0x34, 0x12]).buffer),
  )
  expect(r.u8()).toBe(1)
  expect(r.u16()).toBe(0x0102)
  r.skip(1)
  expect(r.u32()).toBe(0x12345678)
  expect(r.offset).toBe(8)
})
