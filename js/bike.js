// Sculpted matte-carbon hover-bike, rider silhouette, cockpit, lights and wet-road FX.
import * as THREE from '../vendor/three.module.min.js';
import { COLORS, canvas2d, rr, CJK_FONT, MONO_FONT, hexToRgb, clamp, damp, TAU } from './utils.js';
import { createGlowPoints } from './glow.js';
import { mergeStaticByMaterial } from './merge.js';

function mesh(geo, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); return m; }
function ellipsoid(mat, sx, sy, sz, x, y, z, seg = 20) { const m = mesh(new THREE.SphereGeometry(1, seg, Math.max(10, seg - 6)), mat, x, y, z); m.scale.set(sx, sy, sz); return m; }
function tube(a, b, r, mat, seg = 8) {
  const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = new THREE.Vector3().subVectors(B, A);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), seg, 1), mat);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  return m;
}

export function createBike(scene, T, shared) {
  const root = new THREE.Group(); scene.add(root);
  const lean = new THREE.Group(); root.add(lean);
  const fx = new THREE.Group(); scene.add(fx);

  // ── materials ──────────────────────────────────────────────────────────────
  const carbon = new THREE.MeshStandardMaterial({ map: T.carbon, color: 0xa9b7c8, metalness: 0.68, roughness: 0.3 });
  const carbonMatte = new THREE.MeshStandardMaterial({ map: T.carbon, color: 0x5c6876, metalness: 0.35, roughness: 0.55 });
  const darkMetal = new THREE.MeshStandardMaterial({ color: 0x0b0f15, metalness: 0.86, roughness: 0.3 });
  const brushed = new THREE.MeshStandardMaterial({ color: 0x8c98a6, metalness: 0.92, roughness: 0.24 });
  const seatMat = new THREE.MeshStandardMaterial({ color: 0x06080b, metalness: 0.1, roughness: 0.9 });
  const jacket = new THREE.MeshStandardMaterial({ color: 0x0b0e14, metalness: 0.15, roughness: 0.78 });
  const helmetMat = new THREE.MeshStandardMaterial({ color: 0x11161e, metalness: 0.78, roughness: 0.18 });
  const crimsonMat = new THREE.MeshStandardMaterial({ color: 0x8f1020, metalness: 0.5, roughness: 0.35, emissive: 0x2a0308, emissiveIntensity: 1 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x0b1b25, metalness: 0.9, roughness: 0.08, transparent: true, opacity: 0.52, side: THREE.DoubleSide });
  const headMat = new THREE.MeshBasicMaterial({ color: 0xfff1d4, toneMapped: false });
  const tailMat = new THREE.MeshBasicMaterial({ color: 0xff1c3a, toneMapped: false });
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x27e6ff, toneMapped: false });
  const turbineMat = new THREE.MeshBasicMaterial({ color: 0x45ecff, toneMapped: false });
  const underMat = new THREE.MeshBasicMaterial({ color: 0x0bd9ff, toneMapped: false });
  const accentWhite = new THREE.MeshBasicMaterial({ color: 0xcfe9ff, toneMapped: false });

  // ── main sculpted fairing (extruded silhouette along X) ────────────────────
  const shape = new THREE.Shape();
  const P = [[1.22, 0.84], [0.96, 0.99], [0.42, 1.04], [-0.1, 0.99], [-0.82, 0.96], [-1.18, 0.9], [-1.24, 0.8], [-1.04, 0.67], [-0.3, 0.6], [0.55, 0.6], [1.05, 0.7]];
  shape.moveTo(-P[0][0], P[0][1]); // shape u = -z (front = +z after rotation)
  for (let i = 1; i < P.length; i++) shape.lineTo(-P[i][0], P[i][1]);
  shape.closePath();
  const width = 0.56;
  const extrude = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelSegments: 3, bevelSize: 0.045, bevelThickness: 0.045, curveSegments: 3 });
  extrude.rotateY(Math.PI / 2); // original x -> -z, extrusion -> +x
  extrude.translate(-width / 2, 0, 0);
  const body = new THREE.Mesh(extrude, carbon); lean.add(body);

  // layered organic body volumes
  lean.add(ellipsoid(carbonMatte, 0.4, 0.29, 1.02, 0, 0.83, -0.06, 24));
  lean.add(ellipsoid(carbon, 0.29, 0.2, 0.6, 0, 0.99, -0.18, 20));              // tank fairing
  lean.add(ellipsoid(carbonMatte, 0.3, 0.22, 0.64, 0, 0.78, -0.86, 20));         // nose cowl
  lean.add(ellipsoid(carbon, 0.24, 0.19, 0.52, 0, 0.97, 0.74, 18));             // tail hump
  lean.add(ellipsoid(seatMat, 0.22, 0.075, 0.5, 0, 1.045, 0.3, 16));            // saddle
  lean.add(ellipsoid(seatMat, 0.185, 0.07, 0.24, 0, 1.1, 0.72, 14));            // pillion pad
  // side aerodynamic strakes / crimson pinstripes
  for (const s of [-1, 1]) {
    const fin = mesh(new THREE.BoxGeometry(0.045, 0.16, 1.25), carbon, s * 0.365, 0.79, -0.1); fin.rotation.x = -0.05; lean.add(fin);
    const stripe = mesh(new THREE.BoxGeometry(0.02, 0.028, 1.15), crimsonMat, s * 0.392, 0.87, -0.16); stripe.rotation.x = -0.03; lean.add(stripe);
    // lower skid / intake
    lean.add(mesh(new THREE.BoxGeometry(0.1, 0.13, 0.72), darkMetal, s * 0.345, 0.63, -0.45));
    lean.add(mesh(new THREE.BoxGeometry(0.035, 0.035, 0.52), cyanMat, s * 0.398, 0.625, -0.42));
    // front fork blades
    lean.add(tube([s * 0.17, 0.64, -0.92], [s * 0.13, 0.9, -1.12], 0.035, brushed));
    // handlebar risers
    lean.add(tube([s * 0.2, 1.0, -0.34], [s * 0.37, 1.085, -0.48], 0.022, darkMetal));
    // winglets near nose
    const wing = mesh(new THREE.BoxGeometry(0.22, 0.025, 0.3), carbon, s * 0.43, 0.82, -0.8); wing.rotation.z = s * 0.25; wing.rotation.y = s * 0.3; lean.add(wing);
  }
  // front nose tip + windscreen
  lean.add(ellipsoid(cyanMat, 0.055, 0.03, 0.09, 0, 0.83, -1.2, 10));
  const screen = mesh(new THREE.PlaneGeometry(0.52, 0.5), glass, 0, 1.17, -0.74);
  screen.rotation.x = -0.82; lean.add(screen);
  // front cowl splitter
  lean.add(mesh(new THREE.BoxGeometry(0.6, 0.035, 0.26), carbonMatte, 0, 0.66, -1.0));

  // headlights
  for (const s of [-1, 1]) {
    const hl = mesh(new THREE.BoxGeometry(0.16, 0.05, 0.05), headMat, s * 0.15, 0.86, -1.17); hl.rotation.y = s * 0.25; lean.add(hl);
    const drl = mesh(new THREE.BoxGeometry(0.03, 0.11, 0.03), accentWhite, s * 0.28, 0.84, -1.08); lean.add(drl);
  }
  lean.add(mesh(new THREE.BoxGeometry(0.5, 0.022, 0.04), accentWhite, 0, 0.805, -1.155));

  // tail light bar and plate glow
  lean.add(mesh(new THREE.BoxGeometry(0.38, 0.045, 0.045), tailMat, 0, 0.985, 1.235));
  for (const s of [-1, 1]) { const t = mesh(new THREE.BoxGeometry(0.05, 0.11, 0.04), tailMat, s * 0.19, 0.965, 1.22); t.rotation.z = s * 0.5; lean.add(t); }
  lean.add(mesh(new THREE.BoxGeometry(0.24, 0.025, 0.03), cyanMat, 0, 0.62, 1.19));

  // twin exhaust turbines
  for (const s of [-1, 1]) {
    const ty = 0.71, tx = s * 0.31, tz = 0.98;
    const housing = mesh(new THREE.CylinderGeometry(0.185, 0.155, 0.58, 20, 1, true), darkMetal, tx, ty, tz);
    housing.rotation.x = Math.PI / 2; lean.add(housing);
    const ring = mesh(new THREE.TorusGeometry(0.178, 0.03, 8, 22), brushed, tx, ty, tz + 0.29); lean.add(ring);
    const ring2 = mesh(new THREE.TorusGeometry(0.16, 0.018, 8, 20), cyanMat, tx, ty, tz + 0.3); lean.add(ring2);
    const core = mesh(new THREE.CircleGeometry(0.142, 22), turbineMat, tx, ty, tz + 0.288); core.userData.turbine = true; lean.add(core);
    const cone = mesh(new THREE.ConeGeometry(0.05, 0.14, 12), darkMetal, tx, ty, tz + 0.33); cone.rotation.x = Math.PI / 2; lean.add(cone);
    const blade = mesh(new THREE.BoxGeometry(0.27, 0.016, 0.02), darkMetal, tx, ty, tz + 0.305); blade.userData.blade = s; lean.add(blade);
    // turbine feed pipe
    lean.add(tube([s * 0.25, 0.65, 0.5], [tx, ty, 0.74], 0.055, darkMetal));
  }

  // hover repulsor pods
  for (const z of [-0.78, 0.64]) {
    const pod = mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.11, 18), darkMetal, 0, 0.48, z); pod.scale.set(1.25, 1, 0.8); lean.add(pod);
    const ring = mesh(new THREE.TorusGeometry(0.19, 0.028, 8, 20), cyanMat, 0, 0.425, z); ring.rotation.x = Math.PI / 2; ring.scale.set(1.25, 0.8, 1); lean.add(ring);
  }

  // handlebars + grips + mirrors + dash
  lean.add(tube([-0.37, 1.085, -0.48], [0.37, 1.085, -0.48], 0.024, darkMetal, 10));
  lean.add(tube([-0.37, 1.085, -0.48], [-0.47, 1.09, -0.44], 0.034, seatMat, 10));
  lean.add(tube([0.37, 1.085, -0.48], [0.47, 1.09, -0.44], 0.034, seatMat, 10));
  for (const s of [-1, 1]) {
    const mirror = mesh(new THREE.BoxGeometry(0.15, 0.045, 0.028), carbon, s * 0.53, 1.145, -0.52); mirror.rotation.z = -s * 0.22; lean.add(mirror);
    lean.add(tube([s * 0.42, 1.1, -0.48], [s * 0.53, 1.14, -0.52], 0.012, darkMetal));
    const tip = mesh(new THREE.BoxGeometry(0.02, 0.03, 0.032), s < 0 ? crimsonMat : cyanMat, s * 0.607, 1.13, -0.52); lean.add(tip);
  }
  // dashboard canvas
  const [dc, dx] = canvas2d(320, 148);
  const dashTex = new THREE.CanvasTexture(dc); dashTex.colorSpace = THREE.SRGBColorSpace;
  const dashMat = new THREE.MeshBasicMaterial({ map: dashTex, toneMapped: false });
  const dash = mesh(new THREE.PlaneGeometry(0.37, 0.17), dashMat, 0, 1.125, -0.545);
  dash.rotation.x = -0.72; lean.add(dash);
  const dashHood = mesh(new THREE.BoxGeometry(0.46, 0.035, 0.2), darkMetal, 0, 1.115, -0.59); dashHood.rotation.x = -0.72; lean.add(dashHood);

  // ── rider silhouette (hidden in visor view) ────────────────────────────────
  const rider = new THREE.Group(); lean.add(rider);
  const torso = ellipsoid(jacket, 0.24, 0.34, 0.27, 0, 1.34, 0.12, 18); torso.rotation.x = -0.62; rider.add(torso);
  const chest = ellipsoid(jacket, 0.27, 0.18, 0.2, 0, 1.3, -0.14, 16); chest.rotation.x = -0.45; rider.add(chest);
  rider.add(mesh(new THREE.BoxGeometry(0.03, 0.02, 0.62), crimsonMat, 0, 1.55, 0.1)).rotation.x = -0.6;
  const helmet = ellipsoid(helmetMat, 0.17, 0.175, 0.19, 0, 1.64, -0.2, 22); rider.add(helmet);
  const visor = ellipsoid(cyanMat, 0.14, 0.055, 0.04, 0, 1.635, -0.375, 14); rider.add(visor);
  // arms
  for (const s of [-1, 1]) {
    rider.add(tube([s * 0.25, 1.45, -0.08], [s * 0.36, 1.24, -0.25], 0.075, jacket, 8));
    rider.add(tube([s * 0.36, 1.24, -0.25], [s * 0.42, 1.1, -0.46], 0.06, jacket, 8));
    rider.add(ellipsoid(jacket, 0.06, 0.055, 0.075, s * 0.43, 1.09, -0.47, 10)); // glove
    // thighs / shins
    const thigh = ellipsoid(jacket, 0.105, 0.11, 0.3, s * 0.23, 0.98, 0.25, 12); thigh.rotation.x = 0.22; rider.add(thigh);
    rider.add(tube([s * 0.27, 0.94, 0.45], [s * 0.31, 0.67, 0.42], 0.075, jacket, 8));
    rider.add(ellipsoid(darkMetal, 0.08, 0.06, 0.16, s * 0.32, 0.64, 0.34, 10));
    // shoulder crimson accent
    const sh = ellipsoid(crimsonMat, 0.07, 0.035, 0.16, s * 0.235, 1.47, -0.02, 10); sh.rotation.x = -0.5; rider.add(sh);
  }
  // rear pack
  const pack = ellipsoid(carbonMatte, 0.17, 0.2, 0.1, 0, 1.36, 0.37, 14); pack.rotation.x = -0.5; rider.add(pack);
  rider.add(mesh(new THREE.BoxGeometry(0.16, 0.025, 0.02), cyanMat, 0, 1.4, 0.47));

  // ── glow halos ─────────────────────────────────────────────────────────────
  const fp = [-0.15, 0.86, -1.2], fq = [0.15, 0.86, -1.2];
  const glows = createGlowPoints([
    { p: fp, c: COLORS.warmWhite, s: 0.58, k: 0 }, { p: fq, c: COLORS.warmWhite, s: 0.58, k: 0 },
    { p: [0, 0.84, -1.26], c: '#ffe0a8', s: 1.5, k: 0 },
    { p: [0, 0.99, 1.3], c: COLORS.crimson, s: 1.05, k: 0 },
    { p: [-0.22, 0.96, 1.28], c: COLORS.crimson, s: 0.62, k: 0 }, { p: [0.22, 0.96, 1.28], c: COLORS.crimson, s: 0.62, k: 0 },
    { p: [-0.31, 0.71, 1.35], c: COLORS.cyan, s: 0.95, k: 0 }, { p: [0.31, 0.71, 1.35], c: COLORS.cyan, s: 0.95, k: 0 },
    { p: [0, 0.43, -0.78], c: COLORS.cyan, s: 0.85, k: 0 }, { p: [0, 0.43, 0.64], c: COLORS.cyan, s: 0.9, k: 0 },
    { p: [-0.4, 0.62, -0.2], c: COLORS.cyan, s: 0.4, k: 0 }, { p: [0.4, 0.62, -0.2], c: COLORS.cyan, s: 0.4, k: 0 },
  ], T.glow, shared, { gain: 0.95, soft: 2.4, renderOrder: 3 });
  lean.add(glows);

  // ── lights ─────────────────────────────────────────────────────────────────
  const spot = new THREE.SpotLight(0xffe2b4, 240, 60, 0.5, 0.82, 1.35);
  spot.position.set(0, 1.0, -0.9); root.add(spot);
  spot.target.position.set(0, 0.1, -22); root.add(spot.target);
  const fill = new THREE.PointLight(0x4fd8ff, 22, 16, 2); fill.position.set(0, 2.8, 1.7); root.add(fill);
  const rim = new THREE.PointLight(0xff3a2a, 0, 15, 2); rim.position.set(0, 1.7, 3.6); root.add(rim);
  const warm = new THREE.PointLight(0xffa23a, 9, 12, 2); warm.position.set(0, 1.1, -2.2); root.add(warm);

  // ── wet ground FX (road-space, not leaning) ────────────────────────────────
  T.headWash.flipY = false; T.headWash.needsUpdate = true; T.beam.flipY = false; T.beam.needsUpdate = true;
  const planeMats = new Map();
  const addPlane = (w, l, map, color, opacity, x, y, z, rotX = -Math.PI / 2) => {
    const key = `${map.uuid}|${color}|${opacity}`;
    let mat = planeMats.get(key);
    if (!mat) {
      mat = new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
      planeMats.set(key, mat);
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), mat); m.rotation.x = rotX; m.position.set(x, y, z); m.renderOrder = 1; fx.add(m); return m;
  };
  const glowPool = addPlane(3.6, 6.4, T.glow, 0x13d9ff, 0.34, 0, 0.035, 0.25);
  const sideGlowL = addPlane(0.55, 7.5, T.streak, 0x00d5ff, 0.42, -0.42, 0.04, 0.6);
  const sideGlowR = addPlane(0.55, 7.5, T.streak, 0x00d5ff, 0.42, 0.42, 0.04, 0.6);
  const tailRefl = addPlane(1.15, 9.5, T.rearReflect, 0xff1c3a, 0.8, 0, 0.042, 5.3);
  const tailWide = addPlane(3.0, 6.5, T.streak, 0xff1c3a, 0.25, 0, 0.043, 3.8);
  const headWash = addPlane(4.8, 17, T.headWash, 0xffd9a4, 0.52, 0, 0.045, -9.6);
  // volumetric beams (flat light shafts angled just above the road)
  const beamMat = new THREE.MeshBasicMaterial({ map: T.beam, color: 0xffe3bd, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const bg = new THREE.PlaneGeometry(1, 25);
    const bm = new THREE.Mesh(bg, beamMat); bm.rotation.x = -Math.PI / 2; bm.rotation.z = s * 0.05;
    bm.position.set(s * 0.16, 0.83, -13.6); bm.renderOrder = 2; fx.add(bm);
  }

  // Collapse the many static sub-meshes by material (animated turbine blades and
  // the nested rider group stay separate so they can still move / toggle).
  mergeStaticByMaterial(lean, { skip: (m) => !!(m.userData && m.userData.blade) });
  mergeStaticByMaterial(rider);
  mergeStaticByMaterial(fx);

  let dashTimer = 0, dashKey = '';
  function updateDash(kmh, boost, slip, mode) {
    dx.clearRect(0, 0, 320, 148);
    dx.fillStyle = 'rgba(3,7,11,.92)'; rr(dx, 2, 2, 316, 144, 12); dx.fill();
    dx.strokeStyle = 'rgba(0,229,255,.42)'; dx.lineWidth = 2; rr(dx, 2, 2, 316, 144, 12); dx.stroke();
    dx.fillStyle = 'rgba(0,229,255,.12)'; dx.fillRect(12, 14, 296, 26);
    dx.font = `600 15px ${MONO_FONT}`; dx.fillStyle = '#8befff'; dx.textBaseline = 'middle'; dx.textAlign = 'left';
    dx.fillText('NIGHTLINE // KOWLOON', 22, 28);
    dx.textAlign = 'right'; dx.fillStyle = '#ffb23e'; dx.fillText(slip > 0.2 ? 'DRAFT' : (boost ? 'SURGE' : 'CRUISE'), 298, 28);
    dx.textAlign = 'left'; dx.font = `200 68px ${MONO_FONT}`; dx.fillStyle = '#f0f8ff';
    dx.fillText(String(Math.round(kmh)).padStart(3, '0'), 18, 88);
    dx.font = `600 14px ${MONO_FONT}`; dx.fillStyle = 'rgba(200,230,255,.62)'; dx.fillText('KM/H', 148, 101);
    // bar gauntlet
    const n = 18;
    for (let i = 0; i < n; i++) {
      const on = i / n < clamp((kmh - 60) / 210, 0, 1);
      dx.fillStyle = on ? (i > 14 ? '#ff2d48' : i > 9 ? '#ffb23e' : '#3fe6ff') : 'rgba(120,150,175,.22)';
      dx.fillRect(22 + i * 15.5, 124, 10, 8);
    }
    dx.fillStyle = 'rgba(200,230,255,.3)'; dx.fillRect(22, 116, 278, 1);
    dashTex.needsUpdate = true;
  }

  const state = { bank: 0, turbine: 0, boostGlow: 0 };
  function update(st) {
    const { dt, time, px, leanAngle, steer, speed, boost, slip, visor, hover, yaw, roadK, throttle } = st;
    root.position.set(px, hover, 0);
    root.rotation.y = yaw - steer * 0.055;
    lean.rotation.z = -leanAngle;
    lean.rotation.x = clamp((throttle - 0.5) * 0.025 + Math.sin(time * 31) * 0.0022 * (0.4 + speed / 60), -0.06, 0.06);
    lean.position.y = 0.025 * Math.sin(time * 2.1) + Math.sin(time * 37) * 0.003 * (0.3 + speed / 60);
    fx.position.set(px, 0, 0); fx.rotation.y = yaw;
    rider.visible = !visor;
    // turbine animation
    state.turbine = damp(state.turbine, boost ? 1 : 0.35 + clamp(speed / 80, 0, 0.6), 4, dt);
    const tb = 0.45 + state.turbine * 0.75 + slip * 0.25;
    turbineMat.color.setRGB(0.22 * tb + slip * 0.15, 0.85 * tb, tb + slip * 0.1);
    glows.userData.glowMat.uniforms.uGain.value = 0.82 + state.turbine * 0.3 + slip * 0.2;
    lean.traverse(o => { if (o.userData && o.userData.blade) o.rotation.z += dt * (9 + state.turbine * 26); });
    // lights
    fill.intensity = 16 + state.turbine * 8 + slip * 4;
    rim.intensity = slip * 34;
    spot.intensity = 220 + state.turbine * 40;
    beamMat.opacity = 0.22 + state.turbine * 0.12;
    // fx intensity
    glowPool.material.opacity = 0.26 + state.turbine * 0.12 + 0.05 * Math.sin(time * 3.1);
    sideGlowL.material.opacity = sideGlowR.material.opacity = 0.32 + state.turbine * 0.14;
    tailRefl.material.opacity = 0.66 + 0.08 * Math.sin(time * 7) + (st.braking ? 0.22 : 0);
    headWash.material.opacity = 0.42 + state.turbine * 0.13;
    // dashboard refresh
    dashTimer -= dt;
    const kmh = Math.round(speed * 3.6);
    const key = `${kmh}|${Math.round(state.turbine * 10)}|${slip > .2 ? 1 : 0}`;
    if (dashTimer <= 0 || key !== dashKey) { updateDash(kmh, boost, slip, visor); dashTimer = 0.08; dashKey = key; }
  }
  update({ dt: 0.016, time: 0, px: 0, leanAngle: 0, steer: 0, speed: 30, boost: 0, slip: 0, visor: false, hover: 0, yaw: 0, throttle: 0.5 });
  return { root, lean, fx, rider, glows, spot, fill, rim, warm, beamMat, update, headWash, tailRefl, glowPool };
}
