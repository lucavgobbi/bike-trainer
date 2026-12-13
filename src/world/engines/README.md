# Render engines

An engine draws the world; it decides nothing about it. The world core (`../worldCore.ts`) owns the frame loop,
the rider's motion, the road position, the chase camera, the rider's pose smoothing and which chunks exist. Each
frame it rewrites one `FrameState` and calls `engine.render(frame)`.

## The contract

- `../engine.ts`: `RenderEngine` (`setWorld`, `addChunk`, `removeChunk`, `render`, `resize`, `dispose`),
  `EngineModule` (`createEngine(opts)`, may throw) and `EngineInfo` (registry entry).
- `../frameState.ts`: what `render()` receives (rider pose and position, camera, time, ride status, `actors`).
- `../layout.ts`: `ChunkLayout`, the plain-data description of a chunk (strips, dashes, building placements).
- `../theme.ts`: `ThemeLook` (palette, fog distances) arrives in `setWorld`.

Statuses go back through `opts.onStatus`: `'context-lost'`, `'context-restored'`, or `'error'`. The core handles
the rest: it swaps, restores and falls back for you.

## Rules

1. Do not import app stores, settings, storage or Bluetooth code (`state/`, `ride/rideStore`, `storage/`, `ble/`,
   `devices/`). A test enforces it. You only see what the core hands you.
2. Do not allocate per frame in `render()`: reuse your own scratch objects. `frame` is reused by the core; read it
   during the call and never keep it.
3. Dispose everything you create (geometries, materials, textures, the canvas) in `removeChunk`, `setWorld(null)`
   and `dispose()`. `dispose()` must be safe to call twice.
4. Be deterministic: the same layout draws the same way every time. No `Math.random()`; use `../rng.ts`.
5. Draw the rider exactly where `frame.rider` says, with the pose it gives. Do not smooth it again.
6. Do not ship asset files. Generate textures in code.

## Adding an engine

1. Create `engines/<id>/index.ts` exporting `createEngine(opts)`.
2. Add one entry to `ENGINES` in `registry.ts` with `load: () => import('./<id>/index')`. Each engine is its own
   lazy chunk, so nobody downloads an engine they do not use.

`../meshArrays.ts` (strips, boxes, dashes, merging) and `../avatarMath.ts` (pedal and knee maths) are optional
helpers. `retro90s/` is the smallest complete example.
