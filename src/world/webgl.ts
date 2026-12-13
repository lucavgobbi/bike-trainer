/**
 * True if a WebGL context can be created. The probe context is released before returning
 * (browsers cap live contexts at about 16, and StrictMode double mounts would use them up).
 */
export function isWebGlAvailable(makeCanvas: () => HTMLCanvasElement = () => document.createElement('canvas')): boolean {
  try {
    const canvas = makeCanvas()
    const ctx = (canvas.getContext('webgl2') ?? canvas.getContext('webgl')) as WebGLRenderingContext | null
    if (!ctx) return false
    try {
      ctx.getExtension('WEBGL_lose_context')?.loseContext()
    } catch {
      // releasing the probe must never change the answer
    }
    return true
  } catch {
    return false
  }
}
