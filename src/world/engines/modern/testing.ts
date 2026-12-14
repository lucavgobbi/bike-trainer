import { vi } from 'vitest'
import type { Camera, Scene } from 'three'
import type { MakeCanvas } from './textures'
import type { RendererLike } from './index'

export type FakeRenderer = RendererLike & {
  render: ReturnType<typeof vi.fn>
  dispose: ReturnType<typeof vi.fn>
  forceContextLoss: ReturnType<typeof vi.fn>
}

export const makeRenderer = (): FakeRenderer =>
  ({
    domElement: document.createElement('canvas'),
    shadowMap: { enabled: false, type: 0 },
    toneMapping: 99,
    capabilities: { getMaxAnisotropy: () => 16 },
    setPixelRatio: vi.fn<(ratio: number) => void>(),
    setSize: vi.fn<(w: number, h: number) => void>(),
    render: vi.fn<(scene: Scene, camera: Camera) => void>(),
    dispose: vi.fn<() => void>(),
    forceContextLoss: vi.fn<() => void>(),
  }) as unknown as FakeRenderer

/** jsdom has no 2D context: a canvas whose context records every call as a string. */
export function recordingCanvas(log: string[] = []): MakeCanvas {
  return (w, h) => {
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (target, prop: string) => (prop in target ? target[prop] : (...args: unknown[]) => void log.push(`${prop}(${args.join(',')})`)),
      set: (target, prop: string, value) => {
        target[prop] = value
        log.push(`${prop}=${String(value)}`)
        return true
      },
    })
    return { width: w, height: h, getContext: () => ctx } as unknown as HTMLCanvasElement
  }
}
