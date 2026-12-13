# Render Engines — Design

Date: 2026-12-13
Branch: `feat/render-engines`
Builds on: `2026-12-12-bike-trainer-design.md` (milestone 3, the 3D world)

## Intent and why

The 3D world from milestone 3 works but looks deliberately plain: flat-coloured boxes, a grey road strip, a blue water strip. The owner wants it to look more interesting, and wants the rendering to be **pluggable**: a "pick your engine" selector, where today's look is kept as one engine (**"90s games"**) and a new engine (**"Modern"**, stylised) is added next to it.

Why:

- **Look:** a more appealing world to ride through for an hour.
- **Learning** (the project's main purpose, see the base design): how a renderer is separated from simulation, how materials/lighting/shaders produce a style, and how an extension point is designed.
- **Extensibility:** other developers should be able to write a new engine (a folder in this repo plus one registry line) without touching ride logic, smoothing, camera maths or the theme.

## Goals

- A **Graphics** selector in Settings listing the available engines by name with a one-line description. The choice is saved with the other settings and survives reloads.
- Switching engine **mid-ride** works: the ride, recording, trainer control and the rider's position are unaffected; the 3D view swaps over within about a second.
- **"90s games" engine:** today's look, unchanged (same colours, flat Lambert shading, fog, low-poly rider).
- **"Modern" engine, stylised:** clean shapes, soft shadows, a bright palette, cel-style (toon) shading with outlines, simple textures. Polished but simple, like a modern indie game.
- A clear, small, documented **engine interface**: the app's world core computes everything common each frame and hands it to the engine; the engine only draws.
- Every engine shows the rider at exactly the same place and pose for the same ride.

## Non-goals

- Engines loaded at runtime from outside the app (URLs, uploads, plugins). Engines are code in this repo, registered at build time.
- Other styles (grounded realism, moody/atmospheric). The interface must allow them later; they are not built now.
- Boats and AI cyclists (milestone 6) and the workout-mode procedural road (milestone 5). The frame data and layout must have room for them, but nothing is drawn for them now.
- A quality/performance settings screen. Only add a toggle if the Modern engine can't hold the frame-rate target (the owner's earlier rule: "quality setting only if needed").
- Changing the Waterfront layout (what goes where). This work changes how things look, not where they are.

## Anti-goals (would make this a failure even if it works)

- Switching engine disturbs the ride: the rider jumps, the ride pauses, a sample is lost, or the trainer gets a command.
- The rider is in a different place, or pedals out of sync, depending on the engine.
- An engine reads the app's stores, settings or Bluetooth state directly. Engines see only what the core passes them.
- The Modern engine stutters on an ordinary laptop while the trainer is running. A world that drops frames is worse than a plain one.
- Large downloads slow the site: no multi-megabyte texture or model packs.
- Per-frame allocations in the core or in either engine (the M3 rule stands).

## Constraints

- three.js 0.187, used directly (no React Three Fiber), in both engines. A future engine may use something else; the interface must not require three.js.
- Each engine is its own lazy-loaded chunk: a user of one engine never downloads the other engine's code. three.js itself can be a shared chunk.
- Static hosting (GitHub Pages), Chromium only, WebGL fallback stays: with no WebGL, or if an engine fails to start, the 2D profile and ride controls still work.
- TypeScript with `erasableSyntaxOnly` (no constructor parameter properties).
- Tests are written after the implementation and must pass (owner preference: no test-first steps).
- Scenery stays deterministic: the same route gives the same layout in every engine, every time.

## Approaches considered

**A. Shared world core, engines only draw. Chosen by the owner.**
The core owns the frame loop, rider smoothing, road position, chase camera, avatar animation state and chunk streaming decisions. The Waterfront theme produces a *layout* (plain data: strips, building placements), not meshes. Each frame the engine receives one read-only frame state, and it is told which chunks to add or remove. Pros: identical rider placement in every engine, seamless live switching, the hard maths is written and tested once, a future engine needn't use three.js, and it is the clearest structure to read and learn from. Cost: a real refactor of the M3 code before the new engine starts.

**B. One shared three.js scene, engines are "skins".** Engines only swap materials, lights and post-effects. Fastest, but every engine is stuck with the same geometry (no rounded buildings, no outline approach of its own) and no non-three.js engine is possible. Works against "others can write engines".

**C. Engines own everything.** The app passes the raw ride snapshot and each engine does its own smoothing, camera and road maths. Maximum freedom, but the tricky parts are duplicated, the rider can sit in slightly different places per engine, and fixes don't carry over.

## Decided design

### Layers

```
App (React, stores)
  └─ WorldStage (UI): picks engine from settings, mounts the world, shows fallbacks
       └─ World core (no three.js)
            frame loop · WorldSource (ride snapshot, cadence) · RiderMotion · RoadPath
            chase camera · avatar animation state · chunk window · theme → layout
              └─ RenderEngine (one at a time, swappable)
                   "90s games" (three.js)   |   "Modern" (three.js)   |   future engines
```

- **World core** (decided): engine-agnostic TypeScript, no three.js import. It contains what `WorldView.ts` does today minus the drawing: frame loop with generation tokens, snapshot subscription, `RiderMotion`, `roadAt`, chase-camera step, chunk window (`wantedChunks`/`diffChunks`, one build per frame after a jump), avatar animation state (crank angle, wheel angle, pitch and lean via `avatarMath.ts`), WebGL-context and error status handling. It owns its state across engine swaps.
- **Theme → layout** (decided): `Theme.buildChunk` returns layout data instead of `MeshArrays`. For Waterfront: road strip, ground strips, promenade, water strip (each as a lateral span along the chunk's distance range), dash positions, and building placements (distance, length, depth, height, setback, side, colour index). The existing placement maths (`placeBuildings`, water side from seed, bend-inside skipping) is kept as is, so layouts match today's world exactly. Theme also provides a named palette; engines may map palette indices to their own colours.
- **Shared geometry helpers** (decided): today's `meshArrays.ts` builders (`buildStrip`, `boxMesh`, `buildDashes`, `mergeMeshes`) stay available as a library any engine may use to turn layout into vertices. They are helpers, not part of the contract.

### The engine contract

Exact names and field lists are left to the builder; this is the shape and the rules.

- **Registry entry** (static, cheap, in the main bundle): `id`, display `name`, one-line `description`, and `load()` returning a dynamic import of the engine module.
- **Engine module** exports `create({ container })`, which mounts its canvas in the container and returns an engine, or throws if it can't start (no context, unsupported feature).
- **Engine methods:**
  - `setWorld(world | null)`: the road path, the theme's palette and sky/fog hints, and the route seed. `null` clears.
  - `addChunk(index, layout)` / `removeChunk(index)`: the core decides which chunks exist; the engine builds and disposes its own GPU resources for them. The core calls at most one `addChunk` per frame after a jump (unlimited only on the first fill), as today.
  - `render(frame)`: draw one frame.
  - `resize(width, height, pixelRatio)`.
  - `dispose()`: release everything, including the canvas. Idempotent.
  - Status callback for `context-lost` / `restored` / `error`, which the core forwards to the UI as today.
- **Frame state** (one object, reused every frame, read-only for the engine, never kept past the call): time and `dt`; ride status (riding / paused / idle); rider world position, heading, pitch, lean, crank angle, wheel angle, speed, grade, curvature; camera position, look-at point and field of view. A reserved, empty-for-now list for other actors (milestone 6), so adding boats and AI riders later doesn't break existing engines.
- **Rules for engine authors**, written in a short README next to the engines: don't import app stores or settings; don't allocate per frame; dispose everything you create; the same layout must always draw the same way (any decorative extras derived from the seed, never `Math.random()`).

### Engine selection and switching

- **Where:** a "Graphics" dropdown in the Settings panel: engine name plus its description. Saved as a new settings field (sanitised like the others: an unknown or missing id falls back to the default).
- **Default:** "Modern" for everyone, including existing users (the owner's call to make the new look the point). *Builder's/captain's call, flagged for the owner.*
- **Live switch:** the core keeps running; the old engine is disposed, the new one is loaded (lazy import), created, given `setWorld`, and gets every currently live chunk **in one go** (like the first fill after `setRoute`; the one-chunk-per-frame rule applies only to riding-time streaming). A short hitch at the moment the user switches is acceptable; gaps in the scenery are not. The view may show a blank stage while the engine's code loads; the HUD and ride are unaffected. *Captain's call.*
- **Failure:** if the chosen engine fails to load or start, fall back to "90s games" for this session, with a short notice ("Modern graphics couldn't start; using 90s games"). The saved setting is **not** rewritten, so a one-off failure doesn't lose the choice; the next page load tries the chosen engine again. The dropdown keeps showing the chosen engine, with a line under it saying which one is actually running. If "90s games" also fails, today's "3D view unavailable" notice. *Captain's call.*
- **Context loss:** the engine owns the canvas, so it is the only source of `context-lost` / `restored` events and reports them through its status callback. On `restored` the core disposes and re-creates the engine through the same path as a live switch (create, `setWorld`, replay live chunks), so engines don't need a separate rebuild path. A render-time error is handled like a start failure. *Captain's call.*
- **No WebGL:** the Graphics dropdown is still shown in Settings, disabled, with "3D view unavailable in this browser". *Captain's call.*

### Avatar animation: core vs engine

Everything that decides the rider's pose lives in the core, including the smoothing that `Avatar.update` does today (pitch and lean damping, crank and wheel integration, via `avatarMath.ts`). The frame state carries the final, already-smoothed values. Engines only turn those numbers into their own geometry (for example, leg positions from the crank angle using `pedalPosition`/`solveKnee`, which stay shared helpers). This is what guarantees the same pose in every engine. *Captain's call.*

### "90s games" engine

Today's renderer moved behind the contract: flat Lambert materials, vertex-coloured boxes, fog, hemisphere + directional light, the current avatar. It must look the same as before the refactor.

**Parity check:** before anything moves, a characterization test records the current world for a fixed route and seed: scene background and fog values, light types/colours/intensities, material types and colours, and per-chunk mesh vertex/index counts plus a checksum of positions and colours. The same test must pass against the "90s games" engine after the refactor. The owner's visual check is the final gate. Its existing behaviour tests (dispose ledger, no per-frame allocations, avatar) move with it. *Captain's call.*

### "Modern" engine (stylised)

The look, decided by the owner: clean shapes, soft shadows, a bright palette, cel-style outlines. Within that, the builder decides the specifics. Expected ingredients:

- **Shading:** toon materials (a few hard light steps) with a bright, slightly saturated palette of its own.
- **Outlines:** dark outlines on buildings, the rider and the road edge (inverted-hull or a post-process edge pass; builder's choice, whichever holds the frame rate).
- **Light and shadow:** one sun with soft shadows, with the shadow area following the rider so it stays sharp nearby and cheap.
- **Sky:** a gradient sky (horizon to zenith) instead of a flat colour, with matching distance fade.
- **Water:** stylised and gently animated (moving wave bands or ripples, a foam line along the promenade edge).
- **Textures:** small, **generated in code** at startup (canvas or shader), not downloaded: asphalt grain with edge lines, paving on the promenade, window grids on buildings scaled to their size, a soft grass pattern. No external asset files, so no licensing or download-size questions.
- **Buildings:** the same footprints and heights as the layout, given more character: roof variations, window grids, a ground-floor band. All derived from the layout and seed.
- **Decorative extras** allowed when deterministic from seed and layout and never on the road: e.g. trees or lamp posts along the promenade, a railing at the water's edge.
- **Rider:** a smoother low-poly cyclist in the same style, driven by the same frame data (pose, crank, wheels, pitch, lean).

**Performance target (decided):** hold 60 fps at 1080p on an ordinary integrated-GPU laptop. If it can't, reduce effects inside the engine first; only then consider a quality toggle.

**How it's checked:** agents can't measure the owner's GPU, so the plan builds cheap-first (inverted-hull outlines rather than a full-screen edge pass, one shadow map of modest size following the rider, pixel ratio capped as today) and adds a small frame-time readout (average fps and worst frame over the last few seconds) to the existing dev panel. The owner reads it during the visual check; if it misses the target, an effect-reduction task follows. *Captain's call.*

### Testing

- Core: the existing motion, road, camera, chunk-window and frame-loop tests keep passing after the move, plus tests that frame state matches what M3 computed, and that an engine swap doesn't reset motion or camera.
- Contract: a fake engine records calls, proving the core calls `setWorld`/`addChunk`/`removeChunk`/`render`/`dispose` in the right order, including mid-ride swaps and failure fallback.
- Layout: Waterfront layout tests (same placements as today for fixed seeds).
- Each engine: build/dispose ledger (every geometry, material and texture created is disposed), no per-frame allocations, behaviour with an injected fake renderer as in M3.
- Settings: the new field round-trips and sanitises.
- An owner visual check in Chrome for the Modern look and for switching mid-ride.

## Left to the builder

- Exact names of types, files and folders (e.g. `src/world/core/`, `src/world/engines/retro90s/`, `src/world/engines/modern/`).
- Exact layout data shapes, as long as layouts are plain data and match today's placements.
- Outline technique, toon step count, palette, sky and water shader details, and texture generation approach.
- Which decorative extras the Modern engine adds.
- Whether the engine instance or the core owns the `<canvas>` element (the contract above assumes the engine).
- How to break the work into tasks (the refactor and "90s games" parity first is the natural order).
