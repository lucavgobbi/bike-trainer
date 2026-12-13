import { Color, ShaderMaterial, UniformsLib, UniformsUtils } from 'three'
import { UV_TILE_M } from '../../meshArrays'

/** How far from the shore the foam reaches. */
export const FOAM_WIDTH_M = 1.5

const vertexShader = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

// uv.x = distance along the road / 10, uv.y = distance from the shore (the water strip's inner edge) / 10
const fragmentShader = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float timeS;
uniform vec3 deep;
uniform vec3 light;
uniform vec3 foam;
varying vec2 vUv;
void main() {
  float along = vUv.x * ${UV_TILE_M.toFixed(1)};
  float lateral = vUv.y * ${UV_TILE_M.toFixed(1)};
  float w = sin(lateral * 0.7 + along * 0.25 - timeS * 1.1) + sin(lateral * 0.31 - along * 0.6 + timeS * 0.8);
  vec3 col = mix(deep, light, step(0.9, w) * 0.55 + step(-0.2, w) * 0.2);
  float edge = ${FOAM_WIDTH_M.toFixed(2)};
  float ripple = 0.5 + 0.5 * sin(along * 1.3 + lateral * 2.0 + timeS * 2.2);
  float foamBand = (1.0 - smoothstep(edge - 0.6, edge, lateral)) * step(0.35, ripple);
  col = mix(col, foam, foamBand);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  #include <fog_fragment>
}`

/** Flat stylised water: moving wave bands and a foam band along the promenade edge. Drive uniforms.timeS in place. */
export function createWaterMaterial(palette: { water: number; waterLight?: number; foam?: number }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        timeS: { value: 0 },
        deep: { value: new Color(palette.water) },
        light: { value: new Color(palette.waterLight ?? 0x5cc4ec) },
        foam: { value: new Color(palette.foam ?? 0xffffff) },
      },
    ]),
    vertexShader,
    fragmentShader,
    fog: true,
  })
}
