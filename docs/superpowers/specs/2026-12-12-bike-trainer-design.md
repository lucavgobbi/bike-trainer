# Bike Trainer — Design

Date: 2026-12-12

## Intent and why

A browser-based indoor cycling app that controls a Wahoo KICKR CORE 2 smart trainer, shows a rider avatar moving through a 3D world, and records the ride for upload to Strava.

The owner is building it **to learn the protocols and technologies involved** (Bluetooth LE fitness profiles, 3D rendering, ride physics, FIT files), not because existing apps (Zwift, Rouvy, MyWhoosh) fall short. Learning value matters: protocol code should be written by hand and be readable, not hidden behind a library. The one exception is FIT encoding, where the owner chose a third-party library.

It will be hosted as a static site on GitHub Pages, so other people can use it with their own routes and workouts.

**Who builds it (decided by the owner):** Claude writes the code. The owner learns by reading, running, and inspecting it. So code should be clear and well structured, with short comments where the protocol or the physics isn't obvious from the code (for example, citing the spec field layout next to a byte parser). Only the owner has the hardware, so the plan must include explicit **owner hand-off points** for hardware checks: FTMS control on the KICKR CORE 2 and the 4iiii's Cycling Power Service (milestone 1), riding a real route with SIM resistance (milestone 2), a real Strava upload of an exported FIT file (milestone 4), and an ERG workout on the trainer (milestone 5). Everything else must be testable without hardware, using the simulated devices and unit tests.

## Goals

- Connect to the trainer, a heart-rate strap (Wahoo TICKR), and a crank power meter (4iiii) at the same time, from the browser.
- Two ride modes. Each ride is exactly one of them:
  - **Route mode:** ride a GPX route the user loads. The trainer runs in simulation (SIM) mode, and resistance follows the route's grade. The avatar climbs and descends with the real elevation and follows the real turns.
  - **Workout mode:** ride a structured workout. The trainer runs in ERG mode and holds the target power of each step. The avatar rides a procedurally generated, purely visual road.
- A 3D world with one theme to start, **Waterfront**: water on one side of the road, buildings on the other, boats moving on the water, and other (AI) cyclists on the road.
- Live on-screen data: speed, cadence, power, heart rate, distance, elapsed time, grade (route mode), current step / time left / next step (workout mode).
- Export a finished ride as a **FIT file** with speed, cadence, power, heart rate, elevation, and GPS points (route mode), ready for a manual upload to Strava.

## Non-goals

- Direct upload to Strava. Its OAuth token exchange needs a client secret, which a static site can't keep. File export only.
- Multi-week training plans or calendars. A "training plan" means a single workout.
- Accounts, a backend, sync, or multiplayer. Other riders in the world are AI.
- Safari / iOS support. Web Bluetooth only works in Chromium browsers (Chrome and Edge on macOS, Windows, Linux, Android).
- ANT+.
- More than one world theme in the first version. The architecture must allow more themes later.

## Anti-goals (would make this a failure even if it works)

- The trainer suddenly jumps to a punishing resistance (a GPS elevation spike turning into a 40% grade, or a bad ERG command). Grades must be smoothed and clamped, and resistance changes must be gradual.
- User data (routes, workouts, rides) leaves the browser.
- A ride is lost because the tab reloads or a sensor drops out mid-ride.
- Protocol code is a black box. The Bluetooth layer should be easy to read and should let the user see raw bytes.

## Constraints

- Static hosting (GitHub Pages): no server code. Web Bluetooth needs a secure context (HTTPS or `localhost`). Pairing needs a user click (Chrome's device chooser).
- The trainer allows only one controlling app at a time. The Wahoo app must be disconnected.
- All persistence is in the browser (IndexedDB).

## Approaches considered (UI layer)

Shared across all options: TypeScript, Vite, Web Bluetooth, Three.js used directly, `@garmin/fitsdk` for FIT export, and the core logic (Bluetooth, physics, GPX, workouts, recording) as framework-free TypeScript modules.

1. **React for screens/HUD, Three.js used directly for the world.** Chosen. React is the most transferable thing to learn, and it suits the workout editor. The 3D render loop stays outside React. The HUD must not re-render React on every sensor packet (throttle it, or update it from a store at a capped rate).
2. Svelte for screens, Three.js used directly. Less code, but a smaller ecosystem and less transferable.
3. No framework. Nothing hidden, but the editor and screens become tedious, and you end up hand-rolling a framework.

React Three Fiber was rejected because it hides the render loop the owner wants to learn.

## Decided parts of the design

### Devices and protocols

| Device | Bluetooth service | Used for |
|---|---|---|
| KICKR CORE 2 | Fitness Machine Service (FTMS, 0x1826): Indoor Bike Data 0x2AD2, Control Point 0x2AD9, Machine Status 0x2ADA, Feature 0x2ACC, Supported Power Range 0x2AD8 | Reading power/cadence/speed. Control: Request Control, Start/Resume, Set Indoor Bike Simulation Parameters (grade, wind, Crr, CdA), Set Target Power (ERG) |
| 4iiii power meter | Cycling Power Service (0x1818), Cycling Power Measurement 0x2A63 | Power, and cadence from crank revolution data |
| Wahoo TICKR | Heart Rate Service (0x180D), Heart Rate Measurement 0x2A37 | Heart rate |

- Parse and build all characteristic values by hand in TypeScript (DataView), with unit tests against byte fixtures taken from the specs.
- A **raw-bytes log/inspector** in the UI (a dev panel) shows incoming notifications and outgoing control-point writes in hex, along with the decoded values.
- **Power source selection (decided by the owner):**
  - **Route mode:** when a power meter is connected, its power drives physics and recording by default. The user can choose the trainer's power instead.
  - **Workout mode:** the **trainer's** power is always used for physics, recording, and the actual-vs-target chart, because the trainer holds ERG targets with its own measurement. The power meter is ignored for power (it may still supply cadence). Power match (correcting ERG targets from the power meter) is a possible later feature and is out of scope for now.
  - Cadence comes from the power meter if it reports cadence, otherwise from the trainer.
  - **The UI always shows where each value comes from** (for example, a small source label like "Power · KICKR" or "Power · 4iiii" next to power, cadence, heart rate and speed), so it's never ambiguous which device produced the number on screen.
- **Reconnects:** if a device drops, the app tries to reconnect automatically and keeps the ride running. Missing samples are recorded as gaps, not zeros.
- **Simulated devices:** a fake trainer, HR strap and power meter that produce realistic data (and a manual power slider). This lets the app be developed and demoed without a bike. It's available from the device screen.

### Ride physics (both modes)

- Speed comes from a standard cycling power model: rider power against gravity (grade), rolling resistance, and aerodynamic drag, plus kinetic energy, so the avatar keeps momentum and accelerates on descents with zero power.
- Settings: rider weight, bike weight, FTP, unit system (metric default, imperial toggle).
- The trainer's own speed reading is **not** used for virtual speed. Distance is the integral of the simulated speed.

### Route mode

- The user loads a GPX file (track or route points). The app parses it in the browser and stores it in IndexedDB so it can be ridden again.
- Elevation is smoothed (GPX elevation is noisy). Grade is computed over a distance window and clamped to a safe range before it is sent to the trainer. The trainer only receives a new grade when the value changes meaningfully, and no more than about once per second.
- A **trainer difficulty** setting scales the grade sent to the trainer (the avatar still follows the real grade).
- Descents: the trainer can't push the rider, so resistance drops to its minimum while the physics model makes the avatar speed up.
- An elevation profile with the rider's position is always visible.
- The ride ends at the end of the route, or when the user stops it.

### Workout mode

- A workout is an ordered list of steps: steady (duration + target), ramp (duration + start/end target), and repeat blocks (N × a list of steps). Targets are **% of FTP**.
- The app ships a few built-in workouts. Users can build their own in an editor (add/reorder/delete steps, repeats, a live chart of the workout) and **import Zwift `.zwo` files**. Workouts are stored in IndexedDB.
- The trainer runs in ERG mode with Set Target Power at each step change (and updates along ramps).
- The HUD shows the current step, its target, time left in the step, the next step, and a workout chart with actual power drawn over the target.
- The world shows a procedurally generated, gently rolling road. Its hills are visual only and never change resistance. Speed comes from the same physics model using actual power.
- Each workout step becomes a lap in the exported file.

### 3D world

- Three.js with its own animation loop.
- **Road:** in route mode, the road follows the GPX track: lat/lon projected to local metres, with elevation (smoothed) as height. In workout mode, it follows a generated track. Both feed the same road builder.
- **Themes** are rule sets that place scenery along a road. **Waterfront:** water on one side, buildings on the other, moving boats, and AI cyclists riding at various speeds (they can pass and be passed). Scenery is generated deterministically from the route (seeded), so a route looks the same every time.
- Streaming: build and dispose scenery in chunks around the rider, so long routes stay fast.
- **Avatar:** a simple low-poly cyclist. Pedalling animation is driven by cadence, wheel spin by speed, and the bike pitches with grade and leans in turns.
- **Camera:** chase camera behind the rider that follows the road smoothly.

### Recording and export

- Record at 1 Hz: timestamp, power, cadence, heart rate, speed, distance, elevation, and lat/lon (route mode).
- Recording autosaves to IndexedDB during the ride, so a reload offers to resume or export the unfinished ride.
- The ride is paused when the rider stops pedalling (auto-pause) and can also be paused manually.
- Export with `@garmin/fitsdk` (Encoder): file_id, record messages, lap(s), session, activity.
  - Route mode: sport cycling, sub-sport **virtual_activity**, with GPS points from the GPX so Strava draws the map and doesn't count it on real segments.
  - Workout mode: sport cycling, sub-sport indoor_cycling, no GPS, one lap per step.
- A summary screen after the ride shows totals and charts, with an Export FIT button.

### Milestones (each is usable on its own)

1. **Devices + live dashboard:** pair trainer/HR/power meter (or simulated ones), see live numbers, raw-bytes inspector, manual grade and ERG controls.
2. **Route mode core:** GPX load and storage, smoothing/grade, physics, SIM control, 2D elevation profile with the rider moving along it.
3. **3D world:** road from the route, Waterfront theme, avatar, chase camera.
4. **Recording + FIT export.**
5. **Workout mode:** editor, `.zwo` import, built-in workouts, ERG player, procedural road.
6. **Life in the world:** boats, AI cyclists, polish.

## Risks to check early

- **FTMS on the KICKR CORE 2.** Recent Wahoo firmware exposes FTMS, but this needs to be checked on the actual unit in milestone 1. If FTMS control is missing, fall back to Wahoo's proprietary control characteristic (well documented by open-source projects).
- **The 4iiii model** must advertise the standard Cycling Power Service over Bluetooth. Check in milestone 1.
- **Strava handling of virtual_activity FIT files with GPS:** check with a real upload in milestone 4.

## Left to the builder

- Screen layout and visual style of the HUD and menus.
- Exact physics constants (CdA, Crr defaults), smoothing window, grade clamp range (around −10% to +20% is a sensible start), and ramp/update rates.
- State management approach between core modules and React.
- Test tooling (Vitest is the natural fit with Vite), and how the GitHub Pages deploy is set up (GitHub Actions).
- Low-poly asset approach (procedural geometry vs. small glTF models).
- Which built-in workouts ship.
