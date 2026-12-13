import { describe, expect, it } from 'vitest'
import { createWorldView } from './WorldView'
import { runParityScenario } from './testing/parityScenario'

describe('90s world parity', () => {
  it('matches the recorded 90s world', async () => {
    const shots = await runParityScenario((opts) => createWorldView(opts))
    await expect(JSON.stringify(shots, null, 1)).toMatchFileSnapshot('./__fixtures__/retro90s-parity.json')
  })
})
