import { render, screen } from '@testing-library/react'
import { expect, test } from 'vitest'
import MetricTile from './MetricTile'

test('shows value and source name', () => {
  render(<MetricTile label="Power" unit="W" metric={{ value: 250, sourceName: 'KICKR CORE 2' }} />)
  expect(screen.getByText('250')).toBeInTheDocument()
  expect(screen.getByText('Power · KICKR CORE 2')).toBeInTheDocument()
})

test('shows a dash and "no source" when there is no value', () => {
  render(<MetricTile label="Power" unit="W" metric={{ value: null, sourceName: null }} />)
  expect(screen.getByText('—')).toBeInTheDocument()
  expect(screen.getByText('Power · no source')).toBeInTheDocument()
})
