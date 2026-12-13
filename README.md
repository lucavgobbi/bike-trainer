# Bike Trainer

A static web app that pairs a smart trainer (FTMS), a power meter (Cycling Power) and a heart-rate strap over Web Bluetooth, shows live metrics with their source device, and controls the trainer (grade / target power). Simulated devices are available for use without hardware.

## Run

```
npm install
npm run dev
```

Open <http://localhost:5173/bike-trainer/> in **Chrome** (or Edge). Web Bluetooth needs a Chromium browser and HTTPS or `localhost`.

Close the Wahoo app (and Zwift etc.) first — the trainer accepts only one controlling connection.

## Route mode

1. Pair (or use simulated) trainer and power meter.
2. Load a GPX file (stored in your browser only) or click **Ride demo route**.
3. Press **Start**. Speed comes from your power (ride physics) and the trainer's resistance follows the route grade, eased and limited to −10%…+20%.

Close the Wahoo app first, and keep the tab visible: a hidden tab throttles timers and the ride effectively pauses.

## 3D world

Once a route is loaded, the metrics appear over a 3D view of the road (low-poly scenery generated from the route, so it looks the same every time). It needs WebGL; without it a notice appears and everything else, including the 2D route profile, keeps working. A hidden tab stops rendering (and, as above, throttles the ride). **Hide 3D view** switches it off if your machine struggles.

## Scripts

- `npm test` — unit tests (Vitest)
- `npm run build` — type-check and build to `dist/`
