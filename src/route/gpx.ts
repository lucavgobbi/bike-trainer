import type { GpxPoint, ParsedGpx } from './types'

export class GpxError extends Error {}

export const MAX_GPX_CHARS = 25_000_000

const els = (parent: Element | Document, tag: string): Element[] =>
  Array.from(parent.getElementsByTagNameNS('*', tag))

/** Direct child element with this local name (so a <trkpt><name> is never mistaken for the track's). */
function childText(parent: Element | undefined, tag: string): string | null {
  if (!parent) return null
  for (const c of Array.from(parent.children)) {
    if (c.localName === tag) {
      const t = c.textContent?.trim()
      return t ? t : null
    }
  }
  return null
}

function readPoint(el: Element): GpxPoint | null {
  const latText = el.getAttribute('lat')?.trim()
  const lonText = el.getAttribute('lon')?.trim()
  // Number('') is 0, so an empty attribute must be rejected before converting.
  if (!latText || !lonText) return null
  const lat = Number(latText)
  const lon = Number(lonText)
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  const eleText = childText(el, 'ele')
  const ele = eleText === null ? NaN : Number(eleText)
  return { lat, lon, eleM: Number.isFinite(ele) ? ele : null }
}

/** GPX 1.1: <trk> holds <trkseg>s of <trkpt>; <rte> holds <rtept>. Namespace-agnostic. */
export function parseGpx(xml: string, fallbackName: string): ParsedGpx {
  if (xml.length > MAX_GPX_CHARS) throw new GpxError('This GPX file is too large')
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (els(doc, 'parsererror').length > 0) throw new GpxError('This file is not valid GPX/XML')

  const trk = els(doc, 'trk')[0]
  let owner: Element | undefined
  let points: GpxPoint[] = []
  if (trk) {
    const raw = els(trk, 'trkseg').flatMap((seg) => els(seg, 'trkpt'))
    points = raw.map(readPoint).filter((p): p is GpxPoint => p !== null)
    if (points.length > 0) owner = trk
  }
  if (points.length === 0) {
    const rte = els(doc, 'rte')[0]
    if (rte) {
      points = els(rte, 'rtept').map(readPoint).filter((p): p is GpxPoint => p !== null)
      if (points.length > 0) owner = rte
    }
  }
  if (points.length === 0) throw new GpxError('No track or route points found')

  const metadata = els(doc, 'metadata')[0]
  const name = childText(owner, 'name') ?? childText(metadata, 'name') ?? fallbackName
  return { name, points }
}
