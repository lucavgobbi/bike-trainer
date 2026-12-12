import { afterEach, describe, expect, it, vi } from 'vitest'
import { GpxError, MAX_GPX_CHARS, parseGpx } from './gpx'

const TRK = `<gpx version="1.1" creator="t" xmlns="http://www.topografix.com/GPX/1/1"><metadata><name>Meta</name></metadata><trk><name>Morning Loop</name><trkseg><trkpt lat="51.5000" lon="-0.1000"><ele>10.5</ele></trkpt><trkpt lat="51.5010" lon="-0.1000"><ele>12</ele></trkpt></trkseg><trkseg><trkpt lat="51.5020" lon="-0.1000"></trkpt></trkseg></trk></gpx>`

afterEach(() => vi.restoreAllMocks())

describe('parseGpx', () => {
  it('joins segments and reads the track name', () => {
    expect(parseGpx(TRK, 'f')).toEqual({
      name: 'Morning Loop',
      points: [
        { lat: 51.5, lon: -0.1, eleM: 10.5 },
        { lat: 51.501, lon: -0.1, eleM: 12 },
        { lat: 51.502, lon: -0.1, eleM: null },
      ],
    })
  })

  it('works without a namespace and falls back through the names', () => {
    const noNs = TRK.replace(' xmlns="http://www.topografix.com/GPX/1/1"', '')
    expect(parseGpx(noNs, 'f').points).toHaveLength(3)
    const noTrkName = noNs.replace('<name>Morning Loop</name>', '')
    expect(parseGpx(noTrkName, 'f').name).toBe('Meta')
    const noMeta = noTrkName.replace('<metadata><name>Meta</name></metadata>', '')
    expect(parseGpx(noMeta, 'f').name).toBe('f')
  })

  it('falls back to the route', () => {
    const r = parseGpx('<gpx><rte><rtept lat="1" lon="2"><ele>3</ele></rtept><rtept lat="1.001" lon="2"/></rte></gpx>', 'f')
    expect(r.points).toEqual([
      { lat: 1, lon: 2, eleM: 3 },
      { lat: 1.001, lon: 2, eleM: null },
    ])
    expect(r.name).toBe('f')
  })

  it('uses only the first track', () => {
    const xml = '<gpx><trk><trkseg><trkpt lat="1" lon="1"/></trkseg></trk><trk><trkseg><trkpt lat="2" lon="2"/><trkpt lat="3" lon="3"/></trkseg></trk></gpx>'
    expect(parseGpx(xml, 'f').points).toEqual([{ lat: 1, lon: 1, eleM: null }])
  })

  it('skips invalid points and non-numeric elevation', () => {
    const xml = '<gpx><trk><trkseg><trkpt lat="95" lon="0"/><trkpt lat="abc" lon="0"/><trkpt lat="1" lon="1"><ele>NaN</ele></trkpt></trkseg></trk></gpx>'
    expect(parseGpx(xml, 'f').points).toEqual([{ lat: 1, lon: 1, eleM: null }])
  })

  it('skips points with empty or whitespace coordinates instead of reading them as 0', () => {
    const xml = '<gpx><trk><trkseg><trkpt lat="" lon=" "/><trkpt lat="1" lon="1"/></trkseg></trk></gpx>'
    expect(parseGpx(xml, 'f').points).toEqual([{ lat: 1, lon: 1, eleM: null }])
  })

  it('rejects bad input with clear messages', () => {
    expect(() => parseGpx('not xml <<', 'f')).toThrow(GpxError)
    expect(() => parseGpx('not xml <<', 'f')).toThrow(/not valid GPX/)
    expect(() => parseGpx('<gpx></gpx>', 'f')).toThrow(/No track or route points/)
    expect(() => parseGpx('<gpx><trk><trkseg><trkpt lat="99" lon="0"/></trkseg></trk></gpx>', 'f')).toThrow(
      /No track or route points/,
    )
  })

  it('rejects oversized input before parsing', () => {
    const spy = vi.spyOn(DOMParser.prototype, 'parseFromString')
    expect(() => parseGpx('x'.repeat(MAX_GPX_CHARS + 1), 'f')).toThrow(GpxError)
    expect(spy).not.toHaveBeenCalled()
  })
})
