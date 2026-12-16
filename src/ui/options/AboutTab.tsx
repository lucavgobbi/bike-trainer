import { GithubIcon } from '../icons'

const GITHUB_URL = 'https://github.com/lucavgobbi/bike-trainer'
const COFFEE_URL = 'https://www.buymeacoffee.com/lucavgobbi'

export default function AboutTab() {
  return (
    <section aria-label="About" className="about">
      <header>
        <h2>Bike Trainer</h2>
        <p>
          A browser-based indoor cycling app. Pair a smart trainer, power meter and heart-rate strap over Web Bluetooth, then ride
          GPX routes in a 3D world with the grade sent to your trainer, or follow structured workouts in ERG mode. Record rides and
          export them as FIT. Everything stays in your browser.
        </p>
      </header>
      <div>
        <h3>Quick start</h3>
        <ol>
          <li>Use Chrome or Edge (Web Bluetooth needs a Chromium browser).</li>
          <li>Open Sensors and pair your trainer, or click Use simulated to try it without hardware.</li>
          <li>Open Routes and upload a GPX file or pick the demo route, or open Workouts and pick or create a workout.</li>
          <li>Press Start (move the mouse to show the controls).</li>
          <li>Finish with Stop, then export the ride as FIT from the summary or History.</li>
          <li>Use Display and General for the HUD, units, rider weight and FTP.</li>
        </ol>
      </div>
      <div className="about-links">
        <a className="github" href={GITHUB_URL} target="_blank" rel="noopener noreferrer">
          <GithubIcon />
          View on GitHub
        </a>
        <a className="bmc" href={COFFEE_URL} target="_blank" rel="noopener noreferrer">
          <span aria-hidden="true">☕</span>
          Buy me a coffee
        </a>
      </div>
      <p className="muted">🇨🇦 Proudly vibe coded in Toronto</p>
    </section>
  )
}
