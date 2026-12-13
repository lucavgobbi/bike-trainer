import { describe, expect, it } from 'vitest'
import { createWaterMaterial } from './water'

describe('water material', () => {
  it('timeS can be updated in place without replacing the uniform', () => {
    const m = createWaterMaterial({ water: 0x2aa6d8 })
    const uniform = m.uniforms.timeS
    const uniforms = m.uniforms
    m.uniforms.timeS.value = 12.5
    expect(m.uniforms.timeS).toBe(uniform)
    expect(m.uniforms).toBe(uniforms)
    expect(m.uniforms.timeS.value).toBe(12.5)
    m.dispose()
  })

  it('uses the palette colour and has fog support', () => {
    const m = createWaterMaterial({ water: 0x2aa6d8 })
    expect(m.uniforms.deep.value.getHex()).toBe(0x2aa6d8)
    expect(m.fog).toBe(true)
    expect(m.fragmentShader).toContain('timeS')
    expect(m.fragmentShader).toContain('11.50') // foam reaches 1.5 m past the promenade edge
    m.dispose()
  })
})
