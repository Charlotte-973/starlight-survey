// The screenshot scenes behind ?shot=start|play|discovery|end. Each one plays the real
// rules forward from a fresh world for a fixed number of steps, steered by a simple
// autopilot (the same guideShip steering the mouse nav-target uses): fly to the nearest
// unscanned planet, hold off its surface until the scan completes, refuel at Meridian
// Station when fuel runs low, then move on. The same seed always gives the same frame.
import { SCAN, STEP } from './config.js';
import { EVENT_OVER, EVENT_WIN, guideShip } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const START_SECONDS = 8;
const DISCOVERY_LIMIT_SECONDS = 120;
const END_LIMIT_SECONDS = 900;
/** Fuel below this makes the pilot break off for Meridian Station. */
const REFUEL_BELOW = 32;
/** Fuel the pilot tops up to before leaving the station. */
const REFUEL_TO = 96;
/** How far off a planet's surface the pilot holds while a scan runs. */
const SCAN_HOLD = 95;

/** The nearest planet the pilot has not scanned yet, or null when the survey is done. */
function nearestUnscanned(state) {
  let best = null;
  let bestDist = Infinity;
  for (const planet of state.planets) {
    if (planet.scanned) continue;
    const dist = Math.hypot(state.ship.x - planet.x, state.ship.y - planet.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = planet;
    }
  }
  return best;
}

/**
 * One step of the autopilot: refuel when low, else fly to the nearest unscanned planet
 * and hold off its surface until its scan completes. Returns the thrust control.
 */
function autopilot(state) {
  const ship = state.ship;
  const station = state.station;
  const distToStation = Math.hypot(ship.x - station.x, ship.y - station.y);
  if (state.fuel < REFUEL_BELOW || (state.fuel < REFUEL_TO && distToStation < 160)) {
    return guideShip(ship, station.x, station.y, station.vx, station.vy);
  }
  const planet = nearestUnscanned(state);
  if (planet === null) return { tx: 0, ty: 0, brake: true };
  // A hold point off the planet's surface, on the ship's side, moving with the planet.
  const dx = ship.x - planet.x;
  const dy = ship.y - planet.y;
  const dist = Math.hypot(dx, dy) || 1;
  const hold = planet.radius + SCAN_HOLD;
  const hx = planet.x + (dx / dist) * hold;
  const hy = planet.y + (dy / dist) * hold;
  return guideShip(ship, hx, hy, planet.vx, planet.vy);
}

/**
 * Set `world` to the named scene (start, play, discovery or end; any other name is start)
 * and return the screen to draw over it and the best survey time to show.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  if (name !== 'play' && name !== 'discovery' && name !== 'end') {
    for (let index = 0; index < START_SECONDS / STEP; index += 1) world.stepAmbient(STEP);
    return { screen: SCREEN_TITLE, best: null };
  }
  if (name === 'discovery') {
    const scannedBefore = state.scannedCount;
    for (let index = 0; index < DISCOVERY_LIMIT_SECONDS / STEP; index += 1) {
      const events = world.step(STEP, autopilot(state));
      if (events & EVENT_OVER) break;
      if (state.scannedCount > scannedBefore) {
        // Let the DISCOVERED banner sit for a moment, then take the frame.
        for (let hold = 0; hold < 1.2 / STEP; hold += 1) world.step(STEP, { tx: 0, ty: 0, brake: false });
        break;
      }
    }
    return { screen: SCREEN_PLAY, best: null };
  }
  if (name === 'end') {
    for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
      const events = world.step(STEP, autopilot(state));
      if (events & EVENT_WIN) break;
      if (events & EVENT_OVER) break;
    }
    if (state.won) return { screen: SCREEN_WIN, best: state.elapsed };
    return { screen: state.over !== null ? SCREEN_OVER : SCREEN_PLAY, best: null };
  }
  // Play: fly to the near planets and scan two of them, then hold the frame while the
  // ship still sits beside the second one, so a world worth reaching is in view and the
  // ship is healthy — the belt crossings come later in a real game.
  for (let index = 0; index < 60 / STEP; index += 1) {
    const events = world.step(STEP, autopilot(state));
    if (events & (EVENT_OVER | EVENT_WIN)) break;
    if (state.scannedCount >= 2) break;
  }
  for (let index = 0; index < 4 / STEP; index += 1) {
    const events = world.step(STEP, autopilot(state));
    if (events & (EVENT_OVER | EVENT_WIN)) break;
  }
  return { screen: SCREEN_PLAY, best: null };
}
