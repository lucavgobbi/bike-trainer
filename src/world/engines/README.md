# Render engines

An engine draws the world; it decides nothing about it. The world core (`../worldCore.ts`) owns the frame loop,
the rider's motion, the road position, the chase camera, the rider's pose smoothing and which chunks exist. Each
frame it rewrites one `FrameState` and calls `engine.render(frame)`.

## The contract

- `../engine.ts`: `RenderEngine` (`setWorld`, `addChunk(index)`, `removeChunk`, `render`, `resize`, `dispose`),
  `EngineModule` (`createEngine({ container, onStatus, themeId })`, may throw), `EngineInfo` (registry entry, with
  its `themes` and `defaultThemeId`) and `ThemeInfo`.
- `../frameState.ts`: what `render()` receives (rider pose and position, camera, time, ride status, `actors`).
- `../layout.ts`: `ChunkLayout`, the plain-data description of a chunk (strips, dashes, building placements).
- `setWorld({ path, seed })` carries the road (`path.lengthM` is the route length) and the route seed. The core knows
  no theme: `addChunk(index)` makes the engine build that chunk from its own theme.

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
2. Add one entry to `ENGINES` in `registry.ts` with `load: () => import('./<id>/index')`, its `themes` (static
   `{ id, name, description }` metadata) and a `defaultThemeId`. Each engine is its own lazy chunk, so nobody
   downloads an engine they do not use.
3. Read `opts.themeId` in `createEngine`; an id you do not know must give your default theme (the core already
   resolves it, but be safe).

## Themes

Themes belong to engines: an engine lists the themes it supports and the Settings panel lets the user pick one from
the chosen engine's list (remembered per engine in `graphicsThemes`). Changing the theme remounts the engine through
the same path as an engine swap (full chunk replay); ride state is untouched. The core never imports a theme.

Theme code lives under the engine and loads with it: `engines/<id>/themes/<theme-id>/`, with `engines/<id>/themes/index.ts`
mapping ids to theme modules. Engine-level code (renderer, lighting, rider, base textures, chunk plumbing) stays out
of the theme; engines may import shared, engine-agnostic helpers (such as `../themes/waterfrontLayout.ts`, the
Waterfront road, water and building placement maths) but never each other.

To add a theme to an engine:

1. Create `engines/<id>/themes/<theme-id>/index.ts` exporting the engine's theme type, and add it to the engine's
   `themes/index.ts` map.
2. Add the theme's `{ id, name, description }` to that engine's `themes` in `registry.ts` (a test checks the two agree).

What a theme module supplies:

- `retro90s` (`RetroTheme`, `retro90s/theme.ts`): `buildLayout(path, chunkIndex, seed)` (a `ChunkLayout`), the
  palette (sky, fog, building colours) and fog distances.
- `modern` (`ModernTheme`, `modern/theme.ts`): `buildLayout`; `buildScenery(path, layout, seed)`, the chunk's meshes
  as `SceneryLayer`s (mesh, material key, outline, shadow flags); `sky` (colours, skyline layers, seed);
  `fogNear`/`fogFar`; and `createMaterials(ctx)`, the theme's materials plus an allocation-free `update(timeS)` that
  animates them each frame (water time, boat bob). The engine disposes those materials.

Modern's themes: `waterfront` (the default: quay, boats, palms, city skyline) and `countryside` (patchwork fields, hedges
and fences, farmsteads, animals that nod in the vertex shader, wind turbines turning in the vertex shader, hill
layers). A theme that animates something feeds `update(timeS)` one shared time uniform and sets per-vertex attributes
through `SceneryLayer.extraAttributes`; a theme with its own textures makes them from `ctx.makeCanvas` and frees them in
`ThemeMaterials.dispose`. Keep a chunk to 16 meshes (outlines included) by merging per kind.

The usual rules still apply inside a theme: deterministic from the seed, nothing decorative on the road, no per-frame
allocation, no asset files.

`../meshArrays.ts` (strips, boxes, dashes, merging) and `../avatarMath.ts` (pedal and knee maths) are optional
helpers. `retro90s/` is the smallest complete example.
