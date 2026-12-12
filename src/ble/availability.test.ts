import { afterEach, expect, test, vi } from 'vitest'
import { isWebBluetoothAvailable } from './availability'

afterEach(() => vi.unstubAllGlobals())

test('false without navigator.bluetooth', () => {
  expect(isWebBluetoothAvailable()).toBe(false)
})

test('true with navigator.bluetooth in a secure context', () => {
  vi.stubGlobal('navigator', { bluetooth: {} })
  vi.stubGlobal('window', { isSecureContext: true })
  expect(isWebBluetoothAvailable()).toBe(true)
})

test('false in an insecure context', () => {
  vi.stubGlobal('navigator', { bluetooth: {} })
  vi.stubGlobal('window', { isSecureContext: false })
  expect(isWebBluetoothAvailable()).toBe(false)
})
