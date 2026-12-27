import { describe, expect, it } from 'vitest'
import { retroEngineInfo } from './testing/retroCore'
import { runParityScenario } from './testing/parityScenario'
import { createWorldCore } from './worldCore'

// The fixture was recorded from the renderer as it was before the engine split. It must never be regenerated
// to make this test pass.
// Regenerated once on 2026-12-27, with the owner's approval, when ground strips started stopping where another part of
// the route is nearer.
describe('90s world parity', () => {
  it('matches the recorded 90s world', async () => {
    const shots = await runParityScenario((opts) => {
      const info = retroEngineInfo(opts.createRenderer)
      let resolveReady!: () => void
      const ready = new Promise<void>((resolve) => (resolveReady = resolve))
      const core = createWorldCore({
        container: opts.container, source: opts.source, loopEnv: opts.loopEnv, now: opts.now, engine: info, fallback: info,
        onStatus: (s) => {
          if (s === 'running') resolveReady()
        },
      })
      return { setRoute: (r) => core.setRoute(r), dispose: () => core.dispose(), ready }
    })
    await expect(JSON.stringify(shots, null, 1)).toMatchFileSnapshot('./__fixtures__/retro90s-parity.json')
  })
})
