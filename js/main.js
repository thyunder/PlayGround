// NIGHTLINE: KOWLOON — live title scene, ride loop, traffic, cameras, input and HUD.
import * as THREE from '../vendor/three.module.min.js';
import { ROAD, bend, hill, roadYaw, zoneAt, clamp, lerp, smoothstep, damp, mod, mulberry32, TAU } from './utils.js';
import { buildTextures } from './textures.js';
import { createWorld } from './world.js';
import { createBike } from './bike.js';
import { createVehicleFactory, VEHICLE_SPECS } from './vehicles.js';
import { NightAudio } from './audio.js';
import { MistSystem, SparkSystem } from './glow.js';

const $ = (id) => document.getElementById(id);
const body = document.body;
const ui = {
  app: $('app'), canvas: $('scene'), visor: $('visor'), mist: $('mist'), boot: $('boot'),
  intro: $('intro'), ride: $('ride'), speedVal: $('speedVal'), distVal: $('distVal'),
  btnCam: $('btnCam'), btnAudio: $('btnAudio'), btnZen: $('btnZen'),
  padSurge: $('padSurge'), padEase: $('padEase'), steerHint: $('steerHint'), zenExit: $('zenExit'),
};
const params = new URLSearchParams(location.search);
const NO_ADAPT = params.has('hq');

// ── renderer, scene, camera ──────────────────────────────────────────────────
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas: ui.canvas, antialias: true, alpha: false, stencil: false, powerPreference: 'high-performance' });
} catch (err) {
  ui.boot.textContent = 'WEBGL UNAVAILABLE';
  throw err;
}
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.3;
renderer.setClearColor(0x05070e, 1);

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0x090e18, ROAD.fogNear, ROAD.fogFar);
const camera = new THREE.PerspectiveCamera(61, 1, 0.08, 2300);

// Night key/fill so the carbon bike, vehicles and concrete read against the dark city.
scene.add(new THREE.HemisphereLight(0x8fb4e4, 0x2b140c, 1.7));
const moonKey = new THREE.DirectionalLight(0xa9c8ff, 1.2); moonKey.position.set(-5, 12, 6); scene.add(moonKey);
const warmKey = new THREE.DirectionalLight(0xffb070, 0.55); warmKey.position.set(6, 5, -9); scene.add(warmKey);

const shared = { uTravel: { value: 24 }, uTime: { value: 0 }, uViewH: { value: 900 } };
const T = buildTextures();
const world = createWorld(scene, T, shared);
const bike = createBike(scene, T, shared);
const factory = createVehicleFactory(scene, T, shared);
const mist = new MistSystem(scene, T.mist, shared, 150);
const sparks = new SparkSystem(scene, shared, 170);
const audio = new NightAudio();
const rng = mulberry32(90210);

// ── game state ───────────────────────────────────────────────────────────────
const START_TRAVEL = 24;
const state = {
  travel: START_TRAVEL, speed: 34, px: 0, vx: 0, steerS: 0, lean: 0, yawVis: roadYaw(START_TRAVEL + 1.6),
  boostV: 0, easeV: 0, slip: 0, invuln: 0, hover: 0.02, hoverKick: 0,
  shake: 0, scrapeFx: 0, crashCount: 0,
};
let riding = false, visorCam = false, zen = false, muted = false;
let slowmoT = 0, time = 0, displayTime = 0;
let steerHintT = 0;
let camFov = 61, visorBlend = 0, titleBlend = 1;

// ── traffic ──────────────────────────────────────────────────────────────────
const VEH_VIS = 780;
const FLEET = [['truck', 4], ['bus', 4], ['cab', 10]];
const traffic = [];
const variantCount = { truck: 0, bus: 0, cab: 0 };
for (const [type, count] of FLEET) {
  const spec = VEHICLE_SPECS[type];
  for (let i = 0; i < count; i++) {
    const group = factory.create(type, variantCount[type]++);
    traffic.push({
      type, spec, group, on: false, allowed: type === 'truck' ? [0, 3] : [0, 1, 2, 3],
      d: 0, lane: 0, lat: 0, speed: 30, prevS: 0, laneT: 6, lc: null, scrapeT: 0, phase: rng() * TAU,
    });
  }
}

function lanesOf(v) { return v.lc ? [v.lane, v.lc.to] : [v.lane]; }

function assignVehicle(v, lane, d) {
  v.lane = lane; v.lat = ROAD.lanes[lane]; v.d = d; v.on = true;
  v.speed = lerp(v.spec.speed[0], v.spec.speed[1], rng());
  v.prevS = d - state.travel; v.lc = null; v.laneT = 6 + rng() * 13; v.scrapeT = 0;
  const s = v.prevS;
  v.group.position.set(bend(d) - bend(state.travel) + v.lat, hill(d) - hill(state.travel), -s);
  v.group.rotation.y = roadYaw(d);
  v.group.visible = s < VEH_VIS && s > -90;
  const gm = v.group.userData.glowMat;
  if (gm && gm.uniforms.uSignal) gm.uniforms.uSignal.value = 0;
}

function placeVehicle(v, sMin, sMax, playerClear = 0) {
  for (let attempt = 0; attempt < 16; attempt++) {
    const lane = v.allowed[Math.floor(rng() * v.allowed.length)];
    const s = lerp(sMin, sMax, rng());
    const d = state.travel + s;
    if (s < playerClear && Math.abs(ROAD.lanes[lane] - state.px) < 3.2) continue;
    let ok = true;
    for (const o of traffic) {
      if (o === v || !o.on) continue;
      if (!lanesOf(o).includes(lane)) continue;
      if (Math.abs(o.d - d) < (o.spec.length + v.spec.length) / 2 + 13) { ok = false; break; }
    }
    if (ok) { assignVehicle(v, lane, d); return; }
  }
  // Fallback: stack further ahead in a random allowed lane (hidden in fog until approached).
  const lane = v.allowed[Math.floor(rng() * v.allowed.length)];
  let d = state.travel + sMax + 55;
  for (let k = 0; k < 24; k++) {
    let clash = false;
    for (const o of traffic) {
      if (o === v || !o.on) continue;
      if (!lanesOf(o).includes(lane)) continue;
      if (Math.abs(o.d - d) < (o.spec.length + v.spec.length) / 2 + 13) { clash = true; break; }
    }
    if (!clash) break;
    d += 48;
  }
  assignVehicle(v, lane, d);
}

function laneFreeFor(v, to) {
  for (const o of traffic) {
    if (o === v || !o.on) continue;
    if (!lanesOf(o).includes(to)) continue;
    if (Math.abs(o.d - v.d) < (o.spec.length + v.spec.length) / 2 + 18) return false;
  }
  if (riding) {
    const s = v.d - state.travel;
    if (s > -10 && s < 28 && Math.abs(state.px - ROAD.lanes[to]) < 2.4) return false;
  }
  return true;
}

for (const v of traffic) placeVehicle(v, 42, 520, 62);

function setSlowmo(on) {
  if (body.classList.contains('slowmo') !== on) body.classList.toggle('slowmo', on);
}

function crashInto(v, s, dx) {
  if (!riding || state.invuln > 0) return;
  state.crashCount++;
  state.invuln = 1.5;
  slowmoT = 1.15;
  state.shake = 1;
  state.hoverKick = -0.2;
  // Shove the rider clearly clear of the struck vehicle's lateral hit zone so
  // the same vehicle cannot immediately re-collide when grace expires.
  let pushDir = Math.abs(dx) < 0.08 ? (state.vx >= 0 ? 1 : -1) : Math.sign(dx);
  if (Math.abs(state.px + pushDir * 2.6) > ROAD.steerLimit) pushDir = -pushDir;
  state.vx = pushDir * 7.4;
  state.px = clamp(state.px + pushDir * 1.75, -ROAD.steerLimit, ROAD.steerLimit);
  const before = state.speed;
  state.speed = Math.min(state.speed * 0.32, Math.max(9.5, v.speed * 0.45));
  const hitS = clamp(s, -v.spec.length / 2, v.spec.length / 2);
  for (let k = 0; k < 3; k++) {
    sparks.burst(state.travel + hitS + (rng() - 0.5) * 1.5, state.px + pushDir * 0.28, 0.5 + k * 0.28, 22, 8 + k * 2.2, pushDir, state.speed - v.speed);
  }
  for (let k = 0; k < 4; k++) {
    mist.spawn({
      d: state.travel + (rng() - 0.3) * 3, lat: state.px + (rng() - 0.5) * 2.2, y: 0.25 + rng() * 0.5,
      vd: v.speed * 0.5, vlat: (rng() - 0.5) * 2 + pushDir, vy: 0.8 + rng() * 1.2,
      life: 1.2 + rng() * 0.8, s0: 1.4, s1: 6.0, color: [0.52, 0.6, 0.72], a: 0.24,
    });
  }
  audio.crash(clamp(0.7 + before / 75, 0.75, 1.25));
  setSlowmo(true);
}

function updateTraffic(dt, t) {
  const travel = state.travel;
  let draftTarget = 0;
  for (const v of traffic) {
    if (!v.on) continue;
    v.d += v.speed * dt;
    if (v.scrapeT > 0) v.scrapeT -= dt;
    let s = v.d - travel;
    // Keep a steady stream of traffic around the rider: once a vehicle has been
    // passed (or has pulled far ahead) it re-enters the flow in the near/mid field.
    if (s < -v.spec.length / 2 - 18) { placeVehicle(v, 210, 420, 0); s = v.d - travel; }
    else if (s > 780) { placeVehicle(v, 200, 410, 0); s = v.d - travel; }

    // occasional lane changes with blinking indicators
    v.laneT -= dt;
    if (!v.lc && v.laneT <= 0) {
      v.laneT = 8 + rng() * 14;
      const opts = v.allowed.filter(l => Math.abs(l - v.lane) === 1);
      if (opts.length && rng() < 0.6) {
        const to = opts[Math.floor(rng() * opts.length)];
        if (laneFreeFor(v, to)) v.lc = { from: v.lane, to, t: 0, dur: 2.4 + rng() * 1.4 };
      }
    }
    if (v.lc) {
      v.lc.t += dt / v.lc.dur;
      const k = smoothstep(0, 1, clamp(v.lc.t, 0, 1));
      v.lat = lerp(ROAD.lanes[v.lc.from], ROAD.lanes[v.lc.to], k);
      if (v.lc.t >= 1) { v.lane = v.lc.to; v.lat = ROAD.lanes[v.lane]; v.lc = null; }
    }
    const gm = v.group.userData.glowMat;
    if (gm && gm.uniforms.uSignal) gm.uniforms.uSignal.value = v.lc ? (v.lc.to > v.lc.from ? 1 : -1) : 0;

    v.group.position.set(bend(v.d) - bend(travel) + v.lat, hill(v.d) - hill(travel), -s);
    v.group.rotation.y = roadYaw(v.d);
    v.group.visible = s < VEH_VIS && s > -90;
    if (v.group.visible) {
      const mats = v.group.userData.panelMats;
      if (mats && mats.length) {
        const b = 0.84 + 0.16 * Math.sin(t * 2.6 + v.phase);
        for (const m of mats) m.color.setScalar(b);
      }
    }

    const half = v.spec.length / 2;
    const dx = state.px - v.lat, adx = Math.abs(dx);
    if (s > half + 2 && s < half + 30 && adx < v.spec.hitW * 0.72 + 0.55) {
      const g = 1 - (s - half - 2) / 28;
      if (g > draftTarget) draftTarget = Math.min(1, g);
    }

    if (riding && s < VEH_VIS) {
      // close-pass whoosh as a vehicle slides past the rider
      if (v.prevS > 0 && s <= 0 && adx < v.spec.hitW + 2.2 && state.invuln <= 0) {
        const side = v.lat > state.px ? 1 : -1;
        audio.whoosh(side, clamp(1.15 - adx * 0.16, 0.55, 1));
        state.shake = Math.max(state.shake, 0.22);
      }
      const latHit = v.spec.hitW + 0.34;
      if (state.invuln <= 0) {
        if (Math.abs(s) < half + 1.15 && adx < latHit) {
          crashInto(v, s, dx);
        } else if (Math.abs(s) < half + 0.9 && adx < latHit + 0.36) {
          const side = dx >= 0 ? 1 : -1;
          if (v.scrapeT <= 0) {
            v.scrapeT = 0.12;
            sparks.burst(travel, state.px + side * 0.32, 0.62, 13, 5.0, side, v.speed - state.speed);
            audio.sparks(0.34, side * 0.75);
            state.shake = Math.max(state.shake, 0.3);
          }
          state.speed = Math.max(11, state.speed - 20 * dt);
          state.scrapeFx = 1;
        }
      }
    }
    v.prevS = s;
  }
  state.slip = damp(state.slip, clamp(draftTarget, 0, 1), 4.5, dt);
}

// Gentle lane-picking autopilot for the live title scene behind the RIDE overlay.
let autoLane = 1, autoTimer = 0;
function autopilotSteer(dt) {
  autoTimer -= dt;
  if (autoTimer <= 0) {
    autoTimer = 0.5;
    let bestLane = autoLane, bestScore = -1e9;
    for (let l = 0; l < 4; l++) {
      let nearest = 150;
      for (const v of traffic) {
        if (!v.on || !lanesOf(v).includes(l)) continue;
        const s = v.d - state.travel - v.spec.length / 2;
        if (s > -4) nearest = Math.min(nearest, s);
      }
      const score = nearest + (l === 1 || l === 2 ? 10 : 0) - Math.abs(ROAD.lanes[l] - state.px) * 1.2;
      if (score > bestScore) { bestScore = score; bestLane = l; }
    }
    autoLane = bestLane;
  }
  return clamp((ROAD.lanes[autoLane] - state.px) * 0.32 - state.vx * 0.07, -0.9, 0.9);
}

// ── cameras ──────────────────────────────────────────────────────────────────
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3();
function updateCamera(dt, t, sn) {
  titleBlend = damp(titleBlend, riding ? 0 : 1, 2.4, dt);
  visorBlend = damp(visorBlend, visorCam ? 1 : 0, 5.5, dt);
  const travel = state.travel, px = state.px, yaw = state.yawVis;
  const fovChase = 59 + sn * 10 + state.boostV * 3;
  const fovVisor = 71 + sn * 10 + state.boostV * 4;
  camFov = damp(camFov, lerp(fovChase, fovVisor, visorBlend), 3.2, dt);
  camera.fov = camFov;
  camera.updateProjectionMatrix();
  shared.uViewH.value = ui.canvas.height / (2 * Math.tan(THREE.MathUtils.degToRad(camFov) / 2));

  const shake = state.shake;
  const rumble = sn * 0.012 + state.boostV * 0.02 + state.scrapeFx * 0.055 + shake * 0.2;
  const n1 = Math.sin(t * 41.3) * 0.6 + Math.sin(t * 67.1 + 1.7) * 0.4;
  const n2 = Math.sin(t * 53.7 + 0.6) * 0.6 + Math.sin(t * 79.3 + 2.1) * 0.4;
  const tb = titleBlend;

  const camCurveX = bend(travel - 5) - bend(travel);
  const lookCurveX = bend(travel + 18) - bend(travel);
  // Title framing: slide the camera left so the bike sits right of the title lockup.
  const chaseX = px * 0.62 + camCurveX * 0.5 - 2.1 * tb;
  const chaseY = 2.62 + state.hover * 0.5 + Math.sin(t * 1.7) * 0.025 + 0.15 * tb;
  const chaseZ = 7.25 + 0.5 * tb;
  const chaseLX = px * 0.82 + lookCurveX * 0.9 - 1.15 * tb;
  const chaseLY = 1.12 + state.hover * 0.45 + 0.1 * tb;
  const chaseLZ = -17;

  // Visor / cockpit camera sits just behind the hidden rider's eye line.
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const eyeZ = 0.18;
  const vPosX = px + eyeZ * sy;
  const vPosY = state.hover + 1.59 + 0.012 * Math.sin(t * 2.15) - state.easeV * 0.04 + state.boostV * 0.03 + n2 * rumble * 0.5;
  const vPosZ = eyeZ * cy;
  const fx = -sy, fz = -cy;
  const vLookX = vPosX + fx * 26 + state.steerS * 2.4;
  const vLookY = vPosY - 0.85;
  const vLookZ = vPosZ + fz * 26;

  const vb = visorBlend;
  camPos.set(lerp(chaseX, vPosX, vb) + n1 * rumble, lerp(chaseY, vPosY, vb) + n2 * rumble * 0.55, lerp(chaseZ, vPosZ, vb));
  camLook.set(lerp(chaseLX, vLookX, vb) + n1 * rumble * 0.3, lerp(chaseLY, vLookY, vb) + n2 * rumble * 0.18, lerp(chaseLZ, vLookZ, vb));
  camera.position.copy(camPos);
  camera.up.set(0, 1, 0);
  camera.lookAt(camLook);
  const roll = lerp(-state.lean * 0.11 - state.steerS * 0.012, -state.lean * 0.55, vb) + n2 * shake * 0.014;
  camera.rotateZ(roll);
}

// ── visor glass HUD overlay ──────────────────────────────────────────────────
const vcanvas = ui.visor, vctx = vcanvas.getContext('2d');
let visorW = 1, visorH = 1, visorDpr = 1, visorWasDrawn = false, visorTick = 0;
const fract = (x) => x - Math.floor(x);

function drawVisor(t, sn) {
  if (visorBlend < 0.02) {
    if (visorWasDrawn) { vctx.setTransform(1, 0, 0, 1, 0, 0); vctx.clearRect(0, 0, vcanvas.width, vcanvas.height); visorWasDrawn = false; }
    return;
  }
  if ((visorTick++ & 1) === 1) return;
  visorWasDrawn = true;
  const x = vctx, w = visorW, h = visorH, s = Math.min(w / 1280, h / 720);
  x.setTransform(visorDpr, 0, 0, visorDpr, 0, 0);
  x.clearRect(0, 0, w, h);
  x.save();
  x.globalAlpha = smoothstep(0.08, 0.9, visorBlend);

  // lens edge shading
  let g = x.createRadialGradient(w * 0.5, h * 0.52, Math.min(w, h) * 0.33, w * 0.5, h * 0.52, w * 0.62);
  g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.74, 'rgba(2,6,12,.16)'); g.addColorStop(1, 'rgba(1,3,7,.6)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);

  // diagonal glass sheen
  g = x.createLinearGradient(0, 0, w * 0.55, h * 0.5);
  g.addColorStop(0, 'rgba(150,215,255,.055)'); g.addColorStop(0.4, 'rgba(150,215,255,.012)'); g.addColorStop(1, 'rgba(150,215,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, w, h);

  // helmet frame lines
  x.lineCap = 'round';
  x.strokeStyle = 'rgba(120,220,255,.22)'; x.lineWidth = 1.6 * s;
  for (const m of [false, true]) {
    const X = (v) => m ? w - v : v;
    x.beginPath(); x.moveTo(X(w * 0.032), h * 0.2);
    x.bezierCurveTo(X(w * 0.085), h * 0.4, X(w * 0.094), h * 0.64, X(w * 0.155), h * 0.87); x.stroke();
    x.beginPath(); x.moveTo(X(w * 0.108), h * 0.18); x.lineTo(X(w * 0.128), h * 0.265); x.stroke();
  }
  x.strokeStyle = 'rgba(255,168,34,.22)'; x.lineWidth = 1.1 * s;
  x.beginPath(); x.moveTo(w * 0.042, h * 0.3); x.lineTo(w * 0.052, h * 0.45);
  x.moveTo(w * 0.958, h * 0.3); x.lineTo(w * 0.948, h * 0.45); x.stroke();

  // top compass ticks
  x.strokeStyle = 'rgba(150,228,255,.2)'; x.lineWidth = 1 * s;
  for (let i = 0; i < 21; i++) {
    const u = (i - 10) / 10, xx = w * 0.5 + u * Math.min(w * 0.17, 230 * s);
    const len = (i % 5 === 0 ? 12 : 6) * s;
    x.beginPath(); x.moveTo(xx, h * 0.075); x.lineTo(xx + u * 0.7 * s, h * 0.075 + len); x.stroke();
  }

  // centre reticle
  const cx = w * 0.5, cyR = h * 0.455, warm = state.slip > 0.25;
  x.strokeStyle = warm ? 'rgba(255,176,64,.5)' : 'rgba(130,230,255,.36)'; x.lineWidth = 1.3 * s;
  x.beginPath();
  x.moveTo(cx - 26 * s, cyR); x.lineTo(cx - 9 * s, cyR);
  x.moveTo(cx + 9 * s, cyR); x.lineTo(cx + 26 * s, cyR);
  x.moveTo(cx, cyR - 12 * s); x.lineTo(cx, cyR - 5 * s);
  x.stroke();
  x.fillStyle = warm ? 'rgba(255,176,64,.6)' : 'rgba(130,230,255,.5)';
  x.beginPath(); x.arc(cx, cyR, 1.6 * s, 0, TAU); x.fill();

  // speed arc
  const arcR = Math.min(w * 0.29, h * 0.5), ay = h * 0.875;
  x.lineWidth = 2 * s; x.strokeStyle = 'rgba(120,220,255,.12)';
  x.beginPath(); x.arc(w * 0.5, ay, arcR, Math.PI * 1.18, Math.PI * 1.82); x.stroke();
  const u = clamp(sn * 0.78 + state.boostV * 0.22, 0, 1);
  x.lineWidth = 3 * s; x.strokeStyle = warm ? 'rgba(255,170,50,.46)' : 'rgba(80,230,255,.42)';
  x.beginPath(); x.arc(w * 0.5, ay, arcR, Math.PI * 1.18, Math.PI * 1.18 + Math.PI * 0.64 * u); x.stroke();
  x.lineWidth = 1 * s; x.strokeStyle = 'rgba(140,228,255,.22)';
  for (let i = 0; i <= 12; i++) {
    const a = Math.PI * (1.18 + 0.64 * i / 12), on = i / 12 <= u;
    if (!on) continue;
    const r0 = arcR + 7 * s, r1 = arcR + (i % 3 === 0 ? 14 : 10) * s;
    x.beginPath(); x.moveTo(w * 0.5 + Math.cos(a) * r0, ay + Math.sin(a) * r0);
    x.lineTo(w * 0.5 + Math.cos(a) * r1, ay + Math.sin(a) * r1); x.stroke();
  }

  // rain droplets streaking across the visor
  for (let i = 0; i < 30; i++) {
    const r1 = fract(Math.sin(i * 12.9898 + 3.1) * 43758.5453);
    const r2 = fract(Math.sin(i * 78.233 + 1.7) * 24634.6345);
    const r3 = fract(Math.sin(i * 37.719 + 4.1) * 14375.854);
    const yy = (r2 + t * (0.012 + r3 * 0.045) * (0.45 + sn)) % 1;
    const xx = r1 + Math.sin(t * 0.6 + i) * 0.004 + (r3 - 0.5) * 0.02;
    if (Math.abs(xx - 0.5) > 0.45) continue;
    const len = (10 + r3 * 34) * s * (0.5 + sn * 0.7);
    x.strokeStyle = `rgba(190,228,250,${(0.045 + r3 * 0.095).toFixed(3)})`;
    x.lineWidth = Math.max(1, (1 + r1 * 1.2) * s);
    x.beginPath(); x.moveTo(xx * w, yy * h);
    x.lineTo(xx * w - 1.5 * s * (0.4 + state.steerS), yy * h - len); x.stroke();
  }
  x.restore();
}

// ── mist, sparks ─────────────────────────────────────────────────────────────
let mistAcc = 0, mistAcc2 = 0, mistPick = 0;
function updateMist(dt, tunnelAmt) {
  mistAcc += dt;
  if (mistAcc > 0.045) {
    mistAcc = 0;
    for (let k = 0; k < 4; k++) {
      mistPick = (mistPick + 1) % traffic.length;
      const v = traffic[mistPick];
      if (!v.on || !v.group.visible) continue;
      const s = v.d - state.travel;
      if (s < 5 || s > 210) continue;
      const col = v.type === 'truck' ? [0.4, 0.5, 0.64] : [0.34, 0.45, 0.6];
      mist.spawn({
        d: v.d - v.spec.length / 2 - 0.5, lat: v.lat + (rng() - 0.5) * v.spec.width, y: 0.24 + rng() * 0.35,
        vd: v.speed * 0.45, vlat: (rng() - 0.5) * 0.9, vy: 0.45 + rng() * 0.7,
        life: 1.1 + rng() * 0.9, s0: 0.9, s1: 4.6, color: col, a: 0.15 + rng() * 0.08,
      });
      break;
    }
  }
  mistAcc2 += dt;
  if (mistAcc2 > 0.10) {
    mistAcc2 = 0;
    const s = 12 + rng() * 125, lat = (rng() - 0.5) * 14;
    const warm = rng() < 0.38;
    mist.spawn({
      d: state.travel + s, lat, y: 0.2 + rng() * 1.5, vd: 0, vlat: (rng() - 0.5) * 0.4, vy: 0.25 + rng() * 0.3,
      life: 2.4, s0: 1.2, s1: 6.0, color: warm ? [0.46, 0.32, 0.2] : [0.22, 0.33, 0.48], a: 0.09 + tunnelAmt * 0.08,
    });
  }
  mist.update(dt, state.travel);
}

// ── HUD & atmosphere DOM ─────────────────────────────────────────────────────
const hudCache = { s: '', d: '', m: -1 };
function updateHud(dt, sn, tunnelAmt) {
  if (steerHintT > 0) { steerHintT -= dt; if (steerHintT <= 0) ui.steerHint.classList.remove('show'); }
  if (!riding) return;
  const kmh = Math.round(state.speed * 3.6);
  const stxt = String(kmh).padStart(3, '0');
  if (stxt !== hudCache.s) { ui.speedVal.textContent = stxt; hudCache.s = stxt; }
  const dtxt = Math.max(0, (state.travel - START_TRAVEL) / 1000).toFixed(2);
  if (dtxt !== hudCache.d) { ui.distVal.textContent = dtxt; hudCache.d = dtxt; }
  const m = clamp(0.08 + sn * 0.2 + tunnelAmt * 0.22 + state.slip * 0.12 + state.scrapeFx * 0.25, 0, 0.85);
  if (Math.abs(m - hudCache.m) > 0.012) { ui.mist.style.opacity = m.toFixed(3); hudCache.m = m; }
}

// ── sizing & adaptive resolution ─────────────────────────────────────────────
const coarse = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
const baseDpr = Math.min(window.devicePixelRatio || 1, coarse ? 1.6 : 2);
let resScale = 1;
function resize() {
  const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
  renderer.setPixelRatio(baseDpr * resScale);
  renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  visorDpr = Math.min(window.devicePixelRatio || 1, 1.5);
  vcanvas.width = Math.max(1, Math.round(w * visorDpr));
  vcanvas.height = Math.max(1, Math.round(h * visorDpr));
  visorW = w; visorH = h; visorWasDrawn = false;
}
window.addEventListener('resize', resize);
window.addEventListener('orientationchange', () => setTimeout(resize, 120));

let perfT = 0, perfAcc = 0, perfN = 0, perfGood = 0;
function adapt(dt) {
  if (NO_ADAPT || !riding) return;
  perfT += dt; perfAcc += Math.min(dt, 0.12); perfN++;
  if (perfT < 2.4) return;
  const avg = perfAcc / perfN; perfT = 0; perfAcc = 0; perfN = 0;
  if (avg > 1 / 45 && resScale > 0.68) { resScale = Math.max(0.68, resScale - 0.12); perfGood = 0; resize(); }
  else if (avg < 1 / 57) { perfGood++; if (perfGood >= 5 && resScale < 1) { resScale = Math.min(1, resScale + 0.06); perfGood = 0; resize(); } }
  else perfGood = 0;
}

// ── input & UI wiring ────────────────────────────────────────────────────────
const keys = { left: false, right: false, surge: false, ease: false };
const touch = { id: null, steer: 0, startX: 0, base: 0 };
const pads = { surge: false, ease: false };

function hideSteerHint() { steerHintT = 0; ui.steerHint.classList.remove('show'); }

function clearHeld() {
  keys.left = keys.right = keys.surge = keys.ease = false;
  pads.surge = pads.ease = false;
  touch.id = null; touch.steer = 0;
  ui.padSurge.classList.remove('active'); ui.padEase.classList.remove('active');
}

function startRide() {
  if (riding) return;
  riding = true;
  body.classList.add('riding');
  ui.intro.classList.add('hidden');
  audio.init();
  if (muted) audio.setMuted(true);
  ui.steerHint.classList.add('show');
  steerHintT = 5.5;
  autoTimer = 0;
  touch.id = null; touch.steer = 0;
  state.invuln = 0.7; // brief grace as control is handed over
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
}

function toggleCam() {
  visorCam = !visorCam;
  body.classList.toggle('visor', visorCam);
  ui.visor.style.opacity = visorCam ? '1' : '0';
}
function toggleMute() {
  muted = !muted;
  body.classList.toggle('muted', muted);
  audio.setMuted(muted);
}
function setZen(on) {
  zen = !!on;
  body.classList.toggle('zen', zen);
  if (zen) clearHeld();
}

function bindPad(el, key) {
  const down = (e) => {
    e.preventDefault(); e.stopPropagation();
    pads[key] = true; el.classList.add('active');
    try { el.setPointerCapture(e.pointerId); } catch { /* noop */ }
  };
  const up = () => { pads[key] = false; el.classList.remove('active'); };
  el.addEventListener('pointerdown', down);
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('lostpointercapture', up);
}
bindPad(ui.padSurge, 'surge');
bindPad(ui.padEase, 'ease');

ui.app.addEventListener('pointerdown', (e) => {
  if (!riding || touch.id !== null) return;
  if (e.target instanceof Element && e.target.closest('button')) return;
  if (e.pointerType === 'mouse' && e.button !== 0) return;
  touch.id = e.pointerId; touch.startX = e.clientX; touch.base = touch.steer;
  try { ui.app.setPointerCapture(e.pointerId); } catch { /* noop */ }
  hideSteerHint();
});
ui.app.addEventListener('pointermove', (e) => {
  if (e.pointerId !== touch.id) return;
  const sens = Math.max(110, window.innerWidth * 0.16);
  touch.steer = clamp(touch.base + (e.clientX - touch.startX) / sens, -1, 1);
  if (Math.abs(touch.steer) > 0.08) hideSteerHint();
});
const endDrag = (e) => { if (e.pointerId !== touch.id) return; touch.id = null; touch.steer = 0; };
ui.app.addEventListener('pointerup', endDrag);
ui.app.addEventListener('pointercancel', endDrag);
ui.app.addEventListener('lostpointercapture', endDrag);

window.addEventListener('keydown', (e) => {
  const c = e.code;
  if (c === 'Space' || c.startsWith('Arrow')) e.preventDefault();
  if (e.repeat) return;
  switch (c) {
    case 'ArrowLeft': case 'KeyA': keys.left = true; hideSteerHint(); break;
    case 'ArrowRight': case 'KeyD': keys.right = true; hideSteerHint(); break;
    case 'ArrowUp': case 'KeyW': case 'ShiftLeft': case 'ShiftRight': keys.surge = true; break;
    case 'ArrowDown': case 'KeyS': keys.ease = true; break;
    case 'Space': if (!riding) startRide(); else keys.surge = true; break;
    case 'Enter': if (!riding) startRide(); break;
    case 'KeyC': toggleCam(); break;
    case 'KeyM': toggleMute(); break;
    case 'KeyZ': setZen(!zen); break;
    case 'Escape': if (zen) setZen(false); break;
  }
});
window.addEventListener('keyup', (e) => {
  const c = e.code;
  if (c === 'ArrowLeft' || c === 'KeyA') keys.left = false;
  else if (c === 'ArrowRight' || c === 'KeyD') keys.right = false;
  else if (c === 'ArrowUp' || c === 'KeyW' || c === 'ShiftLeft' || c === 'ShiftRight' || c === 'Space') keys.surge = false;
  else if (c === 'ArrowDown' || c === 'KeyS') keys.ease = false;
});
window.addEventListener('blur', clearHeld);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { clearHeld(); if (audio.ctx && audio.ctx.state === 'running') audio.ctx.suspend().catch(() => {}); }
  else if (audio.ready) audio.resume();
});

ui.ride.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); startRide(); });
ui.intro.addEventListener('click', (e) => {
  if (e.target instanceof Element && e.target.closest('button')) return;
  startRide();
});
ui.btnCam.addEventListener('click', (e) => { e.stopPropagation(); toggleCam(); });
ui.btnAudio.addEventListener('click', (e) => { e.stopPropagation(); toggleMute(); });
ui.btnZen.addEventListener('click', (e) => { e.stopPropagation(); setZen(true); });
ui.zenExit.addEventListener('click', (e) => { e.stopPropagation(); setZen(false); });

// ── simulation step ──────────────────────────────────────────────────────────
function step(dt) {
  time += dt;
  const slow = slowmoT > 0;
  const simDt = dt * (slow ? 0.5 : 1);

  if (state.invuln > 0) state.invuln = Math.max(0, state.invuln - dt);
  if (slowmoT > 0) { slowmoT = Math.max(0, slowmoT - dt); if (slowmoT === 0) setSlowmo(false); }
  state.shake *= Math.exp(-4.2 * dt);
  state.scrapeFx *= Math.exp(-5.5 * dt);
  state.hoverKick += (0 - state.hoverKick) * (1 - Math.exp(-3.5 * dt));

  // steering target
  const kSteer = (keys.left ? -1 : 0) + (keys.right ? 1 : 0);
  const steerTarget = riding ? clamp(kSteer + touch.steer, -1, 1) : autopilotSteer(dt);
  state.steerS = damp(state.steerS, steerTarget, 7, dt);

  const surgeHeld = riding && (keys.surge || pads.surge);
  const easeHeld = riding && (keys.ease || pads.ease);
  state.boostV = damp(state.boostV, surgeHeld ? 1 : 0, surgeHeld ? 3.4 : 2.4, dt);
  state.easeV = damp(state.easeV, easeHeld ? 1 : 0, 4.5, dt);

  // lateral handling
  state.vx = damp(state.vx, state.steerS * (8.2 + 1.5 * state.boostV), 6.2, dt);
  state.px += state.vx * simDt;
  if (state.px > ROAD.steerLimit) { state.px = ROAD.steerLimit; state.vx = Math.min(0, state.vx); }
  else if (state.px < -ROAD.steerLimit) { state.px = -ROAD.steerLimit; state.vx = Math.max(0, state.vx); }
  state.travel += state.speed * simDt;
  state.lean = damp(state.lean, clamp(state.steerS * 0.48 + state.vx * 0.012, -0.55, 0.55), 7, dt);
  state.yawVis = damp(state.yawVis, roadYaw(state.travel + 1.6), 5, dt);

  // traffic, collisions, drafting
  updateTraffic(simDt, time);

  // longitudinal speed
  const speedN = clamp((state.speed - 22) / 40, 0, 1);
  let targetSpeed = riding
    ? 44 + state.boostV * 20 - state.easeV * 24 + state.slip * 5.5
    : 33.5 + Math.sin(time * 0.17) * 1.8;
  if (slowmoT > 0) targetSpeed = Math.min(targetSpeed, 19);
  const accel = state.speed < targetSpeed ? 0.42 + state.boostV * 0.55 : 0.95;
  state.speed = Math.max(0, damp(state.speed, targetSpeed, accel, simDt));

  // hover float (slight jitter grows with speed)
  const jitter = (0.004 + speedN * 0.006);
  state.hover = 0.018 + 0.028 * Math.sin(time * 2.15) + Math.sin(time * 31.7) * jitter + state.hoverKick;

  // zone / tunnel atmosphere
  const zone = zoneAt(state.travel);
  const dd = mod(state.travel, ROAD.cycle);
  const tunnelAmt = smoothstep(ROAD.zoneLen * 2, ROAD.zoneLen * 2 + 28, dd) * (1 - smoothstep(ROAD.cycle - 34, ROAD.cycle, dd));
  scene.fog.near = lerp(ROAD.fogNear, 24, tunnelAmt);
  scene.fog.far = lerp(ROAD.fogFar, 380, tunnelAmt);

  // bike pose & FX
  bike.update({
    dt: simDt, time, px: state.px, leanAngle: state.lean, steer: state.steerS, speed: state.speed,
    boost: state.boostV, slip: state.slip, visor: visorBlend > 0.55, hover: state.hover, yaw: state.yawVis,
    roadK: 0, throttle: clamp(0.5 + state.boostV * 0.45 - state.easeV * 0.5, 0, 1),
    braking: easeHeld || slowmoT > 0.15,
  });

  updateCamera(dt, time, speedN);
  audio.update(dt, { speed: state.speed, surge: state.boostV, slip: state.slip, tunnel: tunnelAmt });
  world.update({
    dt, time, travel: state.travel, camera, zone, tunnelAmt, fov: camFov,
    speed: state.speed, slip: state.slip, flash: audio.thunderFlash,
  });
  updateMist(simDt, tunnelAmt);
  sparks.update(simDt, state.travel, 9.5);
  updateHud(dt, speedN, tunnelAmt);
  drawVisor(time, speedN);
  adapt(dt);
}

// ── boot & loop ──────────────────────────────────────────────────────────────
let lastNow = performance.now(), booted = false;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = (now - lastNow) / 1000; lastNow = now;
  if (!(dt > 0)) dt = 1 / 60;
  dt = Math.min(dt, 0.05);
  step(dt);
  renderer.render(scene, camera);
  if (!booted) {
    booted = true;
    requestAnimationFrame(() => { ui.boot.classList.add('done'); body.classList.add('ready'); });
  }
}

window.__nightline = {
  state, traffic, camera, scene, renderer, audio, world, bike,
  startRide, toggleCam, toggleMute, setZen,
  get riding() { return riding; },
  get visor() { return visorCam; },
  get zen() { return zen; },
  get muted() { return muted; },
  get slowmo() { return slowmoT; },
  setInput: (o) => {
    if (o.left !== undefined) keys.left = o.left;
    if (o.right !== undefined) keys.right = o.right;
    if (o.surge !== undefined) keys.surge = o.surge;
    if (o.ease !== undefined) keys.ease = o.ease;
    if (o.touchSteer !== undefined) touch.steer = o.touchSteer;
  },
  // Deterministic simulation stepping for tests (does not render).
  advance: (seconds, dt = 1 / 60) => {
    let left = seconds;
    while (left > 1e-6) { const h = Math.min(dt, left); step(h); left -= h; }
  },
  stats: () => ({
    calls: renderer.info.render.calls, triangles: renderer.info.render.triangles,
    resScale, fov: camFov, speed: state.speed, travel: state.travel, zone: zoneAt(state.travel),
    px: state.px, crashes: state.crashCount, visorBlend, titleBlend, audioReady: audio.ready,
  }),
};

resize();
step(1 / 60);
requestAnimationFrame((now) => { lastNow = now; requestAnimationFrame(frame); });



