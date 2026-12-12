import { expect, test } from 'vitest'
import { parseHeartRate } from './heartRate'

const dv = (b: number[]) => new DataView(new Uint8Array(b).buffer)

test('u8 heart rate', () => expect(parseHeartRate(dv([0x00, 0x48]))).toBe(72))
test('u16 heart rate', () => expect(parseHeartRate(dv([0x01, 0x8c, 0x00]))).toBe(140))
