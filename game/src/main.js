// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between five screens: title, play, paused, victory and game over.
// Clicking space sets a nav target (clicking a planet flies to it and scans it); holding
// thrust keys steers by hand and clears the nav target.
//
// ?seed=N fixes the star system. ?shot=start|play|discovery|end (with &seed=N) stages that
// scene instead of running the loop, paints it twice and sets window.__shotReady for a
// screenshot.
import { BEST_KEY, SCAN, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_HIT, EVENT_OVER, EVENT_PICKUP, EVENT_SCAN, EVENT_WIN, formatTime, guideShip } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
/** How close the ship must be to a clicked planet for the click to mean that planet. */
const PLANET_CLICK_RANGE = 60;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    const value = Number.parseFloat(window.localStorage.getItem(BEST_KEY) ?? '');
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best time then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, { best: scene.best, muted: false, navTarget: null });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  /** The mouse nav target: { x, y } for empty space, or { planet } for a planet. */
  let navTarget = null;
  let lastScanTick = 0;
  let lastHeatAlarm = -99;

  // For play-testing from a script: the live state, read-only from outside.
  window.__starlight = { state: world.state, screen: () => screen };

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    navTarget = null;
    accumulator = 0;
    lastScanTick = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Playing. Scan all 7 planets before the mission window closes.');
  }

  function endGame(won) {
    if (won) {
      screen = SCREEN_WIN;
      if (best === null || world.state.elapsed < best) {
        best = world.state.elapsed;
        saveBest(best);
      }
      announce(`Survey complete in ${formatTime(world.state.elapsed)}.`);
    } else {
      screen = SCREEN_OVER;
      announce('Mission failed.');
    }
  }

  /** Turn a mouse click into a nav target: a planet, or a point in empty space. */
  function handleClicks() {
    for (const click of input.takeClicks()) {
      audio.unlock();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN) {
        startGame();
        return;
      }
      if (screen !== SCREEN_PLAY) return;
      const point = renderer.screenToWorld(click.x, click.y);
      let planet = null;
      let planetDist = Infinity;
      for (const candidate of world.state.planets) {
        const dist = Math.hypot(point.x - candidate.x, point.y - candidate.y) - candidate.radius;
        if (dist < planetDist) {
          planetDist = dist;
          planet = candidate;
        }
      }
      if (planet !== null && planetDist < PLANET_CLICK_RANGE) {
        navTarget = { planet };
        world.addLog(`Course set for ${planet.name}.`, 'info');
      } else {
        navTarget = { x: point.x, y: point.y };
      }
      audio.navSet();
    }
  }

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      audio.setMuted(!audio.isMuted());
      announce(audio.isMuted() ? 'Sound muted.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_WIN)) startGame();
    else if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
  }

  /** The thrust control for this step: hand steering, or the mouse nav target. */
  function controlForStep() {
    const ship = world.state.ship;
    const manual = input.thrust();
    if (input.steering()) {
      navTarget = null;
      return { tx: manual.x, ty: manual.y, brake: input.brakeHeld() };
    }
    if (navTarget !== null) {
      if (navTarget.planet !== undefined) {
        const planet = navTarget.planet;
        if (planet.scanned) {
          navTarget = null;
        } else {
          const dx = ship.x - planet.x;
          const dy = ship.y - planet.y;
          const dist = Math.hypot(dx, dy) || 1;
          const hold = planet.radius + SCAN.range - 80;
          return guideShip(ship, planet.x + (dx / dist) * hold, planet.y + (dy / dist) * hold, planet.vx, planet.vy);
        }
      } else {
        const dist = Math.hypot(navTarget.x - ship.x, navTarget.y - ship.y);
        const speed = Math.hypot(ship.vx, ship.vy);
        if (dist < 30 && speed < 30) {
          navTarget = null;
          return { tx: 0, ty: 0, brake: true };
        }
        return guideShip(ship, navTarget.x, navTarget.y, 0, 0);
      }
    }
    return { tx: 0, ty: 0, brake: input.brakeHeld() };
  }

  function playSounds(events) {
    if (events & EVENT_SCAN) audio.discover();
    if (events & EVENT_PICKUP) audio.pickup();
    if (events & EVENT_HIT) audio.hit();
    if (events & EVENT_WIN) audio.win();
    else if (events & EVENT_OVER) audio.lose();
    const planet = world.state.scanPlanet;
    if (planet !== null) {
      const quarter = Math.floor(planet.scanProgress * 4);
      if (quarter > lastScanTick) {
        lastScanTick = quarter;
        audio.scanTick(planet.scanProgress);
      }
    } else {
      lastScanTick = 0;
    }
    if (world.state.heat > 0.5 && world.state.elapsed - lastHeatAlarm > 1.5) {
      lastHeatAlarm = world.state.elapsed;
      audio.heatAlarm();
    }
  }

  function step() {
    if (screen === SCREEN_TITLE) {
      // The title is a live map: the system turns, the ship stays parked at the station.
      world.stepAmbient(STEP);
      world.state.ship.x = world.state.station.x + 70;
      world.state.ship.y = world.state.station.y + 40;
      world.state.ship.vx = world.state.station.vx;
      world.state.ship.vy = world.state.station.vy;
      return;
    }
    if (screen === SCREEN_WIN || screen === SCREEN_OVER) {
      world.stepAmbient(STEP);
      return;
    }
    const events = world.step(STEP, controlForStep());
    playSounds(events);
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_OVER) endGame(false);
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleClicks();
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_WIN || screen === SCREEN_OVER) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY || screen === SCREEN_WIN || screen === SCREEN_OVER)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const ui = { best, muted: audio.isMuted(), navTarget: null };
    if (navTarget !== null) {
      ui.navTarget = navTarget.planet !== undefined
        ? { x: navTarget.planet.x, y: navTarget.planet.y }
        : { x: navTarget.x, y: navTarget.y };
    }
    renderer.draw(world.state, screen, ui);
  }

  // Leaving the tab pauses a running game rather than letting the clock run unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Starlight Survey. Press Enter or click to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
