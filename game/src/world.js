// The game's rules and state, with no drawing and no browser in it: the Aurel star system
// (star, seven planets, a moon, a station, an asteroid belt, drifting ore), the survey ship
// with thrust-and-drift physics, scanning, fuel, credits, hull, the mission clock and the
// discovery log. step() advances one fixed step and returns what happened as bit flags, so
// the caller can react (sound, announcements) without the world knowing about screens.
// guideShip() is the same steering helper the mouse nav-target and the screenshot
// autopilot both use: a proportional controller that chases a point and matches its motion.
import { BELT, CREDITS, FUEL, HULL, MISSION_WINDOW, MOON, ORE, PLANETS, SCAN, SHIP, STAR, STATION, STRANDED_SECONDS } from './config.js';
import { randomRange } from './random.js';

export const EVENT_SCAN = 1;
export const EVENT_PICKUP = 2;
export const EVENT_HIT = 4;
export const EVENT_OVER = 8;
export const EVENT_WIN = 16;

/** Orbital angular speed for a body at `orbit` radius: slower the further out it is. */
function orbitalSpeed(orbit) {
  return 900 / Math.pow(orbit, 1.5);
}

/** "MM:SS" for a mission time in seconds. */
export function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest < 10 ? '0' : ''}${rest}`;
}

/**
 * Steer `ship` toward a point that itself moves with velocity (`vx`, `vy`): returns a
 * thrust control `{ tx, ty, brake }` that chases the point, eases off as it arrives, and
 * matches the target's motion once there, so the ship can hold station beside an orbiting
 * planet while a scan runs. Aim the point a little off a planet's centre (a hold point
 * above its surface) rather than at the centre itself.
 */
export function guideShip(ship, x, y, vx, vy) {
  const dx = x - ship.x;
  const dy = y - ship.y;
  const dist = Math.hypot(dx, dy);
  const wantSpeed = Math.min(dist * 0.9, 340);
  const ux = dist > 0.001 ? dx / dist : 0;
  const uy = dist > 0.001 ? dy / dist : 0;
  const desiredVx = ux * wantSpeed + vx;
  const desiredVy = uy * wantSpeed + vy;
  let ax = (desiredVx - ship.vx) * 1.5;
  let ay = (desiredVy - ship.vy) * 1.5;
  const magnitude = Math.hypot(ax, ay);
  if (magnitude < 0.08) return { tx: 0, ty: 0, brake: dist < 40 && Math.hypot(ship.vx, ship.vy) < 25 };
  if (magnitude > 1) {
    ax /= magnitude;
    ay /= magnitude;
  }
  return { tx: ax, ty: ay, brake: false };
}

export function createWorld(random) {
  const planets = PLANETS.map((def) => ({
    ...def,
    angle: def.angle,
    omega: orbitalSpeed(def.orbit),
    x: Math.cos(def.angle) * def.orbit,
    y: Math.sin(def.angle) * def.orbit,
    vx: 0,
    vy: 0,
    scanned: false,
    scanProgress: 0,
  }));
  const moon = {
    ...MOON,
    angle: MOON.angle,
    omega: 0.55,
    x: 0,
    y: 0,
  };
  const station = {
    name: 'Meridian Station',
    angle: 0.9,
    omega: orbitalSpeed(STATION.orbit),
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
  };
  const asteroids = [];
  for (let index = 0; index < BELT.rocks; index += 1) {
    const orbit = randomRange(random, BELT.inner, BELT.outer);
    const angle = random() * Math.PI * 2;
    asteroids.push({
      active: true,
      orbit,
      angle,
      angle0: angle,
      omega: orbitalSpeed(orbit),
      size: randomRange(random, 6, 16),
      spin: randomRange(random, -1.5, 1.5),
      spinAngle: random() * Math.PI * 2,
      x: Math.cos(angle) * orbit,
      y: Math.sin(angle) * orbit,
    });
  }
  const ores = [];
  for (let index = 0; index < ORE.count; index += 1) {
    const angle = random() * Math.PI * 2;
    const orbit = randomRange(random, 420, 2450);
    ores.push({
      taken: false,
      x: Math.cos(angle) * orbit,
      y: Math.sin(angle) * orbit,
      phase: random() * Math.PI * 2,
    });
  }
  const ship = { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false, braking: false };
  const state = {
    ship,
    planets,
    moon,
    station,
    asteroids,
    ores,
    fuel: FUEL.start,
    hull: HULL.start,
    credits: CREDITS.start,
    elapsed: 0,
    scannedCount: 0,
    scanPlanet: null,
    refuelling: false,
    heat: 0,
    invulnerable: 0,
    strandedTimer: 0,
    over: null,
    won: false,
    log: [],
    banner: null,
    lastHeatLog: -99,
    lastLowFuelLog: -99,
  };

  function addLog(text, kind) {
    state.log.push({ t: state.elapsed, text, kind: kind ?? 'info' });
    if (state.log.length > 40) state.log.splice(0, state.log.length - 40);
  }

  function placeStation() {
    station.x = Math.cos(station.angle) * STATION.orbit;
    station.y = Math.sin(station.angle) * STATION.orbit;
    station.vx = -Math.sin(station.angle) * STATION.orbit * station.omega;
    station.vy = Math.cos(station.angle) * STATION.orbit * station.omega;
  }

  function placeMoon() {
    const tessell = planets[1];
    moon.x = tessell.x + Math.cos(moon.angle) * MOON.orbit;
    moon.y = tessell.y + Math.sin(moon.angle) * MOON.orbit;
  }

  function reset() {
    // Rewind the orbits to their configured starting angles, so a fresh world is identical.
    for (let index = 0; index < planets.length; index += 1) {
      planets[index].angle = PLANETS[index].angle;
      planets[index].scanned = false;
      planets[index].scanProgress = 0;
      planets[index].x = Math.cos(planets[index].angle) * planets[index].orbit;
      planets[index].y = Math.sin(planets[index].angle) * planets[index].orbit;
      planets[index].vx = 0;
      planets[index].vy = 0;
    }
    moon.angle = MOON.angle;
    station.angle = 0.9;
    placeStation();
    placeMoon();
    for (const rock of asteroids) {
      rock.active = true;
      rock.angle = rock.angle0;
      rock.x = Math.cos(rock.angle) * rock.orbit;
      rock.y = Math.sin(rock.angle) * rock.orbit;
    }
    for (const ore of ores) ore.taken = false;
    ship.x = station.x + 70;
    ship.y = station.y + 40;
    ship.vx = station.vx;
    ship.vy = station.vy;
    ship.angle = Math.atan2(station.vy, station.vx);
    ship.thrusting = false;
    ship.braking = false;
    state.fuel = FUEL.start;
    state.hull = HULL.start;
    state.credits = CREDITS.start;
    state.elapsed = 0;
    state.scannedCount = 0;
    state.scanPlanet = null;
    state.refuelling = false;
    state.heat = 0;
    state.invulnerable = 0;
    state.strandedTimer = 0;
    state.over = null;
    state.won = false;
    state.log.length = 0;
    state.banner = null;
    state.lastHeatLog = -99;
    state.lastLowFuelLog = -99;
    addLog('Survey ship Starling launched from Meridian Station.', 'info');
    addLog('Mission: scan all 7 planets before the window closes.', 'info');
  }

  /** Move every orbiting body one step, with no ship, scoring or danger in it. */
  function stepAmbient(dt) {
    for (const planet of planets) {
      planet.angle += planet.omega * dt;
      planet.x = Math.cos(planet.angle) * planet.orbit;
      planet.y = Math.sin(planet.angle) * planet.orbit;
      planet.vx = -Math.sin(planet.angle) * planet.orbit * planet.omega;
      planet.vy = Math.cos(planet.angle) * planet.orbit * planet.omega;
    }
    station.angle += station.omega * dt;
    placeStation();
    moon.angle += moon.omega * dt;
    placeMoon();
    for (const rock of asteroids) {
      rock.angle += rock.omega * dt;
      rock.spinAngle += rock.spin * dt;
      rock.x = Math.cos(rock.angle) * rock.orbit;
      rock.y = Math.sin(rock.angle) * rock.orbit;
    }
  }

  function damageHull(amount, label) {
    if (state.invulnerable > 0 || state.over !== null) return 0;
    state.hull = Math.max(0, state.hull - amount);
    state.invulnerable = 1;
    if (label !== null) addLog(`${label} Hull ${Math.round(state.hull)}%.`, 'bad');
    if (state.hull <= 0) {
      state.over = 'destroyed';
      addLog('Hull breached. The Starling is lost.', 'bad');
      return EVENT_HIT | EVENT_OVER;
    }
    return EVENT_HIT;
  }

  /**
   * One fixed step of the real game. `control` is `{ tx, ty, brake }`: a thrust direction
   * (each component -1..1) and the brake. Returns event bit flags.
   */
  function step(dt, control) {
    if (state.over !== null || state.won) return 0;
    let events = 0;
    state.elapsed += dt;
    stepAmbient(dt);
    if (state.invulnerable > 0) state.invulnerable = Math.max(0, state.invulnerable - dt);
    if (state.banner !== null) {
      state.banner.timer -= dt;
      if (state.banner.timer <= 0) state.banner = null;
    }

    // --- Ship: thrust, brake, drag, drift. ---
    const thrusting = (control.tx !== 0 || control.ty !== 0) && state.fuel > 0;
    const braking = control.brake && state.fuel > 0;
    ship.thrusting = thrusting;
    ship.braking = braking;
    if (thrusting) {
      const length = Math.hypot(control.tx, control.ty) || 1;
      ship.vx += (control.tx / length) * SHIP.accel * dt;
      ship.vy += (control.ty / length) * SHIP.accel * dt;
      ship.angle = Math.atan2(control.ty, control.tx);
      state.fuel = Math.max(0, state.fuel - SHIP.thrustFuelPerSecond * dt);
    }
    if (braking) {
      const speed = Math.hypot(ship.vx, ship.vy);
      if (speed > 0) {
        const slow = Math.min(speed, SHIP.brake * dt);
        ship.vx -= (ship.vx / speed) * slow;
        ship.vy -= (ship.vy / speed) * slow;
      }
      state.fuel = Math.max(0, state.fuel - SHIP.brakeFuelPerSecond * dt);
    }
    const drag = Math.max(0, 1 - SHIP.drag * dt);
    ship.vx *= drag;
    ship.vy *= drag;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    if (Math.hypot(ship.vx, ship.vy) > 20) ship.angle = Math.atan2(ship.vy, ship.vx);

    const distToStation = Math.hypot(ship.x - station.x, ship.y - station.y);

    // --- The star's heat. ---
    const distToStar = Math.hypot(ship.x, ship.y);
    state.heat = Math.max(0, Math.min(1, (STAR.heatRadius - distToStar) / (STAR.heatRadius - STAR.radius)));
    if (distToStar < STAR.heatRadius) {
      state.hull = Math.max(0, state.hull - STAR.heatDamagePerSecond * dt);
      if (state.elapsed - state.lastHeatLog > 4) {
        state.lastHeatLog = state.elapsed;
        addLog('WARNING: hull heating — too close to the star!', 'warn');
      }
      if (state.hull <= 0) {
        state.over = 'destroyed';
        addLog('The Starling burned up in the star.', 'bad');
        return events | EVENT_OVER;
      }
    }

    // --- Asteroid collisions: a rock breaks on the hull and is gone. ---
    for (const rock of asteroids) {
      if (!rock.active) continue;
      const dx = ship.x - rock.x;
      const dy = ship.y - rock.y;
      const dist = Math.hypot(dx, dy);
      if (dist < rock.size + SHIP.radius) {
        rock.active = false;
        const nx = dist > 0.001 ? dx / dist : 1;
        const ny = dist > 0.001 ? dy / dist : 0;
        const into = ship.vx * nx + ship.vy * ny;
        if (into < 0) {
          ship.vx -= 1.6 * into * nx;
          ship.vy -= 1.6 * into * ny;
        }
        ship.x = rock.x + nx * (rock.size + SHIP.radius + 1);
        ship.y = rock.y + ny * (rock.size + SHIP.radius + 1);
        events |= damageHull(12, 'Asteroid strike!');
        if (state.over !== null) return events | EVENT_OVER;
      }
    }

    // --- Bumping a planet or the moon: a soft bounce off the atmosphere. ---
    for (const planet of [...planets, moon]) {
      const dx = ship.x - planet.x;
      const dy = ship.y - planet.y;
      const dist = Math.hypot(dx, dy);
      const minDist = planet.radius + SHIP.radius - 2;
      if (dist < minDist && dist > 0.001) {
        const nx = dx / dist;
        const ny = dy / dist;
        ship.x = planet.x + nx * minDist;
        ship.y = planet.y + ny * minDist;
        const into = (ship.vx - planet.vx) * nx + (ship.vy - planet.vy) * ny;
        if (into < 0) {
          ship.vx -= 1.5 * into * nx;
          ship.vy -= 1.5 * into * ny;
        }
        events |= damageHull(4, `Bounced off ${planet.name}'s atmosphere.`);
        if (state.over !== null) return events | EVENT_OVER;
      }
    }

    // --- Ore: fly over a drifting chunk to collect it. ---
    for (const ore of ores) {
      if (ore.taken) continue;
      if (Math.hypot(ship.x - ore.x, ship.y - ore.y) < ORE.pickupRange) {
        ore.taken = true;
        state.credits += ORE.value;
        addLog(`Ore collected. +${ORE.value} credits.`, 'good');
        events |= EVENT_PICKUP;
      }
    }

    // --- Scanning: linger near an unscanned planet and the scan fills in. ---
    let nearest = null;
    let nearestDist = Infinity;
    for (const planet of planets) {
      if (planet.scanned) continue;
      const dist = Math.hypot(ship.x - planet.x, ship.y - planet.y) - planet.radius;
      if (dist < nearestDist) {
        nearestDist = dist;
        nearest = planet;
      }
    }
    if (nearest !== null && nearestDist < SCAN.range) {
      state.scanPlanet = nearest;
      nearest.scanProgress += dt / SCAN.seconds;
      if (nearest.scanProgress >= 1) {
        nearest.scanned = true;
        nearest.scanProgress = 1;
        state.scannedCount += 1;
        let payout = nearest.value;
        let extra = '';
        if (nearest.anomaly !== null) {
          payout += nearest.anomaly.bonus;
          extra = ` Anomaly found: ${nearest.anomaly.text} (+${nearest.anomaly.bonus} cr).`;
        }
        state.credits += payout;
        addLog(`DISCOVERED ${nearest.name} — ${nearest.blurb}. +${payout} cr.${extra}`, 'good');
        state.banner = { text: `DISCOVERED: ${nearest.name.toUpperCase()}`, sub: `${nearest.blurb}  ·  +${payout} credits`, timer: 4 };
        state.scanPlanet = null;
        events |= EVENT_SCAN;
        if (state.scannedCount === planets.length) {
          state.won = true;
          addLog('SURVEY COMPLETE — all 7 planets charted!', 'good');
          return events | EVENT_WIN;
        }
      }
    } else {
      state.scanPlanet = null;
      for (const planet of planets) {
        if (!planet.scanned && planet.scanProgress > 0) planet.scanProgress = Math.max(0, planet.scanProgress - dt / (SCAN.seconds * 2));
      }
    }

    // --- Refuelling at Meridian Station, paid for in credits. ---
    if (distToStation < STATION.dockRange && state.fuel < FUEL.max && state.credits > 0) {
      const wasRefuelling = state.refuelling;
      const wanted = Math.min(STATION.fuelPerSecond * dt, FUEL.max - state.fuel);
      const affordable = state.credits / STATION.creditsPerFuel;
      const amount = Math.min(wanted, affordable);
      if (amount > 0) {
        state.fuel += amount;
        state.credits -= amount * STATION.creditsPerFuel;
        state.refuelling = true;
        if (!wasRefuelling) addLog('Docked at Meridian Station — refuelling.', 'info');
      } else {
        state.refuelling = false;
      }
    } else {
      state.refuelling = false;
    }

    // --- Low fuel warning, once in a while. ---
    if (state.fuel < 20 && state.elapsed - state.lastLowFuelLog > 6) {
      state.lastLowFuelLog = state.elapsed;
      addLog(`Low fuel: ${Math.round(state.fuel)}%. Meridian Station sells fuel.`, 'warn');
    }

    // --- Stranded: no fuel, barely moving, nowhere near the station. ---
    const driftSpeed = Math.hypot(ship.vx, ship.vy);
    if (state.fuel <= 0 && driftSpeed < 10 && distToStation > STATION.dockRange + 30) {
      state.strandedTimer += dt;
      if (state.strandedTimer > STRANDED_SECONDS) {
        state.over = 'stranded';
        addLog('Out of fuel, adrift in the dark. The survey ends here.', 'bad');
        return events | EVENT_OVER;
      }
    } else {
      state.strandedTimer = 0;
    }

    // --- The mission window. ---
    if (state.elapsed > MISSION_WINDOW) {
      state.over = 'time';
      addLog('Mission window closed before the survey finished.', 'bad');
      return events | EVENT_OVER;
    }

    return events;
  }

  reset();
  return { state, reset, step, stepAmbient, addLog };
}
