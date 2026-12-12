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
