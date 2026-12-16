# Bike Trainer

[![Buy me a coffee](https://img.buymeacoffee.com/button-api/?text=Buy%20me%20a%20coffee&emoji=&slug=lucavgobbi&button_colour=FFDD00&font_colour=000000&font_family=Cookie&outline_colour=000000&coffee_colour=ffffff)](https://www.buymeacoffee.com/lucavgobbi)

A browser-based indoor cycling app. Pair a smart trainer (FTMS), a power meter (Cycling Power) and a heart-rate strap over Web Bluetooth, then ride GPX routes in a 3D world with the grade sent to your trainer, or follow structured workouts in ERG mode. Record rides and export them as FIT. Everything stays in your browser. Simulated devices are available for use without hardware.

[View on GitHub](https://github.com/lucavgobbi/bike-trainer)

## Quick start

1. Use Chrome or Edge (Web Bluetooth needs a Chromium browser).
2. Open **Options → Sensors** and pair your trainer, or click **Use simulated** to try it without hardware.
3. Open **Options → Routes** and upload a GPX file or pick the demo route, or open **Workouts** and pick or create a workout.
4. Press **Start** (move the mouse to show the controls).
5. Finish with **Stop**, then export the ride as FIT from the summary or **History**.
6. Use **Display** and **General** for the HUD, units, rider weight and FTP.

🇨🇦 Proudly vibe coded in Toronto

## Run

```
npm install
npm run dev
```

Open <http://localhost:5173/bike-trainer/> in **Chrome** (or Edge). Web Bluetooth needs a Chromium browser and HTTPS or `localhost`.

Close the Wahoo app (and Zwift etc.) first — the trainer accepts only one controlling connection.

The 3D world fills the window and the HUD sits on top of it. Everything else lives behind the **Options** button (top right): Sensors, Display, Routes, Workouts, History, General and Advanced. The ride keeps running while Options is open. The Start / Pause / Stop controls float in the centre of the screen and fade out 3 s after the last mouse move, touch or key press while you ride.

## Route mode

1. Open **Options → Sensors** and pair (or use simulated) trainer and power meter.
2. Open **Options → Routes** and load a GPX file (stored in your browser only) or click **Ride demo route**.
3. Press **Start** (with nothing selected, it opens Options on Routes). Speed comes from your power (ride physics) and the trainer's resistance follows the route grade, eased and limited to −10%…+20%.

Close the Wahoo app first, and keep the tab visible: a hidden tab throttles timers and the ride effectively pauses.

## 3D world

Once a route is loaded, the metrics appear over a 3D view of the road (low-poly scenery generated from the route, so it looks the same every time). It needs WebGL; without it a notice appears and everything else, including the 2D route profile, keeps working. A hidden tab stops rendering (and, as above, throttles the ride). Untick **Options → Display → 3D view** to switch it off if your machine struggles; the HUD stays on a plain dark background. Display also sets the HUD layout (all on top, all on bottom, or split), its size, and which items show.

## Extending the renderers

The 3D view is split in two. The **world core** (`src/world/worldCore.ts`) decides everything: the frame loop, the rider's motion, the road, the chase camera and which chunks exist. A **render engine** only draws. Each frame the core rewrites one `FrameState` (`src/world/frameState.ts`: rider pose, camera, time, ride status) and calls `engine.render(frame)`; for each chunk it asks the engine to `addChunk(index)`, and the engine builds it from a `ChunkLayout` (`src/world/layout.ts`: plain data for road strips, dashes and building placements). The contract types are in `src/world/engine.ts`; the full rules are in [`src/world/engines/README.md`](src/world/engines/README.md), so read that before you start.

**Add an engine**

1. Create `src/world/engines/<id>/index.ts` exporting `createEngine({ container, onStatus, themeId })` (see `retro90s/` for the smallest complete example).
2. Add an entry to `ENGINES` in `src/world/engines/registry.ts`: `id`, `name`, `description`, its `themes`, a `defaultThemeId`, and `load: () => import('./<id>/index')`. The lazy import keeps each engine in its own chunk.
3. Put its themes under `src/world/engines/<id>/themes/<theme-id>/`, mapped by id in `themes/index.ts`, and read `themeId` in `createEngine` (an unknown id must give your default).

**Add a theme to an existing engine**

1. Create `src/world/engines/<id>/themes/<theme-id>/index.ts` exporting the engine's theme type (`RetroTheme` or `ModernTheme`) and add it to that engine's `themes/index.ts`.
2. Add its `{ id, name, description }` to the engine's `themes` in `registry.ts`. A test checks the two lists agree.

**Rules**

- No imports from app state, storage or Bluetooth code (`state/`, `ride/rideStore`, `storage/`, `ble/`, `devices/`); `coreBoundary.test.ts` enforces it. The engine only sees what the core hands it.
- No allocation per frame in `render()`: reuse scratch objects. `frame` is reused, so never keep it.
- Dispose everything you create in `removeChunk`, `setWorld(null)` and `dispose()`; `dispose()` must be safe to call twice.
- Be deterministic: same layout, same picture. Use `src/world/rng.ts`, never `Math.random()`.
- No asset files; generate textures in code.

**Test it**

- `registry.test.ts` checks ids, defaults and that registry themes match the theme maps.
- `coreBoundary.test.ts` checks the import rule; `noAlloc.test.ts` checks that frames allocate nothing after warm-up.
- `parity.test.ts` compares the 90s engine against `src/world/__fixtures__/retro90s-parity.json`. It must pass **without** `-u`: never regenerate the fixture to make it pass.
- Write engine tests like the existing ones in `engines/*/engine.test.ts`.

**Try it in the app**: run `npm run dev`, open **Options → Display** and pick your engine and theme from the pickers. Changing either remounts the engine without touching the ride.

## Scripts

- `npm run lint` — lint (oxlint); warnings fail
- `npm test` — unit tests (Vitest)
- `npm run build` — type-check and build to `dist/`
