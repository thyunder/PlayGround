// Colossal freight haulers, sleek cyber-cabs and illuminated transit cruisers.
import * as THREE from '../vendor/three.module.min.js';
import { COLORS } from './utils.js';
import { createGlowPoints } from './glow.js';
import { mergeStaticByMaterial } from './merge.js';

export const VEHICLE_SPECS = {
  truck: { length: 19.0, width: 3.05, height: 4.4, speed: [26, 31], hitW: 1.72 },
  cab: { length: 4.8, width: 1.98, height: 1.62, speed: [35, 44], hitW: 1.18 },
  bus: { length: 13.0, width: 2.66, height: 3.55, speed: [28.5, 32.5], hitW: 1.55 },
};

function trapezoid(bw, tw, y0, y1, zBF, zBR, zTF, zTR) {
  // 8 corners: 0,1 bottom front (-x,+x); 2,3 bottom rear; 4,5 top front; 6,7 top rear
  const v = [
    -bw, y0, zBF, bw, y0, zBF, bw, y0, zBR, -bw, y0, zBR,
    -tw, y1, zTF, tw, y1, zTF, tw, y1, zTR, -tw, y1, zTR,
  ];
  const idx = [
    0, 1, 5, 0, 5, 4, // windshield front
    2, 6, 7, 2, 7, 3, // rear glass (flipped)
    1, 2, 6, 1, 6, 5, // right side
    3, 4, 7, 3, 7, 2, // left side -- check winding below with DoubleSide
    4, 5, 6, 4, 6, 7, // roof
  ];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
  g.setIndex(idx); g.computeVertexNormals();
  return g;
}

export function createVehicleFactory(scene, T, shared) {
  const boxCache = new Map(), cylCache = new Map();
  const B = (w, h, d) => { const k = `${w}|${h}|${d}`; if (!boxCache.has(k)) boxCache.set(k, new THREE.BoxGeometry(w, h, d)); return boxCache.get(k); };
  const C = (rt, rb, h, seg = 18) => { const k = `${rt}|${rb}|${h}|${seg}`; if (!cylCache.has(k)) cylCache.set(k, new THREE.CylinderGeometry(rt, rb, h, seg)); return cylCache.get(k); };

  // materials shared across the fleet
  const M = {
    dark: new THREE.MeshStandardMaterial({ color: 0x0a0f16, metalness: 0.82, roughness: 0.36 }),
    black: new THREE.MeshStandardMaterial({ color: 0x05070a, metalness: 0.25, roughness: 0.8 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x7f8c9b, metalness: 0.9, roughness: 0.28 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x07121b, metalness: 0.92, roughness: 0.1, emissive: 0x0a2434, emissiveIntensity: 0.55, side: THREE.DoubleSide }),
    tire: new THREE.MeshStandardMaterial({ color: 0x050608, metalness: 0.05, roughness: 0.92 }),
    tail: new THREE.MeshBasicMaterial({ color: 0xff1c3a, toneMapped: false }),
    head: new THREE.MeshBasicMaterial({ color: 0xfff2d6, toneMapped: false }),
    amber: new THREE.MeshBasicMaterial({ color: 0xffa822, toneMapped: false }),
    cyan: new THREE.MeshBasicMaterial({ color: 0x22e4ff, toneMapped: false }),
    plate: new THREE.MeshBasicMaterial({ color: 0xd9e6ee, toneMapped: false }),
  };
  // All unlit light bars / plates on a vehicle collapse into one vertex-coloured mesh.
  const M_LIGHT = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const foldLights = (m) => m === M.tail || m === M.head || m === M.amber || m === M.cyan || m === M.plate;
  const bodyMats = [0x1b2430, 0x343c48, 0x6a1520, 0xb9c4cf, 0x0d3743, 0x2d251d, 0x111821, 0x4b2530].map(c =>
    new THREE.MeshStandardMaterial({ color: c, metalness: 0.62, roughness: 0.34, emissive: c, emissiveIntensity: 0.085 }));
  const cabColors = [0, 1, 2, 3, 4, 5, 6, 2, 7, 1, 0, 3];
  const truckCabMats = [0x222b36, 0x5b1218, 0x0f2f3a, 0x1c2430].map(c =>
    new THREE.MeshStandardMaterial({ color: c, metalness: 0.6, roughness: 0.36, emissive: c, emissiveIntensity: 0.09 }));
  const busMat = new THREE.MeshStandardMaterial({ color: 0x0b222d, metalness: 0.55, roughness: 0.4, emissive: 0x06161e, emissiveIntensity: 0.85 });
  const cabSignMats = T.taxiSign.map(t => new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  const containerMats = T.container.map((t, i) => new THREE.MeshStandardMaterial({ map: t, color: 0xd6e0ea, metalness: 0.35, roughness: 0.5, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.22 }));
  const cargoMat = new THREE.MeshBasicMaterial({ map: T.cargoPanel, toneMapped: false });
  const sideMats = {
    truck: new THREE.MeshBasicMaterial({ map: T.busSide, toneMapped: false }),
    bus: new THREE.MeshBasicMaterial({ map: T.busSide, toneMapped: false }),
    busRear: new THREE.MeshBasicMaterial({ map: T.busRear, toneMapped: false }),
  };

  // reflections
  const reflMats = new Map();
  const reflMat = (map, color, opacity) => {
    const k = `${map.uuid}|${color}|${opacity}`;
    if (!reflMats.has(k)) reflMats.set(k, new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false }));
    return reflMats.get(k);
  };
  const addRefl = (g, w, l, map, color, opacity, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, l), reflMat(map, color, opacity));
    m.rotation.x = -Math.PI / 2; m.position.set(x, y, z); m.renderOrder = 1; g.add(m); return m;
  };
  const addBox = (g, mat, w, h, d, x, y, z) => { const m = new THREE.Mesh(B(w, h, d), mat); m.position.set(x, y, z); g.add(m); return m; };
  const addCyl = (g, mat, rt, rb, h, seg, x, y, z, rx = 0, rz = 0, ry = 0) => {
    const m = new THREE.Mesh(C(rt, rb, h, seg), mat); m.position.set(x, y, z); m.rotation.set(rx, ry, rz); g.add(m); return m;
  };
  const addWheels = (g, xs, ys, zs, radius, width) => {
    // Wheels never spin independently, so they join the static batches (tire / steel)
    // instead of costing two extra instanced draw calls per vehicle.
    for (const x of xs) for (const z of zs) {
      addCyl(g, M.tire, radius, radius, width, 18, x, ys, z, 0, Math.PI / 2, 0);
      addCyl(g, M.steel, radius * 0.52, radius * 0.52, width + 0.03, 12, x, ys, z, 0, Math.PI / 2, 0);
    }
  };

  // ── CYBER-CAB ──────────────────────────────────────────────────────────────
  function buildCab(variant) {
    const g = new THREE.Group();
    const L = 4.8;
    const body = bodyMats[cabColors[variant % cabColors.length]];
    addBox(g, body, 1.94, 0.54, 4.66, 0, 0.67, 0);
    addBox(g, body, 1.86, 0.18, 1.15, 0, 0.99, -1.68).rotation.x = 0.035;
    addBox(g, body, 1.86, 0.16, 0.8, 0, 1.0, 1.9).rotation.x = -0.04;
    const cabin = new THREE.Mesh(trapezoid(0.94, 0.7, 0.96, 1.46, -1.3, 1.35, -0.66, 0.86), M.glass); g.add(cabin);
    addBox(g, body, 1.42, 0.055, 1.6, 0, 1.485, 0.1);
    // dark belt-line trim, pillars
    addBox(g, M.dark, 1.97, 0.04, 4.4, 0, 0.925, 0);
    for (const s of [-1, 1]) {
      const p = addBox(g, body, 0.05, 0.5, 0.09, s * 0.87, 1.21, 0.08); p.rotation.z = s * 0.23; p.rotation.x = 0.0;
      addBox(g, M.dark, 0.06, 0.035, 2.0, s * 0.975, 0.95, 0);
      addBox(g, M.steel, 0.12, 0.07, 0.2, s * 1.07, 1.02, -0.72); // mirror
      // wheel arch shadows
      addBox(g, M.black, 0.04, 0.32, 1.05, s * 0.982, 0.45, -1.48);
      addBox(g, M.black, 0.04, 0.32, 1.05, s * 0.982, 0.45, 1.48);
    }
    // bumpers & sills
    addBox(g, M.dark, 1.96, 0.17, 0.16, 0, 0.45, 2.35);
    addBox(g, M.dark, 1.9, 0.15, 0.16, 0, 0.48, -2.35);
    // lights
    addBox(g, M.tail, 1.6, 0.055, 0.05, 0, 0.93, 2.345);
    for (const s of [-1, 1]) {
      addBox(g, M.tail, 0.2, 0.09, 0.05, s * 0.74, 0.93, 2.35);
      addBox(g, M.head, 0.45, 0.07, 0.05, s * 0.64, 0.9, -2.345);
      addBox(g, M.amber, 0.16, 0.04, 0.05, s * 0.86, 0.8, -2.33);
    }
    addBox(g, M.plate, 0.38, 0.11, 0.025, 0, 0.63, 2.425);
    addBox(g, M.cyan, 0.5, 0.022, 0.03, 0, 0.52, 2.435);
    // roof taxi sign (single material so the batch merges into one draw call)
    const sign = new THREE.Mesh(B(0.66, 0.21, 0.2), cabSignMats[variant % 2]); sign.position.set(0, 1.61, 0.06); g.add(sign);
    addBox(g, M.dark, 0.72, 0.035, 0.24, 0, 1.5, 0.06);
    addWheels(g, [-0.93, 0.93], 0.34, [-1.46, 1.48], 0.35, 0.25);

    const warm = variant % 2 === 0 ? '#ffe9b0' : '#9ceeff';
    const entries = [
      { p: [-0.72, 0.93, 2.45], c: COLORS.crimson, s: 0.95, k: 0 }, { p: [0.72, 0.93, 2.45], c: COLORS.crimson, s: 0.95, k: 0 },
      { p: [0, 0.93, 2.48], c: COLORS.crimson, s: 0.62, k: 0 },
      { p: [-0.64, 0.9, -2.42], c: COLORS.warmWhite, s: 0.9, k: 0 }, { p: [0.64, 0.9, -2.42], c: COLORS.warmWhite, s: 0.9, k: 0 },
      { p: [0, 1.66, 0.06], c: warm, s: 0.95, k: 1 },
      { p: [-0.92, 0.86, 2.44], c: COLORS.gold, s: 0.5, k: 3 }, { p: [0.92, 0.86, 2.44], c: COLORS.gold, s: 0.5, k: 4 },
      { p: [-0.64, 0.9, -2.5], c: warm, s: 1.7, k: 0 }, { p: [0.64, 0.9, -2.5], c: warm, s: 1.7, k: 0 },
    ];
    const glow = createGlowPoints(entries, T.glow, shared, { gain: 0.95, renderOrder: 3 }); g.add(glow);
    addRefl(g, 2.7, 15, T.rearReflect, 0xff1c3a, 0.8, 0, 0.04, 2.42 + 7.3);
    addRefl(g, 3.4, 12, T.headWash, 0xffd8a0, 0.42, 0, 0.045, -2.42 - 5.8);
    g.userData = { type: 'cab', glowMat: glow.userData.glowMat, length: L, width: VEHICLE_SPECS.cab.width, height: 1.62, hitW: VEHICLE_SPECS.cab.hitW, panelMats: [], phase: Math.random() * 10 };
    return g;
  }

  // ── AUTONOMOUS FREIGHT HAULER ──────────────────────────────────────────────
  function buildTruck(variant) {
    const g = new THREE.Group();
    const L = 19.0;
    const cabMat = truckCabMats[variant % truckCabMats.length];
    const sideCol = variant % 2 === 0 ? 0x3de8ff : 0xffb23e;
    // container mass & trailer chassis
    const contBase = addBox(g, M.dark, 2.98, 2.9, 14.9, 0, 2.74, 1.7);
    const csMat = containerMats[variant % containerMats.length];
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(14.72, 2.82), csMat);
      side.position.set(s * 1.503, 2.74, 1.7); side.rotation.y = s * Math.PI / 2; g.add(side);
    }
    // roof ribs
    addBox(g, M.dark, 2.7, 0.08, 14.5, 0, 4.22, 1.7);
    addBox(g, M.steel, 2.9, 0.15, 14.95, 0, 1.24, 1.7);
    // rear cargo panel (pulsing hologram)
    const cargoPanelMat = cargoMat.clone();
    const cargo = new THREE.Mesh(new THREE.PlaneGeometry(2.56, 2.56), cargoPanelMat);
    cargo.position.set(0, 2.72, 9.235); g.add(cargo);
    addBox(g, M.dark, 3.02, 0.3, 0.24, 0, 4.18, 9.1);
    addBox(g, M.dark, 3.04, 0.24, 0.26, 0, 0.66, 9.2);
    addBox(g, M.dark, 3.0, 0.14, 0.2, 0, 1.22, 9.18);
    // rear light bars & reflectors
    for (const s of [-1, 1]) {
      addBox(g, M.tail, 0.86, 0.15, 0.07, s * 1.0, 1.03, 9.28);
      addBox(g, M.tail, 0.12, 0.42, 0.06, s * 1.4, 1.22, 9.27);
      addBox(g, M.amber, 0.56, 0.1, 0.06, s * 0.98, 0.66, 9.36);
      addBox(g, M.cyan, 0.06, 0.3, 0.08, s * 1.47, 3.75, 9.17); // beacon posts
      // mudflaps & side skirt lights
      addBox(g, M.black, 0.62, 0.6, 0.06, s * 1.05, 0.62, 9.16);
      addBox(g, sideCol === 0x3de8ff ? M.cyan : M.amber, 0.035, 0.05, 14.4, s * 1.535, 1.31, 1.7);
      addBox(g, M.amber, 0.035, 0.055, 14.3, s * 1.54, 0.82, 1.7);
      // trailer underrun rails
      addBox(g, M.steel, 0.08, 0.08, 12.6, s * 1.33, 0.72, 1.7);
      // support legs
      addBox(g, M.dark, 0.12, 0.72, 0.12, s * 0.95, 0.85, 0.15);
    }
    // top rear marker strip + label
    addBox(g, M.tail, 0.9, 0.055, 0.05, 0, 4.24, 9.16);
    addBox(g, M.amber, 0.3, 0.08, 0.06, -1.35, 1.03, 9.28);
    addBox(g, M.amber, 0.3, 0.08, 0.06, 1.35, 1.03, 9.28);
    // tractor cab
    addBox(g, cabMat, 2.8, 2.42, 3.0, 0, 1.68, -7.92);
    addBox(g, cabMat, 2.6, 0.82, 1.95, 0, 3.24, -7.36).rotation.x = -0.04;
    addBox(g, M.dark, 2.86, 0.32, 0.24, 0, 1.96, -9.42); // roof visor
    const ws = new THREE.Mesh(new THREE.PlaneGeometry(2.42, 0.96), M.glass); ws.position.set(0, 2.3, -9.435); ws.rotation.x = -0.09; ws.rotation.y = Math.PI; g.add(ws);
    for (const s of [-1, 1]) {
      const sw = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.72), M.glass); sw.position.set(s * 1.408, 2.34, -8.25); sw.rotation.y = s * Math.PI / 2; g.add(sw);
      addBox(g, M.steel, 0.1, 0.1, 0.24, s * 1.5, 2.1, -8.9); // mirrors
      addBox(g, M.amber, 0.2, 0.045, 0.07, s * 1.12, 2.86, -9.38); // roof markers
      addBox(g, sideCol === 0x3de8ff ? M.cyan : M.amber, 0.03, 0.07, 2.7, s * 1.412, 1.15, -7.92);
      // exhaust stacks behind cab
      addCyl(g, M.steel, 0.085, 0.085, 2.5, 12, s * 1.25, 2.75, -6.28);
      addCyl(g, M.dark, 0.11, 0.11, 0.5, 12, s * 1.25, 4.12, -6.28);
      // fuel tanks
      addCyl(g, M.steel, 0.34, 0.34, 1.6, 16, s * 1.32, 0.82, -1.4, Math.PI / 2, 0, 0);
    }
    addBox(g, M.dark, 2.86, 0.42, 0.34, 0, 0.58, -9.36);
    addBox(g, M.steel, 2.2, 0.56, 0.1, 0, 1.25, -9.46); // grille
    addBox(g, M.dark, 2.1, 0.08, 0.12, 0, 1.44, -9.5); addBox(g, M.dark, 2.1, 0.08, 0.12, 0, 1.24, -9.5);
    for (const s of [-1, 1]) addBox(g, M.head, 0.5, 0.15, 0.06, s * 0.95, 0.95, -9.54);
    addBox(g, M.amber, 0.7, 0.05, 0.06, 0, 0.66, -9.55);
    // cab guards & couplers
    addBox(g, M.dark, 2.7, 0.16, 0.5, 0, 1.18, -6.1);
    for (const s of [-1, 1]) addCyl(g, M.dark, 0.05, 0.05, 0.5, 8, s * 0.45, 1.0, -5.95, Math.PI / 2);
    addWheels(g, [-1.4, 1.4], 0.55, [-7.85, -5.95, 2.7, 4.25, 8.15], 0.56, 0.36);
    // upper beacon posts
    for (const s of [-1, 1]) addCyl(g, M.dark, 0.035, 0.035, 0.7, 8, s * 1.36, 4.2, 9.1);
    addBox(g, M.dark, 1.9, 0.06, 0.08, 0, 2.2, 9.22); // rear catwalk rail

    const entries = [
      { p: [-1.0, 1.03, 9.4], c: COLORS.crimson, s: 1.35, k: 0 }, { p: [1.0, 1.03, 9.4], c: COLORS.crimson, s: 1.35, k: 0 },
      { p: [0, 1.06, 9.45], c: COLORS.crimson, s: 2.3, k: 0 }, { p: [0, 4.25, 9.26], c: COLORS.crimson, s: 0.7, k: 0 },
      { p: [-1.36, 4.62, 9.2], c: COLORS.gold, s: 0.95, k: 2, ph: 0.0 }, { p: [1.36, 4.62, 9.2], c: COLORS.gold, s: 0.95, k: 2, ph: 0.42 },
      { p: [0, 2.74, 9.34], c: '#ffb23e', s: 2.7, k: 1 },
      { p: [-0.98, 0.66, 9.44], c: COLORS.gold, s: 0.75, k: 0 }, { p: [0.98, 0.66, 9.44], c: COLORS.gold, s: 0.75, k: 0 },
      { p: [-0.95, 0.95, -9.62], c: COLORS.warmWhite, s: 1.45, k: 0 }, { p: [0.95, 0.95, -9.62], c: COLORS.warmWhite, s: 1.45, k: 0 },
      { p: [-1.12, 2.86, -9.48], c: COLORS.gold, s: 0.42, k: 0 }, { p: [1.12, 2.86, -9.48], c: COLORS.gold, s: 0.42, k: 0 },
      { p: [-1.62, 1.32, 4.8], c: sideCol === 0x3de8ff ? COLORS.cyan : COLORS.gold, s: 0.5, k: 5 }, { p: [-1.62, 1.32, 1.2], c: sideCol === 0x3de8ff ? COLORS.cyan : COLORS.gold, s: 0.5, k: 5 },
      { p: [-1.62, 1.32, -2.4], c: sideCol === 0x3de8ff ? COLORS.cyan : COLORS.gold, s: 0.5, k: 5 }, { p: [1.62, 1.32, 4.8], c: sideCol === 0x3de8ff ? COLORS.cyan : COLORS.gold, s: 0.5, k: 5 },
      { p: [1.62, 1.32, 1.2], c: sideCol === 0x3de8ff ? COLORS.cyan : COLORS.gold, s: 0.5, k: 5 }, { p: [1.62, 1.32, -2.4], c: sideCol === 0x3de8ff ? COLORS.cyan : COLORS.gold, s: 0.5, k: 5 },
    ];
    const glow = createGlowPoints(entries, T.glow, shared, { gain: 1.0, renderOrder: 3 }); g.add(glow);
    addRefl(g, 5.0, 27, T.rearReflect, 0xff1c3a, 0.95, 0, 0.04, 9.3 + 12.5);
    addRefl(g, 4.6, 14, T.streak, 0xff2618, 0.26, 0, 0.043, 9.3 + 6.2);
    addRefl(g, 4.4, 16, T.headWash, 0xffd8a0, 0.4, 0, 0.045, -9.4 - 7.6);
    g.userData = { type: 'truck', glowMat: glow.userData.glowMat, length: L, width: VEHICLE_SPECS.truck.width, height: 4.4, hitW: VEHICLE_SPECS.truck.hitW, panelMats: [cargoPanelMat], phase: variant * 1.9 };
    return g;
  }

  // ── TRANSIT BUS / CONVOY CRUISER ───────────────────────────────────────────
  function buildBus(variant) {
    const g = new THREE.Group();
    const L = 13.0;
    const bodyMat = variant % 2 === 0 ? busMat : new THREE.MeshStandardMaterial({ color: 0x2a1318, metalness: 0.55, roughness: 0.4, emissive: 0x18070a, emissiveIntensity: 0.9 });
    addBox(g, bodyMat, 2.62, 2.68, 12.7, 0, 1.9, 0);
    addBox(g, M.dark, 2.3, 0.3, 4.6, 0, 3.36, 1.3);
    addBox(g, M.dark, 2.66, 0.22, 12.76, 0, 0.62, 0);
    addBox(g, M.dark, 2.66, 0.2, 12.72, 0, 3.22, 0);
    addBox(g, M.steel, 2.5, 0.07, 0.3, 0, 2.7, -6.5);
    // livery planes on flanks and rear
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(12.5, 2.58), sideMats.bus);
      side.position.set(s * 1.315, 1.93, 0.05); side.rotation.y = s * Math.PI / 2; g.add(side);
      addBox(g, M.cyan, 0.035, 0.055, 12.4, s * 1.335, 0.78, 0);
      addBox(g, M.amber, 0.035, 0.04, 12.2, s * 1.34, 0.66, 0);
    }
    const rear = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 2.5), sideMats.busRear);
    rear.position.set(0, 1.97, 6.365); g.add(rear);
    // front face
    const fw = new THREE.Mesh(new THREE.PlaneGeometry(2.36, 1.3), M.glass); fw.position.set(0, 2.22, -6.37); fw.rotation.y = Math.PI; fw.rotation.x = 0.06; g.add(fw);
    addBox(g, M.dark, 2.6, 0.34, 0.26, 0, 0.6, -6.3);
    for (const s of [-1, 1]) addBox(g, M.head, 0.44, 0.14, 0.06, s * 0.88, 0.93, -6.45);
    addBox(g, M.amber, 1.5, 0.1, 0.05, 0, 3.05, -6.46);
    // rear lamps & bumper
    addBox(g, M.dark, 2.62, 0.24, 0.22, 0, 0.52, 6.3);
    for (const s of [-1, 1]) {
      addBox(g, M.tail, 0.13, 0.52, 0.06, s * 1.24, 1.18, 6.38);
      addBox(g, M.tail, 0.46, 0.1, 0.06, s * 0.86, 0.93, 6.4);
      addBox(g, M.amber, 0.3, 0.08, 0.06, s * 1.0, 0.56, 6.42);
      addBox(g, M.cyan, 0.05, 0.4, 0.06, s * 1.28, 2.86, 6.37);
    }
    addBox(g, M.cyan, 1.7, 0.035, 0.06, 0, 0.85, 6.4);
    addWheels(g, [-1.23, 1.23], 0.47, [-4.05, 3.3, 4.85], 0.48, 0.32);
    // roof antenna
    addBox(g, M.dark, 0.06, 0.6, 0.06, 0.7, 3.8, -2.8);
    const entries = [
      { p: [-1.02, 1.1, 6.52], c: COLORS.crimson, s: 1.25, k: 0 }, { p: [1.02, 1.1, 6.52], c: COLORS.crimson, s: 1.25, k: 0 },
      { p: [0, 1.12, 6.56], c: COLORS.crimson, s: 2.0, k: 0 },
      { p: [0, 3.05, 6.48], c: '#ffb23e', s: 1.9, k: 1 },
      { p: [-0.88, 0.94, -6.52], c: COLORS.warmWhite, s: 1.25, k: 0 }, { p: [0.88, 0.94, -6.52], c: COLORS.warmWhite, s: 1.25, k: 0 },
      { p: [-1.3, 1.0, 6.5], c: COLORS.gold, s: 0.5, k: 3 }, { p: [1.3, 1.0, 6.5], c: COLORS.gold, s: 0.5, k: 4 },
      { p: [0.7, 4.1, -2.8], c: COLORS.crimson, s: 0.5, k: 2 },
      // warm/cool window spill glows along both flanks
      { p: [-1.5, 2.2, -4.2], c: '#ffd18a', s: 1.8, k: 5 }, { p: [-1.5, 2.2, -2.2], c: '#a9dcff', s: 1.8, k: 5 },
      { p: [-1.5, 2.2, 0], c: '#ffd18a', s: 1.8, k: 5 }, { p: [-1.5, 2.2, 2.2], c: '#ffd18a', s: 1.8, k: 5 }, { p: [-1.5, 2.2, 4.2], c: '#a9dcff', s: 1.8, k: 5 },
      { p: [1.5, 2.2, -4.2], c: '#ffd18a', s: 1.8, k: 5 }, { p: [1.5, 2.2, -2.2], c: '#a9dcff', s: 1.8, k: 5 },
      { p: [1.5, 2.2, 0], c: '#ffd18a', s: 1.8, k: 5 }, { p: [1.5, 2.2, 2.2], c: '#ffd18a', s: 1.8, k: 5 }, { p: [1.5, 2.2, 4.2], c: '#a9dcff', s: 1.8, k: 5 },
    ];
    const glow = createGlowPoints(entries, T.glow, shared, { gain: 0.95, renderOrder: 3 }); g.add(glow);
    addRefl(g, 4.4, 23, T.rearReflect, 0xff1c3a, 0.92, 0, 0.04, 6.5 + 10.6);
    addRefl(g, 5.2, 12, T.streak, 0xff8a22, 0.22, 0, 0.043, 1.5);
    addRefl(g, 4.0, 15, T.headWash, 0xffd8a0, 0.4, 0, 0.045, -6.5 - 7.1);
    g.userData = { type: 'bus', glowMat: glow.userData.glowMat, length: L, width: VEHICLE_SPECS.bus.width, height: 3.55, hitW: VEHICLE_SPECS.bus.hitW, panelMats: [], phase: variant * 2.3 };
    return g;
  }

  function create(type, variant) {
    const g = type === 'truck' ? buildTruck(variant) : type === 'bus' ? buildBus(variant) : buildCab(variant);
    mergeStaticByMaterial(g, { fold: { mat: M_LIGHT, test: foldLights } });
    g.visible = false; g.matrixAutoUpdate = true;
    scene.add(g);
    return g;
  }
  return { create };
}
