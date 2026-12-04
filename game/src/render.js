// Drawing only: the world's state and the current screen in, pixels out. The camera follows
// the ship through the star system (the title screen pulls right back to a map of the whole
// system); the HUD shows fuel, credits, hull, survey progress and the mission clock big
// enough to read at a glance, the discovery log sits down the left side, and a minimap of
// the whole system sits bottom-right. Everything is drawn with canvas shapes and text —
// no images, no fonts to load.
import { FIELD, FONT, MISSION_WINDOW, PALETTE, SCAN, STAR, STATION } from './config.js';
import { formatTime } from './world.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WIN = 'win';
export const SCREEN_OVER = 'over';

/** The whole system, edge to edge, for the title map and the minimap. */
const SYSTEM_SPAN = 5200;
const MINIMAP = 208;
const LOG_WIDTH = 348;

/** A deterministic hash of a short string, for a planet's surface blotches. */
function hashName(name) {
  let hash = 2166136261;
  for (let index = 0; index < name.length; index += 1) {
    hash ^= name.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0) / 4294967296;
}

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const camera = { x: 0, y: 0, scale: 1 };
  let cssWidth = FIELD.width;
  let cssHeight = FIELD.height;
  let ratio = 1;

  // The far starfield and nebulae: fixed points, seeded once, so every frame matches.
  const starRandom = createRandom(987654321);
  const farStars = [];
  for (let index = 0; index < 240; index += 1) {
    farStars.push({ x: starRandom(), y: starRandom(), r: 0.5 + starRandom() * 1.6, a: 0.3 + starRandom() * 0.7 });
  }
  const nebulae = [];
  for (let index = 0; index < 7; index += 1) {
    nebulae.push({
      x: starRandom(),
      y: starRandom(),
      r: 120 + starRandom() * 220,
      color: ['rgba(64, 80, 160, 0.10)', 'rgba(120, 60, 140, 0.08)', 'rgba(40, 110, 120, 0.09)'][index % 3],
    });
  }

  const fonts = new Map();
  function font(size, weight) {
    const key = `${weight ?? 400}:${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ?? 400} ${size}px ${FONT}`);
    return fonts.get(key);
  }

  function text(value, x, y, size, color, align, weight) {
    context.font = font(size, weight);
    context.fillStyle = color;
    context.textAlign = align ?? 'left';
    context.textBaseline = 'alphabetic';
    context.fillText(value, x, y);
  }

  function resize() {
    ratio = window.devicePixelRatio || 1;
    cssWidth = window.innerWidth;
    cssHeight = window.innerHeight;
    canvas.width = Math.round(cssWidth * ratio);
    canvas.height = Math.round(cssHeight * ratio);
  }

  function applyCamera() {
    context.setTransform(
      ratio * camera.scale, 0, 0, ratio * camera.scale,
      ratio * (cssWidth / 2 - camera.x * camera.scale),
      ratio * (cssHeight / 2 - camera.y * camera.scale),
    );
  }

  function applyScreen() {
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  }

  function drawBackground(state) {
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, cssWidth, cssHeight);
    // Nebulae drift with the camera at a tenth of its speed (parallax).
    for (const nebula of nebulae) {
      const x = (((nebula.x * cssWidth - camera.x * 0.08) % cssWidth) + cssWidth) % cssWidth;
      const y = (((nebula.y * cssHeight - camera.y * 0.08) % cssHeight) + cssHeight) % cssHeight;
      const gradient = context.createRadialGradient(x, y, 0, x, y, nebula.r);
      gradient.addColorStop(0, nebula.color);
      gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
      context.fillStyle = gradient;
      context.fillRect(x - nebula.r, y - nebula.r, nebula.r * 2, nebula.r * 2);
    }
    for (const star of farStars) {
      const x = (((star.x * cssWidth - camera.x * 0.15) % cssWidth) + cssWidth) % cssWidth;
      const y = (((star.y * cssHeight - camera.y * 0.15) % cssHeight) + cssHeight) % cssHeight;
      context.globalAlpha = star.a;
      context.fillStyle = '#ffffff';
      context.fillRect(x, y, star.r, star.r);
    }
    context.globalAlpha = 1;
  }

  function drawOrbitLines(state) {
    context.strokeStyle = 'rgba(180, 200, 255, 0.10)';
    context.lineWidth = 1 / camera.scale;
    for (const planet of state.planets) {
      context.beginPath();
      context.arc(0, 0, planet.orbit, 0, Math.PI * 2);
      context.stroke();
    }
    context.strokeStyle = 'rgba(180, 200, 255, 0.07)';
    context.beginPath();
    context.arc(0, 0, STATION.orbit, 0, Math.PI * 2);
    context.stroke();
  }

  function drawStar(state) {
    const flicker = 1 + 0.03 * Math.sin(state.elapsed * 2.3);
    const glow = context.createRadialGradient(0, 0, STAR.radius * 0.4, 0, 0, STAR.radius * 3.2 * flicker);
    glow.addColorStop(0, 'rgba(255, 214, 106, 0.55)');
    glow.addColorStop(0.4, 'rgba(255, 170, 60, 0.16)');
    glow.addColorStop(1, 'rgba(255, 170, 60, 0)');
    context.fillStyle = glow;
    context.fillRect(-STAR.radius * 3.2, -STAR.radius * 3.2, STAR.radius * 6.4, STAR.radius * 6.4);
    context.fillStyle = PALETTE.star;
    context.beginPath();
    context.arc(0, 0, STAR.radius * flicker, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = PALETTE.starCore;
    context.beginPath();
    context.arc(0, 0, STAR.radius * 0.62 * flicker, 0, Math.PI * 2);
    context.fill();
    // The heat radius: a faint red ring that warns before the hull starts burning.
    context.strokeStyle = 'rgba(229, 83, 75, 0.35)';
    context.lineWidth = 2 / camera.scale;
    context.setLineDash([10 / camera.scale, 8 / camera.scale]);
    context.beginPath();
    context.arc(0, 0, STAR.heatRadius, 0, Math.PI * 2);
    context.stroke();
    context.setLineDash([]);
    text('AUREL', 0, -STAR.heatRadius - 10 / camera.scale, 15 / camera.scale, PALETTE.muted, 'center', 600);
  }

  function drawPlanet(planet, state) {
    const seed = hashName(planet.name);
    const glow = context.createRadialGradient(planet.x, planet.y, planet.radius * 0.5, planet.x, planet.y, planet.radius * 1.9);
    glow.addColorStop(0, planet.color + '44');
    glow.addColorStop(1, planet.color + '00');
    context.fillStyle = glow;
    context.fillRect(planet.x - planet.radius * 2, planet.y - planet.radius * 2, planet.radius * 4, planet.radius * 4);
    context.fillStyle = planet.color;
    context.beginPath();
    context.arc(planet.x, planet.y, planet.radius, 0, Math.PI * 2);
    context.fill();
    // Surface blotches, fixed per planet.
    context.fillStyle = planet.dark;
    for (let blotch = 0; blotch < 4; blotch += 1) {
      const angle = seed * Math.PI * 2 + blotch * 1.7;
      const dist = planet.radius * (0.25 + ((seed * (blotch + 3)) % 1) * 0.45);
      context.beginPath();
      context.arc(planet.x + Math.cos(angle) * dist, planet.y + Math.sin(angle) * dist, planet.radius * (0.16 + blotch * 0.03), 0, Math.PI * 2);
      context.fill();
    }
    // Halcyon's rings; Lumen's polar cap.
    if (planet.name === 'Halcyon') {
      context.strokeStyle = 'rgba(242, 201, 76, 0.75)';
      context.lineWidth = Math.max(2, planet.radius * 0.09);
      context.beginPath();
      context.ellipse(planet.x, planet.y, planet.radius * 1.7, planet.radius * 0.42, -0.35, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = 'rgba(242, 201, 76, 0.4)';
      context.lineWidth = Math.max(1, planet.radius * 0.05);
      context.beginPath();
      context.ellipse(planet.x, planet.y, planet.radius * 1.95, planet.radius * 0.55, -0.35, 0, Math.PI * 2);
      context.stroke();
    }
    if (planet.name === 'Lumen') {
      context.fillStyle = 'rgba(255, 255, 255, 0.75)';
      context.beginPath();
      context.arc(planet.x, planet.y - planet.radius * 0.55, planet.radius * 0.42, Math.PI, 0);
      context.fill();
    }
    // Lit rim on the star side.
    const toStar = Math.atan2(-planet.y, -planet.x);
    context.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(planet.x, planet.y, planet.radius - 1, toStar - 1.1, toStar + 1.1);
    context.stroke();
    // Scanned planets wear a teal ring; unscanned ones get a name tag.
    if (planet.scanned) {
      context.strokeStyle = PALETTE.scan;
      context.lineWidth = 3;
      context.beginPath();
      context.arc(planet.x, planet.y, planet.radius + 7, 0, Math.PI * 2);
      context.stroke();
      context.fillStyle = PALETTE.scan;
      context.beginPath();
      context.arc(planet.x + planet.radius * 0.7, planet.y - planet.radius * 0.7, 7, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = '#06231f';
      context.font = font(11, 700);
      context.textAlign = 'center';
      context.textBaseline = 'middle';
      context.fillText('✓', planet.x + planet.radius * 0.7, planet.y - planet.radius * 0.7 + 0.5);
    }
    text(planet.name, planet.x, planet.y + planet.radius + 20, 14, planet.scanned ? PALETTE.scan : PALETTE.text, 'center', 600);
    if (!planet.scanned) text(`${planet.value} cr`, planet.x, planet.y + planet.radius + 38, 12, PALETTE.credits, 'center');
  }

  function drawMoon(state) {
    const moon = state.moon;
    context.fillStyle = moon.color;
    context.beginPath();
    context.arc(moon.x, moon.y, moon.radius, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#9a9aad';
    context.beginPath();
    context.arc(moon.x - 4, moon.y - 3, 4, 0, Math.PI * 2);
    context.arc(moon.x + 5, moon.y + 4, 3, 0, Math.PI * 2);
    context.fill();
    text('Pip', moon.x, moon.y + moon.radius + 16, 12, PALETTE.muted, 'center');
  }

  function drawStation(state) {
    const station = state.station;
    const spin = state.elapsed * 0.25;
    context.strokeStyle = PALETTE.station;
    context.lineWidth = 3;
    context.beginPath();
    context.arc(station.x, station.y, STATION.radius + 6, spin, spin + Math.PI * 2);
    context.stroke();
    context.fillStyle = '#3a4a6e';
    context.fillRect(station.x - 44, station.y - 5, 88, 10);
    context.fillStyle = '#7f9fe0';
    context.fillRect(station.x - 44, station.y - 5, 88, 3);
    context.fillStyle = '#dfe8ff';
    context.beginPath();
    context.arc(station.x, station.y, STATION.radius * 0.55, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#f2c94c';
    context.beginPath();
    context.arc(station.x, station.y, 5, 0, Math.PI * 2);
    context.fill();
    text('MERIDIAN STATION', station.x, station.y + STATION.radius + 24, 13, PALETTE.station, 'center', 600);
    if (state.refuelling) text('REFUELLING…', station.x, station.y + STATION.radius + 42, 12, PALETTE.fuel, 'center', 700);
  }

  function drawBeltAndOre(state) {
    for (const rock of state.asteroids) {
      if (!rock.active) continue;
      context.save();
      context.translate(rock.x, rock.y);
      context.rotate(rock.spinAngle);
      context.fillStyle = '#8d94a8';
      context.fillRect(-rock.size / 2, -rock.size / 2, rock.size, rock.size * 0.8);
      context.fillStyle = '#6b7288';
      context.fillRect(-rock.size / 4, -rock.size / 4, rock.size / 2, rock.size / 2);
      context.restore();
    }
    for (const ore of state.ores) {
      if (ore.taken) continue;
      const pulse = 1 + 0.18 * Math.sin(state.elapsed * 3 + ore.phase);
      context.save();
      context.translate(ore.x, ore.y);
      context.rotate(Math.PI / 4);
      context.fillStyle = PALETTE.credits;
      context.fillRect(-6 * pulse, -6 * pulse, 12 * pulse, 12 * pulse);
      context.restore();
    }
  }

  function drawNavTarget(state, ui) {
    if (ui.navTarget === null) return;
    const target = ui.navTarget;
    const pulse = 6 + 2 * Math.sin(state.elapsed * 5);
    context.strokeStyle = PALETTE.navTarget;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(target.x, target.y, 14 + pulse, 0, Math.PI * 2);
    context.stroke();
    context.beginPath();
    context.moveTo(target.x - 20 - pulse, target.y);
    context.lineTo(target.x - 8, target.y);
    context.moveTo(target.x + 8, target.y);
    context.lineTo(target.x + 20 + pulse, target.y);
    context.moveTo(target.x, target.y - 20 - pulse);
    context.lineTo(target.x, target.y - 8);
    context.moveTo(target.x, target.y + 8);
    context.lineTo(target.x, target.y + 20 + pulse);
    context.stroke();
  }

  function drawShip(state) {
    const ship = state.ship;
    context.save();
    context.translate(ship.x, ship.y);
    context.rotate(ship.angle);
    if (ship.thrusting) {
      const flame = 16 + 7 * Math.sin(state.elapsed * 42);
      const gradient = context.createLinearGradient(-10, 0, -10 - flame, 0);
      gradient.addColorStop(0, 'rgba(255, 200, 90, 0.95)');
      gradient.addColorStop(1, 'rgba(255, 90, 40, 0)');
      context.fillStyle = gradient;
      context.beginPath();
      context.moveTo(-10, -5);
      context.lineTo(-10 - flame, 0);
      context.lineTo(-10, 5);
      context.closePath();
      context.fill();
    }
    // Hull: a sleek dart, white with an orange stripe and a teal cockpit.
    context.fillStyle = '#e8ecf5';
    context.beginPath();
    context.moveTo(18, 0);
    context.lineTo(-8, -10);
    context.lineTo(-13, -4);
    context.lineTo(-13, 4);
    context.lineTo(-8, 10);
    context.closePath();
    context.fill();
    context.fillStyle = '#ff7a3c';
    context.fillRect(-13, -2.5, 12, 5);
    context.fillStyle = '#7ee0d2';
    context.beginPath();
    context.arc(6, 0, 3.5, 0, Math.PI * 2);
    context.fill();
    context.restore();
    // Scan ring: a sweeping arc around the planet being scanned.
    if (state.scanPlanet !== null) {
      const planet = state.scanPlanet;
      context.strokeStyle = PALETTE.scan;
      context.lineWidth = 4;
      context.beginPath();
      context.arc(planet.x, planet.y, planet.radius + 26, -Math.PI / 2, -Math.PI / 2 + planet.scanProgress * Math.PI * 2);
      context.stroke();
      context.strokeStyle = 'rgba(126, 224, 210, 0.3)';
      context.lineWidth = 2;
      context.setLineDash([6, 6]);
      context.beginPath();
      context.arc(planet.x, planet.y, planet.radius + SCAN.range, 0, Math.PI * 2);
      context.stroke();
      context.setLineDash([]);
      text(`SCANNING… ${Math.round(planet.scanProgress * 100)}%`, planet.x, planet.y - planet.radius - 34, 16, PALETTE.scan, 'center', 700);
    }
  }

  function drawBar(x, y, width, height, fraction, color, label, valueText) {
    text(label, x, y - 8, 14, PALETTE.muted, 'left', 700);
    context.fillStyle = 'rgba(255, 255, 255, 0.12)';
    context.fillRect(x, y, width, height);
    context.fillStyle = color;
    context.fillRect(x, y, Math.max(0, Math.min(1, fraction)) * width, height);
    context.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, width - 1, height - 1);
    text(valueText, x + width + 10, y + height - 1, 26, color, 'left', 700);
  }

  function drawHud(state, ui) {
    // Top strip.
    context.fillStyle = 'rgba(5, 8, 18, 0.72)';
    context.fillRect(0, 0, cssWidth, 66);
    context.fillStyle = PALETTE.panelBorder;
    context.fillRect(0, 66, cssWidth, 1);
    const fuelLow = state.fuel < 20;
    const fuelColor = fuelLow && Math.floor(state.elapsed * 2) % 2 === 0 ? PALETTE.danger : PALETTE.fuel;
    drawBar(20, 30, 150, 15, state.fuel / 100, fuelColor, 'FUEL', `${Math.round(state.fuel)}`);
    text('CREDITS', 300, 22, 14, PALETTE.muted, 'left', 700);
    text(`${Math.round(state.credits)} cr`, 300, 50, 30, PALETTE.credits, 'left', 700);
    drawBar(520, 30, 150, 15, state.hull / 100, state.hull < 30 ? PALETTE.danger : PALETTE.hull, 'HULL', `${Math.round(state.hull)}%`);
    // Survey progress: seven dots that fill in as planets are charted.
    const surveyX = 800;
    text('SURVEY', surveyX, 22, 14, PALETTE.muted, 'left', 700);
    text(`${state.scannedCount}/7`, surveyX, 50, 30, PALETTE.scan, 'left', 700);
    for (let index = 0; index < 7; index += 1) {
      context.fillStyle = index < state.scannedCount ? PALETTE.scan : 'rgba(255, 255, 255, 0.18)';
      context.beginPath();
      context.arc(surveyX + 78 + index * 20, 40, 6, 0, Math.PI * 2);
      context.fill();
    }
    // Mission clock, right side.
    const remaining = Math.max(0, MISSION_WINDOW - state.elapsed);
    const clockColor = remaining < 60 ? PALETTE.danger : PALETTE.text;
    text('MISSION CLOCK', cssWidth - 210, 22, 14, PALETTE.muted, 'left', 700);
    text(`T+${formatTime(state.elapsed)}`, cssWidth - 210, 50, 30, clockColor, 'left', 700);
    text(`window ${formatTime(remaining)}`, cssWidth - 210, 64, 12, PALETTE.muted, 'left');
    if (ui.muted) text('MUTED (M)', cssWidth - 20, 96, 13, PALETTE.muted, 'right');
  }

  function drawLog(state) {
    const entries = state.log.slice(-7);
    const height = 30 + entries.length * 21 + 10;
    context.fillStyle = PALETTE.panel;
    context.fillRect(16, 82, LOG_WIDTH, height);
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1;
    context.strokeRect(16.5, 82.5, LOG_WIDTH - 1, height - 1);
    text('DISCOVERY LOG', 28, 104, 14, PALETTE.text, 'left', 700);
    const kindColor = { info: PALETTE.muted, good: PALETTE.logGood, warn: PALETTE.logWarn, bad: PALETTE.logBad };
    for (let index = 0; index < entries.length; index += 1) {
      const entry = entries[index];
      // Long discoveries are cut to one line so no entry runs past the panel's edge.
      const shown = entry.text.length > 48 ? `${entry.text.slice(0, 47)}…` : entry.text;
      context.font = font(13, 400);
      context.fillStyle = kindColor[entry.kind] ?? PALETTE.muted;
      context.textAlign = 'left';
      context.textBaseline = 'alphabetic';
      context.fillText(`T+${formatTime(entry.t)}  ${shown}`, 28, 126 + index * 21);
    }
  }

  function drawBanner(state) {
    if (state.banner === null) return;
    const alpha = Math.min(1, state.banner.timer);
    context.globalAlpha = alpha;
    const width = 520;
    const x = Math.max(380, (cssWidth - width) / 2);
    context.fillStyle = 'rgba(6, 35, 31, 0.85)';
    context.fillRect(x, 84, width, 74);
    context.strokeStyle = PALETTE.scan;
    context.lineWidth = 2;
    context.strokeRect(x + 1, 85, width - 2, 72);
    text(state.banner.text, cssWidth / 2, 116, 30, PALETTE.scan, 'center', 800);
    text(state.banner.sub, cssWidth / 2, 142, 16, PALETTE.text, 'center');
    context.globalAlpha = 1;
  }

  function drawMinimap(state, ui) {
    const size = MINIMAP;
    const x = cssWidth - size - 16;
    const y = cssHeight - size - 16;
    const scale = size / SYSTEM_SPAN;
    const toMap = (wx, wy) => [x + size / 2 + wx * scale, y + size / 2 + wy * scale];
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, size, size);
    context.strokeStyle = PALETTE.panelBorder;
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, size - 1, size - 1);
    text('STAR MAP', x + 10, y + 18, 12, PALETTE.text, 'left', 700);
    const [sx, sy] = toMap(0, 0);
    context.fillStyle = PALETTE.star;
    context.beginPath();
    context.arc(sx, sy, 4, 0, Math.PI * 2);
    context.fill();
    for (const planet of state.planets) {
      const [px, py] = toMap(planet.x, planet.y);
      context.fillStyle = planet.color;
      context.beginPath();
      context.arc(px, py, planet.scanned ? 4 : 3, 0, Math.PI * 2);
      context.fill();
      if (planet.scanned) {
        context.strokeStyle = PALETTE.scan;
        context.lineWidth = 1;
        context.beginPath();
        context.arc(px, py, 6, 0, Math.PI * 2);
        context.stroke();
      }
    }
    const [tx, ty] = toMap(state.station.x, state.station.y);
    context.fillStyle = PALETTE.station;
    context.fillRect(tx - 3, ty - 3, 6, 6);
    if (ui.navTarget !== null) {
      const [nx, ny] = toMap(ui.navTarget.x, ui.navTarget.y);
      context.strokeStyle = PALETTE.navTarget;
      context.lineWidth = 1.5;
      context.beginPath();
      context.moveTo(nx - 4, ny - 4);
      context.lineTo(nx + 4, ny + 4);
      context.moveTo(nx + 4, ny - 4);
      context.lineTo(nx - 4, ny + 4);
      context.stroke();
    }
    const [hx, hy] = toMap(state.ship.x, state.ship.y);
    context.save();
    context.translate(hx, hy);
    context.rotate(state.ship.angle);
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.moveTo(7, 0);
    context.lineTo(-5, -4.5);
    context.lineTo(-5, 4.5);
    context.closePath();
    context.fill();
    context.restore();
    // The camera's current view, as a faint rectangle on the map.
    context.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    context.strokeRect(
      x + size / 2 + (camera.x - cssWidth / 2 / camera.scale) * scale,
      y + size / 2 + (camera.y - cssHeight / 2 / camera.scale) * scale,
      (cssWidth / camera.scale) * scale,
      (cssHeight / camera.scale) * scale,
    );
  }

  function drawHeatVignette(state) {
    if (state.heat <= 0.02) return;
    const gradient = context.createRadialGradient(
      cssWidth / 2, cssHeight / 2, Math.min(cssWidth, cssHeight) * 0.32,
      cssWidth / 2, cssHeight / 2, Math.max(cssWidth, cssHeight) * 0.72,
    );
    gradient.addColorStop(0, 'rgba(229, 83, 75, 0)');
    gradient.addColorStop(1, `rgba(229, 83, 75, ${0.45 * state.heat})`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, cssWidth, cssHeight);
  }

  function drawPanel(title, lines, prompt, accent, yTop) {
    const width = 680;
    const height = 150 + lines.length * 32 + 66;
    const x = (cssWidth - width) / 2;
    const y = yTop ?? (cssHeight - height) / 2;
    context.fillStyle = 'rgba(5, 9, 20, 0.88)';
    context.fillRect(x, y, width, height);
    context.strokeStyle = accent ?? PALETTE.panelBorder;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, width - 2, height - 2);
    text(title, cssWidth / 2, y + 74, 52, accent ?? PALETTE.text, 'center', 800);
    for (let index = 0; index < lines.length; index += 1) {
      text(lines[index], cssWidth / 2, y + 122 + index * 32, 20, PALETTE.muted, 'center');
    }
    text(prompt, cssWidth / 2, y + height - 34, 22, PALETTE.credits, 'center', 700);
  }

  function drawTitle(state, ui) {
    const lines = [
      'Chart the Aurel system — scan all 7 planets before the window closes.',
      'Thrust with WASD or arrows · click space to set a course · Space brakes',
      'Fly close to a planet to scan it · ore is worth credits · fuel costs credits',
      'Mind the asteroid belt — and never kiss the star.',
    ];
    if (ui.best !== null) lines.push(`Best survey so far: ${formatTime(ui.best)}`);
    // The panel sits low so the star and the inner planets show above it.
    const height = 150 + lines.length * 32 + 66;
    drawPanel('STARLIGHT SURVEY', lines, 'Press Enter or click to launch', PALETTE.star, cssHeight - height - 24);
  }

  function drawPaused() {
    drawPanel('PAUSED', ['The Aurel system will wait for you.', 'Fuel does not burn while paused.'], 'Press P to resume');
  }

  function drawWin(state, ui) {
    const lines = [
      `All 7 planets charted in T+${formatTime(state.elapsed)} — the survey is complete.`,
      `Final credits: ${Math.round(state.credits)} cr   ·   Hull: ${Math.round(state.hull)}%   ·   Fuel: ${Math.round(state.fuel)}`,
      ui.best !== null ? `Best survey: ${formatTime(ui.best)}` : 'A new best survey — well flown, Captain.',
    ];
    drawPanel('SURVEY COMPLETE!', lines, 'Press Enter to fly again', PALETTE.scan);
  }

  function drawOver(state) {
    const reasons = {
      destroyed: 'The Starling was destroyed.',
      stranded: 'Out of fuel, adrift in the dark.',
      time: 'The mission window closed.',
    };
    const lines = [
      reasons[state.over] ?? 'The mission is over.',
      `Planets charted: ${state.scannedCount}/7   ·   Credits: ${Math.round(state.credits)} cr   ·   Time: T+${formatTime(state.elapsed)}`,
      'Tip: refuel at Meridian Station — and scan the near planets first.',
    ];
    drawPanel('MISSION FAILED', lines, 'Press Enter to try again', PALETTE.danger);
  }

  /** Paint one frame: the system, then the HUD, log, minimap and the panel for the screen. */
  function draw(state, screen, ui) {
    applyScreen();
    if (screen === SCREEN_TITLE) {
      // The title is a closer map of the inner system: the star sits above the panel,
      // with the station, the ship and the near planets around it.
      camera.x = 0;
      camera.y = 650;
      camera.scale = Math.min(cssWidth / 3400, cssHeight / 3400);
    } else {
      camera.x = state.ship.x;
      camera.y = state.ship.y;
      camera.scale = 1;
    }
    applyScreen();
    drawBackground(state);
    applyCamera();
    drawOrbitLines(state);
    drawStar(state);
    drawBeltAndOre(state);
    for (const planet of state.planets) drawPlanet(planet, state);
    drawMoon(state);
    drawStation(state);
    drawNavTarget(state, ui);
    drawShip(state);
    applyScreen();
    drawHeatVignette(state);
    if (screen === SCREEN_TITLE) {
      drawTitle(state, ui);
      return;
    }
    drawHud(state, ui);
    drawLog(state);
    drawMinimap(state, ui);
    drawBanner(state);
    if (screen === SCREEN_PAUSED) drawPaused();
    else if (screen === SCREEN_WIN) drawWin(state, ui);
    else if (screen === SCREEN_OVER) drawOver(state);
  }

  /** Turn a point in CSS pixels on the canvas back into world coordinates. */
  function screenToWorld(sx, sy) {
    return {
      x: camera.x + (sx - cssWidth / 2) / camera.scale,
      y: camera.y + (sy - cssHeight / 2) / camera.scale,
    };
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw, screenToWorld };
}
