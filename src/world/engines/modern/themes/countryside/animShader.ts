type Patch = (shader: { uniforms: Record<string, { value: unknown }>; vertexShader: string }) => void

/** `aBob` = (phase, amplitude): a slow nod of an animal's head or swish of its tail. Driven by one shared time uniform. */
export function patchBobShader(time: { value: number }): Patch {
  return (shader) => {
    shader.uniforms.timeS = time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aBob;\nuniform float timeS;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.y += sin(timeS * 1.7 + aBob.x) * aBob.y;')
  }
}

/**
 * `aHub` = rotor centre (world), `aSpin` = (phase, axis yaw, rate). Vertices with rate 0 stay put; the rest turn about the
 * horizontal axis (cos yaw, 0, sin yaw) through the hub at rate rad/s, normals included. Time is one shared uniform.
 */
export function patchSpinShader(time: { value: number }): Patch {
  return (shader) => {
    shader.uniforms.timeS = time
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aHub;\nattribute vec3 aSpin;\nuniform float timeS;')
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
vec3 spinAxis = vec3(cos(aSpin.y), 0.0, sin(aSpin.y));
float spinAngle = aSpin.x * step(0.001, aSpin.z) + timeS * aSpin.z;
float spinC = cos(spinAngle);
float spinS = sin(spinAngle);
mat3 spinK = mat3(0.0, spinAxis.z, -spinAxis.y, -spinAxis.z, 0.0, spinAxis.x, spinAxis.y, -spinAxis.x, 0.0);
mat3 spinM = mat3(spinC) + (1.0 - spinC) * outerProduct(spinAxis, spinAxis) + spinS * spinK;
objectNormal = spinM * objectNormal;`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed = aHub + spinM * (transformed - aHub);')
  }
}
