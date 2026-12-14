export const formatMmSs = (s: number) =>
  Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : ''

/** "m:ss" (or plain seconds); anything else is NaN so validation flags it. */
export function parseMmSs(text: string): number {
  const t = text.trim()
  const colon = /^(\d+):([0-5]?\d)$/.exec(t)
  if (colon) return Number(colon[1]) * 60 + Number(colon[2])
  return /^\d+$/.test(t) ? Number(t) : NaN
}
