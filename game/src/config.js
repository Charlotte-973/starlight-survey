// Starlight Survey: every tuning number, colour and planet definition in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window.
// The star system itself lives in world units (about 5200 across) and the camera follows
// the ship, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** The survey ship: thrust, drift, braking and fuel use. */
export const SHIP = {
  radius: 13,
  accel: 300,
  maxSpeed: 430,
  brake: 300,
  /** Gentle drag, only enough to stop a ship drifting forever. */
  drag: 0.012,
  thrustFuelPerSecond: 3.4,
  brakeFuelPerSecond: 1.2,
};

export const FUEL = { start: 100, max: 100 };
export const HULL = { start: 100, max: 100 };
export const CREDITS = { start: 60 };

/** The mission window, in seconds: the survey must finish before it closes. */
export const MISSION_WINDOW = 720;

/** Scanning: how close you must be, and how long a scan takes while you hold position. */
export const SCAN = { range: 175, seconds: 3.0 };

/** Refuelling at Meridian Station: how close, how fast, and what a unit of fuel costs. */
export const STATION = { orbit: 380, radius: 26, dockRange: 120, fuelPerSecond: 25, creditsPerFuel: 0.2 };

/** The star at the middle of the system: flying inside its heat radius hurts the hull. */
export const STAR = { radius: 120, heatRadius: 300, heatDamagePerSecond: 10 };

/** The asteroid belt: a ring of rocks between Kargath and Lumen. */
export const BELT = { inner: 1150, outer: 1300, rocks: 84 };

/** Drifting ore chunks scattered through the system, worth credits when collected. */
export const ORE = { count: 16, value: 15, pickupRange: 26 };

/** A stranded ship (no fuel, barely moving, far from the station) is lost after this long. */
export const STRANDED_SECONDS = 8;

/**
 * The seven planets of the Aurel system. Each has its own colour, size, orbit, scan value
 * and a line of flavour the discovery log prints when it is scanned. Two carry anomalies
 * that pay a bonus. Angles are the starting positions on their orbits.
 */
export const PLANETS = [
  { name: 'Vermilion', color: '#e2574c', dark: '#8f2f28', radius: 46, orbit: 520, angle: 0.6, value: 120, blurb: 'rust-red deserts, old riverbeds', anomaly: null },
  { name: 'Tessell', color: '#3fb8a6', dark: '#1f6f63', radius: 58, orbit: 780, angle: 2.4, value: 150, blurb: 'a warm ocean world, teal seas', anomaly: null },
  { name: 'Kargath', color: '#e08a3c', dark: '#8a4d1c', radius: 40, orbit: 1040, angle: 4.1, value: 180, blurb: 'amber dunes under twin moons', anomaly: null },
  { name: 'Lumen', color: '#cfe8f5', dark: '#7fa8bd', radius: 52, orbit: 1350, angle: 5.3, value: 200, blurb: 'ice plains that hum at night', anomaly: { text: 'frozen signal beacon', bonus: 100 } },
  { name: 'Zephyra', color: '#6fbf5a', dark: '#3c7a30', radius: 62, orbit: 1680, angle: 1.2, value: 240, blurb: 'jungle canopy, endless green', anomaly: null },
  { name: 'Obsidia', color: '#8a6fd6', dark: '#4a3585', radius: 44, orbit: 2000, angle: 3.3, value: 220, blurb: 'violet crystal caverns', anomaly: { text: 'crystal resonance cache', bonus: 120 } },
  { name: 'Halcyon', color: '#f2c94c', dark: '#a8842a', radius: 84, orbit: 2350, angle: 0.2, value: 300, blurb: 'a ringed giant, golden storms', anomaly: null },
];

/** Pip, the one moon, circles Tessell. */
export const MOON = { name: 'Pip', color: '#d8d8e0', radius: 14, orbit: 110, angle: 1.0 };

export const PALETTE = {
  backdrop: '#05070f',
  space: '#0a0e1e',
  star: '#ffd76a',
  starCore: '#fff3c4',
  text: '#eef1f5',
  muted: '#9aa5bd',
  dim: '#5d6a85',
  panel: 'rgba(10, 16, 32, 0.78)',
  panelBorder: '#2b3a5c',
  fuel: '#4fc3f7',
  credits: '#f2c94c',
  hull: '#7ee081',
  danger: '#e5534b',
  scan: '#7ee0d2',
  logGood: '#8fe3a0',
  logWarn: '#f2c94c',
  logBad: '#ff7a6e',
  navTarget: '#ff9d5c',
  station: '#c9d6ff',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best survey time is kept between visits (this browser only). */
export const BEST_KEY = 'starlight-survey.best-seconds';
