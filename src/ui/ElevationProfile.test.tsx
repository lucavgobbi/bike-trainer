import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, test } from 'vitest'
import { ElevationProfile } from './ElevationProfile'
import { makeRoute } from './profileGeometry.test-util'

afterEach(cleanup)

const route = makeRoute([100, 120, 150, 130, 160], 1000)
const fmt = (m: number) => `${m} m`
const ui = (positionM: number | null) => (
  <ElevationProfile route={route} positionM={positionM} formatDistance={fmt} formatElevation={fmt} />
)

test('marker follows the position, is absent for null, clamps past the end', () => {
  const { rerender } = render(ui(500))
  expect(screen.getByTestId('rider-marker').getAttribute('cx')).toBe('500')
  rerender(ui(null))
  expect(screen.queryByTestId('rider-marker')).toBeNull()
  rerender(ui(10_000))
  expect(screen.getByTestId('rider-marker').getAttribute('cx')).toBe('1000')
})

test('shows labels from the formatters and an accessible image', () => {
  render(ui(0))
  expect(screen.getByRole('img', { name: 'Elevation profile' })).toBeInTheDocument()
  expect(screen.getByText('1000 m')).toBeInTheDocument()
  expect(screen.getByText('max 160 m')).toBeInTheDocument()
  expect(screen.getByText('min 100 m')).toBeInTheDocument()
})

test('moving the rider keeps the route path unchanged', () => {
  const { container, rerender } = render(ui(100))
  const d = container.querySelector('.ep-line')?.getAttribute('d')
  const cx = screen.getByTestId('rider-marker').getAttribute('cx')
  rerender(ui(600))
  expect(container.querySelector('.ep-line')?.getAttribute('d')).toBe(d)
  expect(screen.getByTestId('rider-marker').getAttribute('cx')).not.toBe(cx)
})
