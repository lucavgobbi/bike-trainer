# Hardware check — milestone 1

Setup: Wahoo app closed. Run `npm run dev`, open `http://localhost:5173/bike-trainer/` in Chrome.
Fill in each result field, then share this file.

Date: 2026-12-12  Chrome version: ____  OS: ____

**Owner summary (2026-12-12):** the app works with the real hardware and connects to the devices. Per Task 10 Step 3, FTMS control is treated as working, so milestone 2 (route mode core) proceeds without a Wahoo-proprietary-control task. Per-item details below can still be filled in.

## 1. Trainer pairing
Click **Pair** on the Trainer row. The KICKR CORE 2 appears in the picker and connects.
- Device name shown: ____
- Result (pass / fail): ____

## 2. Capabilities
- Capabilities line (SIM ✓/✗ · ERG ✓/✗ · power range): ____
- Hex of the Feature read (copy from the byte inspector): ____
- Result: ____

## 3. Live metrics from the trainer
While pedalling, power, cadence and speed update, labelled with the KICKR.
- Result: ____
- Notes: ____

## 4. Grade control
Grade slider to +5% → resistance clearly increases. Back to 0% → it eases.
- Resistance change felt: ____
- Any `controlNotPermitted` or other error shown: ____
- Result: ____

## 5. ERG
ERG 150 W → trainer holds about 150 W as you change cadence. Then 250 W.
- Held 150 W: ____
- Held 250 W: ____
- Result: ____

## 6. Power meter (4iiii)
Pair the 4iiii. It appears in the picker (so it advertises the Cycling Power Service), and power and cadence show `· 4iiii`.
- Appeared in picker: ____
- Power and cadence labelled 4iiii: ____
- Typical difference from KICKR power: ____
- Result: ____

## 7. Heart rate (TICKR)
Pair the TICKR → heart rate shows.
- Result: ____

## 8. HR dropout and recovery
Turn off the HR strap or walk away → `reconnecting…`, HR shows `—`, and it recovers when back in range.
- Showed `reconnecting…`: ____
- HR showed `—`: ____
- Recovered: ____
- Result: ____

## Other observations
____

---

# Hardware check — milestone 2 (route mode)

Same setup as milestone 1: Wahoo app closed, `npm run dev`, Chrome at `http://localhost:5173/bike-trainer/`. Keep the tab visible and in front for the whole ride.

## 1. Load a real GPX
Load a route you know (ideally with a climb and a descent). It appears in the list, the profile looks like the real route, and it is still there after a page reload.
- Route and size: ____
- Profile looks right: ____
- Still there after reload: ____
- Result: ____

## 2. Start and write rate
Start with the KICKR (and the 4iiii if you like). In the byte inspector, filter to the trainer: the first write is Set Simulation with grade 0. Then writes arrive no faster than about once per second and each grade differs from the last by no more than 2 points.
- First write was grade 0: ____
- Write rate: ____
- Largest step between writes: ____
- Result: ____

## 3. Climb
Resistance rises smoothly, with no sudden jump.
- Any abrupt moment, and the HUD gradient then: ____
- Result: ____

## 4. Descent
Resistance drops to its minimum and the speed rises while you coast.
- Too light or too heavy compared with Zwift/MyWhoosh: ____
- Result: ____

## 5. Speed realism
Ride about 2 minutes steady on the flat at a known power.
- Power: ____
- Speed shown: ____
- Rider / bike weight settings: ____
- Plausible: ____
- Result: ____

## 6. Trainer difficulty at 50%
The trainer's resistance feels about half on a climb, while the HUD grade stays the real grade.
- Resistance felt: ____
- HUD grade stayed real: ____
- Result: ____

## 7. Stop and finish
Stop mid-climb: the resistance returns to flat (0%) within a couple of seconds. Let a short route finish: same.
- Stop: ____
- Route finish: ____
- Result: ____

## 8. Power fallback
Switch the preferred source Power meter ↔ Trainer: the Power tile source label changes and physics keeps working. Turn the power meter off mid-ride: power falls back to the trainer after about 3 s.
- Label changed: ____
- Fallback after power meter off: ____
- Result: ____

## 9. Trainer dropout
Toggle the trainer off and on (or walk the bike out of range). The ride continues, and after it reconnects the grade follows the route again. Also try starting a ride while the trainer is still reconnecting: it should pick up resistance within about a second of connecting.
- Ride continued during dropout: ____
- Grade followed the route after reconnect: ____
- Start while reconnecting: ____
- Result: ____

## 10. Imperial units
Switch the unit system to imperial: speed `mph`, distance `mi`, elevation `ft`, weights `lb`.
- Result: ____

## 11. Reaction speed and tuning
Any step that felt too slow to react (the 2%/s limit) or too jumpy: record it. These constants (`MAX_STEP_PCT`, `SEND_INTERVAL_MS`, the smoothing windows, `SPIKE_GRADE_PCT`) are meant to be tuned from this feedback.
- Too slow: ____
- Too jumpy: ____

## 12. Pause mid-climb
Pause mid-climb: resistance drops to flat (0%) within a couple of seconds; on Resume it ramps back to the route grade at no more than 2 points per second. Does releasing on pause feel right, or should pause keep the resistance?
- Dropped to 0% within a couple of seconds: ____
- Resume ramp (no more than 2 points per second): ____
- Release on pause feels right, or keep resistance: ____
- Result: ____

## Other observations (milestone 2)
____

**Owner summary (2026-12-12):** basic tests only — route mode appears to work. The detailed items below are still open and feed later tuning follow-ups; milestone 3 proceeds.


# Hardware check — milestone 3 (3D world)

Setup: `npm run dev`, Chrome at `http://localhost:5173/bike-trainer/`. Use simulated devices unless a step says otherwise. Fill in each result field, then share this file.

Date: ____  Chrome version: ____  OS: ____  GPU / display refresh rate: ____

## 1. First look
"Ride demo route" with simulated devices: the full-window 3D view appears with a road, water on one side, buildings on the other, and the avatar visible from behind. The metric tiles and ride HUD sit over it, and the ride controls (Start/Pause/Stop) float in the centre and fade after 3 s. Everything else lives in the Options tabs.
- 3D view appears behind the HUD (pass / fail): ____
- Which side is the water: ____
- Result: ____

## 2. Rider moves (manual browser check)
Press Start: the rider moves along the road and the distance and elapsed tiles advance. Stop: the rider stops and the stage stays up.
- Rider moves while riding: ____
- Rider stops on Pause and Stop: ____
- Result: ____

## 3. Smoothness
Ride for a minute. Motion looks smooth at your display's refresh rate with no 4 Hz stutter. Record the frame rate (DevTools → Rendering → Frame rendering stats).
- Display refresh rate: ____
- Frame rate: ____
- Result: ____

## 4. Avatar
Legs pedal in step with the cadence readout (use the sim cadence slider if available); wheels spin faster at higher speed and stop when you pause; the bike pitches up on the 8% climb and down on the −11% descent; it leans on a real GPX with curves.
- Pedalling matches cadence: ____
- Wheels follow speed and stop on pause: ____
- Pitch on climb and descent: ____
- Lean in turns (real GPX): ____

## 5. Camera
Follows the road smoothly, swings gently into turns, no sudden jumps at crests, nothing clips into buildings.
- Result: ____
- Any motion-comfort problem: ____

## 6. Repeatability
Reload and ride the same real GPX again: the scenery looks identical (same buildings in the same places).
- Result: ____

## 7. Long route / memory
With a real GPX of 30 km or more (or the demo at fast sim speed), ride 10 minutes. Chrome Task Manager (Shift+Esc): GPU memory and JS memory stay flat, not growing.
- Start values (GPU / JS): ____
- End values (GPU / JS): ____
- Result: ____

## 8. Hidden tab
Switch to another tab for 60 s and come back: the rider hasn't jumped or sped along, rendering resumed, and the tab's CPU use while hidden is near zero (Activity Monitor / Task Manager).
- Rider position after returning: ____
- CPU while hidden: ____
- Result: ____

## 9. HUD readability
The numbers are readable over bright sky, water and buildings at your normal viewing distance; the floating Start/Pause/Stop controls are not covered; on a narrow window (under 700 px) the tiles go to two columns and are still readable.
- Result: ____

## 10. No WebGL fallback (manual browser check)
Turn WebGL off (chrome://flags → disable hardware acceleration, or launch Chrome with `--disable-gpu --disable-software-rasterizer`) and reload: the "3D view unavailable" notice appears at the top (in flow, not over the HUD), the metric tiles and ride HUD sit on the plain dark background, and the 2D route profile, route loading, Start/Pause/Stop and the ride all still work.
- Notice shown: ____
- 2D profile and ride work: ____
- Result: ____

## 11. 3D view toggle
With WebGL on, untick Options → Display → 3D view: the world disappears, the HUD stays on a plain dark background and the ride keeps going; ticking it again brings the world back at the rider's position. Also reload with a route selected a few times (React StrictMode mounts twice in dev): no console errors about WebGL contexts.
- Result: ____

## 12. Weak GPU / second device (if you have one)
Frame rate on the weaker machine, and whether turning off Options → Display → 3D view is enough of an escape hatch.
- Result: ____

## 13. Self-overlapping routes (known limitation)
If you have a GPX that loops back close to itself (a figure of eight or an out-and-back on the same road), note whether scenery or the camera clips into the other part of the road.
- Result: ____

## 14. Look and feel
Anything that looked wrong, ugly or too repetitive (scenery density, colours, road width, water level on climbs).
- Notes: ____

## Other observations (milestone 3)
____

Tuning changes (chunk sizes, fog, camera constants, scenery density) go in as small follow-ups before the milestone 4 plan.

## Render engines — visual check

Setup: `npm run dev`, Chrome, load a route (the demo route is fine) and start a ride (the sim trainer is enough). Settings → Graphics lists "Modern" and "90s games". The dev panel at the bottom of the page shows `Graphics: <engine> · <fps> fps · worst <ms> ms (last 3 s)`. Fill in each result; "pass / fail" plus a line on anything odd.

### A. Modern look
- Toon shading with three flat tone bands, a dark outline on buildings, the rider and the kerbs, a sky gradient, textured road / promenade / grass / building windows.
- Trees, lamp posts and the railing never stand on the road; kerbs run along both road edges and meet the road on bends.
- Animated water with a foam band against the quay wall; the promenade sits just above the water.
- Result: ____  Notes: ____

Only checkable in real WebGL (the automated tests use a fake renderer, so none of these has been seen yet):
- **Soft shadow edges.** Shadows near the rider are soft, not jagged or banded (`shadow.radius` PCF, 2 texels), with no acne on the road or buildings and no shimmer while the rider moves; the shadow box edge (±60 m) is not visible under the fog.
  - Result: ____
- **Outline thickness.** Building outlines (0.12 m) read as a clean line, not a thick border; the rider's body outline (0.015 m) and the thinner outline on the frame, tyres and shins (0.006 m) keep the bike readable, not black; no gaps or spikes at building corners, roof edges, parapets or gable roofs.
  - Result: ____
- **Foam at the quay wall.** The foam band is visible along the water edge beside the promenade (look ahead along the quay, and from a crest), the wall looks like paving, and the water shows no gap against it.
  - Result: ____
- **Water shimmer in the distance.** The wave bands fade to a flat colour with distance and do not sparkle or crawl when the camera moves.
  - Result: ____
- **Sky gradient vs fog colour.** The horizon colour of the sky matches the fog colour, so distant buildings fade into the sky with no visible seam or band.
  - Result: ____
- **Window grid alignment.** Window rows start at street level and line up on the ground-floor band; windows are upright on every side of a building (look at both sides of the street); roofs, parapets and gables show no windows.
  - Result: ____
- **Brightness and clipping.** Lit white-ish facades, the road markings and the sunlit side of buildings are bright but not blown out to flat white (there is no tone mapping).
  - Result: ____

### B. 90s games
- Looks exactly as before this feature: flat colours, blocky buildings, the low-poly rider, no outlines, no shadows.
- Result: ____

### C. Switching
- Switch engines in Settings mid-ride: the rider does not jump or reset, the ride, distance, and trainer resistance are unaffected, and the camera does not snap.
  - Result: ____
- Click the Graphics dropdown several times quickly: only the last choice ends up drawn, there is never a second canvas, and there are no console errors.
  - Result: ____
- Reload the page: the saved choice is kept and the first frame already uses it (no flash of the other engine).
  - Result: ____
- With a saved engine and storage slow to open (hard to force; just reload a few times): the 3D view still appears within about 1.5 s.
  - Result: ____

### D. Frame rate
Read the fps line while riding at 1080p, for each engine, and note the worst frame.
- Modern: ____ fps, worst ____ ms
- 90s games: ____ fps, worst ____ ms
- Target: 60 fps or better at 1080p; note the GPU and whether the worst frames come when chunks stream in.
- Result: ____

# Hardware check — milestone 5

## Milestone 5 — ERG workout on the KICKR CORE 2

Setup: Wahoo app closed, trainer paired, FTP set in Settings. Pick a workout in **Workouts**, press **Start**. Set your own FTP first: every target below is a percentage of it.

- **Targets hold.** On a steady step, the trainer's power stays within ±5 W of the HUD target at steady cadence.
  - Result: ____
- **Step up is smooth.** At a step from easy to hard (e.g. Sweet Spot 3×10 into the first interval) resistance climbs over a few seconds, at most 50 W per second, with no jolt.
  - Result: ____
- **Pause drops to easy spin.** Pause mid-interval: resistance falls at once to about 50 W. Resume ramps back up smoothly, never a jump.
  - Result: ____
- **Skip and intensity.** Skip step moves to the next step with a smooth change. Intensity − / + changes targets in 5 % steps (and a ramp's both ends); increases are gradual, decreases immediate.
  - Result: ____
- **Trainer unplugged / turned off mid-interval.** The HUD shows "Waiting for trainer…" and the workout clock holds. After reconnecting, resistance ramps up from where the trainer is (or 50 W), never straight to the target.
  - Result: ____
- **End of workout.** When the last step finishes (and on Stop) the trainer returns to the flat-road feel (SIM, 0 % grade), not a held ERG load.
  - Result: ____
- **Free ride step** (from an imported file or the editor): the trainer feels like a flat road, and the next ERG step ramps in gently.
  - Result: ____
- **`.zwo` import of a real Zwift file.** Import one of your own Zwift workouts: the chart looks like the Zwift preview, durations match, and the "ignored N elements" note makes sense (text events, cadence targets).
  - Result: ____
- **Generated road.** The scenery moves with your speed; hills on screen never change resistance. If you outrun the road (more than about 20 m/s on average) you stop at its end while the workout carries on.
  - Result: ____
- Notes: ____

## UI reorganization — visual check

Setup: `npm run dev`, Chrome on your real screen, simulated devices are enough. Load the demo route from **Options → Routes** and start a ride.

- **Full screen.** The 3D world fills the whole window with no scrollbars; the HUD sits on top of it. With **Options → Display → 3D view** off, the same screen is plain dark with the HUD still showing.
  - Result: ____
- **HUD placement.** With the frame stats on (Options → Display), the FPS readout sits right under the top tile row, or at the very top in the bottom layout. The elevation chart (route) or workout panel (workout) sits right above the bottom tile row, or at the very bottom in the top layout, and the elevation chart spans the full width.
  - Result: ____
- **Layouts and sizes.** In **Options → Display** try all three layouts (all on top, all on bottom, split) and all three sizes (small, medium, large) mid-ride. The ride does not pause or stutter and the 3D view does not flicker or reset. Hide a few HUD items and see them go.
  - Result: ____
- **Controls fade.** While riding, the centre Pause / Stop controls fade about 3 s after the last mouse move, touch or key press, and come back on mouse move or any key. They stay up before Start and while paused. A key press while they are hidden only brings them back; it does not press Pause.
  - Result: ____
- **Options over a running ride.** Open Options mid-ride, switch tabs, open the workout editor from **Workouts** (Esc closes only the editor), then close with ✕, Esc and a backdrop click. The ride keeps going underneath.
  - Result: ____
- **Icon colours readable.** Options is a burger icon. Add (green +), upload (blue arrow, GPX and .zwo import), remove (red bin), close (grey ✕) and cancel (grey ↩, amber on hover) are readable over the HUD, the Options panel and the summary card. Delete needs two clicks: the first turns it solid red.
  - Result: ____
- **Summary and banners.** Finishing a ride shows the summary as a card 80 px from the top that scrolls inside itself on a short window; every dialog has its ✕ in the top-right corner. Opening a ride from **History** closes Options and shows its card. The "Unfinished ride" banner sits at the top.
  - Result: ____
- Notes: ____

# Hardware check — milestone 4

## Milestone 4 — Strava upload

Setup: trainer, power meter and HR strap paired. Ride one route ride and one workout ride, finish each, press **Export FIT** on the summary, then upload both files to Strava by hand (Upload activity → file).

- **Route ride on Strava.** Sport is a virtual ride, the map shows the route, laps (one), power / heart rate / cadence graphs and elevation are there, and it is **not** matched to real segments.
  - Result: ____
- **Workout ride on Strava.** Indoor cycling with no map, one lap per step ridden (a skipped step's lap is short), power / heart rate / cadence graphs.
  - Result: ____
- **Numbers match.** Moving time, elapsed time, distance, average power, NP and average heart rate on Strava are close to the in-app summary.
  - Result: ____
- **Pauses.** Pause (and, on a route ride, stop pedalling for a few seconds) mid-ride: Strava's moving time excludes the pause, elapsed time includes it, and there are no zero-power spikes.
  - Result: ____
- **Sensor dropout.** Switch the HR strap (or power meter) off for 20 s: the graph shows a gap, not a drop to zero.
  - Result: ____
- **Reload mid-ride.** Reload during a ride, then reconnect devices: the banner "Unfinished ride from HH:MM" appears. **Save** opens a summary with the ride so far and it exports; **Discard** removes it.
  - Result: ____
- **Rides list.** The finished ride appears in **Rides** (date, name, duration, distance); Open, Export FIT and Delete (two clicks) work, also after a reload.
  - Result: ____
- **File name.** Looks like `2026-12-14-1830-<ride-name>.fit`.
  - Result: ____
- Notes: ____
