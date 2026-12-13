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
