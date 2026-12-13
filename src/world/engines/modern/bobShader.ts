import { GULL_PHASE } from './waterlife'

/** `aBob` = (phase, amplitude): a slow bob for boats and buoys, a quick flap for gulls (phase from GULL_PHASE up). */
export function patchBobShader(time: { value: number }) {
  return (shader: { uniforms: Record<string, { value: unknown }>; vertexShader: string }): void => {
    shader.uniforms.timeS = time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aBob;\nuniform float timeS;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
bool gull = aBob.x >= ${GULL_PHASE.toFixed(1)};
transformed.y += sin(timeS * (gull ? 7.0 : 1.3) + aBob.x) * aBob.y;`,
      )
  }
}
