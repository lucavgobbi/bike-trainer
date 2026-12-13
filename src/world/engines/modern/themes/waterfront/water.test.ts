import { describe, expect, it } from 'vitest'
import { BAND_FADE_FAR_M, BAND_FADE_NEAR_M, createWaterMaterial, FOAM_WIDTH_M } from './water'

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
    expect(m.fragmentShader).toContain(FOAM_WIDTH_M.toFixed(2)) // foam reaches this far from the quay wall
    m.dispose()
  })

  it('anti-aliases its bands with fwidth, has no hard step(), and fades the bands with distance', () => {
    const m = createWaterMaterial({ water: 0x2aa6d8 })
    const src = m.fragmentShader
    expect(src).toContain('fwidth')
    expect(src).not.toMatch(/(^|[^a-z])step\(/)
    expect(src).toContain('vViewDist')
    expect(src).toContain(BAND_FADE_FAR_M.toFixed(1))
    expect(BAND_FADE_NEAR_M).toBeLessThan(BAND_FADE_FAR_M)
    m.dispose()
  })
})
