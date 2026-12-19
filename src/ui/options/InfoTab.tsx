/** What each HUD item shows on a route ride and on a workout. Choose the items and where they sit in Display. */
export default function InfoTab() {
  return (
    <section aria-label="Info" className="info">
      <header>
        <h2>What the HUD shows</h2>
        <p>
          Route rides and workouts use the same HUD, minus the items that only make sense in one mode. Each tile’s caption names
          the value and where it comes from. Choose the items and the layout in Display.
        </p>
      </header>

      <div>
        <h3>Live sensors (both modes)</h3>
        <dl>
          <dt>Power (W)</dt>
          <dd>
            Route: your preferred power source (Sensors), or the other one when it has no fresh reading. Workout: always the
            trainer, since it holds the target in ERG.
          </dd>
          <dt>Cadence (rpm)</dt>
          <dd>From the power meter, or the trainer when there is none.</dd>
          <dt>Speed</dt>
          <dd>
            During a ride, the speed worked out from your power, weight and the grade (Ride physics). With no ride running, the
            trainer’s own speed.
          </dd>
          <dt>Heart rate (bpm)</dt>
          <dd>From the heart-rate strap.</dd>
        </dl>
        <p className="muted">A value with no reading for 3 seconds shows as “—”, so a dropped sensor never leaves a frozen number.</p>
      </div>

      <div>
        <h3>Ride</h3>
        <dl>
          <dt>Grade (%), route only</dt>
          <dd>The grade of the road at your position, from the GPX.</dd>
          <dt>Trainer grade (%), route only</dt>
          <dd>
            The last grade the trainer accepted. It shows “—” until the trainer takes the first 0% that starts simulation.
          </dd>
          <dt>Distance</dt>
          <dd>Distance ridden, from ride physics.</dd>
          <dt>Elapsed</dt>
          <dd>Riding time. It stops while the ride is paused.</dd>
        </dl>
        <p className="muted">Trainer grade often differs from Grade, on purpose:</p>
        <ul>
          <li>The route grade is scaled by trainer difficulty (General): at 50%, a 10% climb is sent as 5%.</li>
          <li>It is limited to −10% … +20%.</li>
          <li>It changes by at most 2% a second, so a sudden 8% ramp takes about 4 seconds to arrive.</li>
          <li>Changes smaller than 0.3% are not sent.</li>
        </ul>
      </div>

      <div>
        <h3>Progress</h3>
        <dl>
          <dt>Elevation, route only</dt>
          <dd>The route’s profile with your position on it, and how far you are: distance ridden of the total, and percent.</dd>
          <dt>Workout, workout only</dt>
          <dd>
            The current step and its target in watts and percent of FTP (or Free ride), the time left in the step, the next step,
            the total time left, and the intensity, which scales every target (change it with − and + on the ride controls).
            “Waiting for trainer…” shows until the trainer accepts ERG. The chart draws the target steps with your power over them.
          </dd>
        </dl>
      </div>

      <div>
        <h3>Optional</h3>
        <dl>
          <dt>Frame stats</dt>
          <dd>Frames per second and render timings under the top row. Turn them on in Advanced.</dd>
        </dl>
      </div>
    </section>
  )
}
