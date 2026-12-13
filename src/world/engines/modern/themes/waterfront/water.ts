import { Color, ShaderMaterial, UniformsLib, UniformsUtils } from 'three'
import { UV_TILE_M } from '../../../../meshArrays'

/** Width of the foam band, which starts where the promenade edge stops hiding the water (see waterRevealM). */
export const FOAM_WIDTH_M = 4
/** Bands and foam fade to flat colour between these view distances, so nothing shimmers far away. */
export const BAND_FADE_NEAR_M = 40
export const BAND_FADE_FAR_M = 140

const vertexShader = /* glsl */ `
#include <common>
#include <fog_pars_vertex>
varying vec2 vUv;
varying float vViewDist;
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  vViewDist = -mvPosition.z;
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`

// uv.x = distance along the road / 10, uv.y = distance past the point where the water shows over the promenade edge / 10 (negative before it). WebGL2: fwidth is core.
const fragmentShader = /* glsl */ `
#include <common>
#include <fog_pars_fragment>
uniform float timeS;
uniform vec3 deep;
uniform vec3 light;
uniform vec3 foam;
varying vec2 vUv;
varying float vViewDist;

// a step that is one pixel wide instead of aliasing
float aaStep(float edge, float x) {
  float w = max(fwidth(x), 1e-4);
  return smoothstep(edge - w, edge + w, x);
}

void main() {
  float along = vUv.x * ${UV_TILE_M.toFixed(1)};
  float lateral = vUv.y * ${UV_TILE_M.toFixed(1)};
  float fade = 1.0 - smoothstep(${BAND_FADE_NEAR_M.toFixed(1)}, ${BAND_FADE_FAR_M.toFixed(1)}, vViewDist);
  float w = sin(lateral * 0.7 + along * 0.25 - timeS * 1.1) + sin(lateral * 0.31 - along * 0.6 + timeS * 0.8);
  float bands = (aaStep(0.9, w) * 0.55 + aaStep(-0.2, w) * 0.2) * fade;
  vec3 col = mix(deep, light, bands);
  float ripple = 0.5 + 0.5 * sin(along * 1.3 + lateral * 2.0 + timeS * 2.2);
  float foamBand = smoothstep(-0.4, 0.4, lateral) * (1.0 - smoothstep(${(FOAM_WIDTH_M - 1).toFixed(2)}, ${FOAM_WIDTH_M.toFixed(2)}, lateral)) * aaStep(0.35, ripple);
  col = mix(col, foam, foamBand * mix(0.6, 1.0, fade));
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
