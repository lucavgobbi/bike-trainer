# Bike Trainer

A static web app that pairs a smart trainer (FTMS), a power meter (Cycling Power) and a heart-rate strap over Web Bluetooth, shows live metrics with their source device, and controls the trainer (grade / target power). Simulated devices are available for use without hardware.

## Run

```
npm install
npm run dev
```

Open <http://localhost:5173/bike-trainer/> in **Chrome** (or Edge). Web Bluetooth needs a Chromium browser and HTTPS or `localhost`.

Close the Wahoo app (and Zwift etc.) first — the trainer accepts only one controlling connection.

## Scripts

- `npm test` — unit tests (Vitest)
- `npm run build` — type-check and build to `dist/`
