// The living megacity: sky, curved wet highway, pooled scenery chunks, abyss, rain, searchlights.
import * as THREE from '../vendor/three.module.min.js';
import { ROAD, COLORS, bend, hill, roadYaw, zoneAt, mod, clamp, smoothstep, lerp, mulberry32, GLSL_CURVE, canvas2d, rr, CJK_FONT, SANS_FONT, MONO_FONT, hexToRgb, hexToLinear } from './utils.js';
import { createGlowPoints } from './glow.js';
import { mergeStaticByMaterial, buildFlatReflectionGeometry } from './merge.js';

const MAT4 = new THREE.Matrix4(), QUAT = new THREE.Quaternion(), VEC = new THREE.Vector3(), SCL = new THREE.Vector3();
function setInst(inst, i, x, y, z, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  QUAT.setFromEuler(new THREE.Euler(rx, ry, rz)); VEC.set(x, y, z); SCL.set(sx, sy, sz);
  MAT4.compose(VEC, QUAT, SCL); inst.setMatrixAt(i, MAT4);
}

function injectBend(mat, shared, mode = 'plain') {
  const old = mat.onBeforeCompile;
  mat.onBeforeCompile = (shader) => {
    if (old) old(shader);
    shader.uniforms.uTravel = shared.uTravel;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTravel;\nvarying float vBendD;\n' + GLSL_CURVE)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        float bdJW = -position.z + uTravel;
        transformed.x += bendJW(bdJW) - bendJW(uTravel);
        transformed.y += hillJW(bdJW) - hillJW(uTravel);
        vBendD = bdJW;`);
    if (mode === 'mapV') {
      shader.vertexShader = shader.vertexShader
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2(uv.x, vBendD / ' + ROAD.texLen.toFixed(1) + ');');
    } else if (mode === 'mapU') {
      shader.vertexShader = shader.vertexShader
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = vec2(vBendD / 11.0, uv.y);');
    }
  };
  mat.customProgramCacheKey = () => 'bent-' + mode;
  return mat;
}

// ── sky dome ────────────────────────────────────────────────────────────────
const SKY_VERT = /* glsl */`
varying vec3 vDir;
void main(){
  vDir = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
}`;
const SKY_FRAG = /* glsl */`
precision highp float;
varying vec3 vDir;
uniform float uTime;
uniform float uFlash;
uniform float uZone;

float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
  return mix(mix(hash(i), hash(i+vec2(1.0,0.0)), f.x), mix(hash(i+vec2(0.0,1.0)), hash(i+vec2(1.0,1.0)), f.x), f.y);
}
float fbm(vec2 p){
  float v = 0.0, a = 0.5;
  for(int i=0;i<5;i++){ v += a * noise(p); p = p * 2.03 + vec2(11.7, 4.3); a *= 0.5; }
  return v;
}
void main(){
  vec3 d = normalize(vDir);
  float y = d.y;
  float az = atan(d.x, -d.z);             // 0 = ahead, + = right
  vec3 zen = vec3(0.012, 0.018, 0.038);
  vec3 mid = vec3(0.028, 0.047, 0.080);
  vec3 hor = vec3(0.13, 0.085, 0.060);
  vec3 col = mix(hor, mid, smoothstep(0.0, 0.16, y));
  col = mix(col, zen, smoothstep(0.10, 0.62, y));

  // city backlight bleeding up from the horizon: mostly ahead, warm amber + crimson left, cyan right
  float hz = exp(-max(y, 0.0) * 10.5);
  float lobeA = exp(-pow((az - 0.06) * 1.45, 2.0));
  float lobeL = exp(-pow((az + 0.78) * 1.9, 2.0));
  float lobeR = exp(-pow((az - 0.82) * 2.0, 2.0));
  vec3 glowWarm = vec3(0.95, 0.42, 0.12);
  vec3 glowRed = vec3(0.88, 0.10, 0.13);
  vec3 glowCyan = vec3(0.06, 0.64, 0.78);
  float breathe = 0.86 + 0.14 * sin(uTime * 0.07 + az * 2.0);
  col += hz * (glowWarm * lobeA * 0.72 + glowRed * lobeL * 0.50 + glowCyan * lobeR * 0.34) * breathe;

  // heavy low cloud deck lit from below
  float horizonMask = smoothstep(-0.015, 0.16, y);
  vec2 cuv = d.xz / (max(y, 0.02) + 0.20);
  cuv = cuv * 1.15 + vec2(uTime * 0.008, uTime * 0.0035);
  float c1 = fbm(cuv * 0.8 + vec2(3.1, 7.7));
  float c2 = fbm(cuv * 1.9 - vec2(5.3, 1.2) + vec2(uTime * 0.012, 0.0));
  float dens = smoothstep(0.42, 0.78, c1 * 0.72 + c2 * 0.38);
  // cloud underlighting from city glow
  float under = hz * (lobeA * 0.75 + lobeL * 0.5 + lobeR * 0.3) + 0.12 * exp(-y * 2.6);
  vec3 cloudDark = vec3(0.020, 0.028, 0.045);
  vec3 cloudLit = vec3(0.52, 0.25, 0.12) * lobeA * 0.7 + vec3(0.48, 0.08, 0.09) * lobeL * 0.6 + vec3(0.05, 0.26, 0.34) * lobeR * 0.6 + vec3(0.08, 0.07, 0.06);
  vec3 ccol = mix(cloudDark, cloudLit + vec3(0.10, 0.06, 0.035), clamp(under * 1.6 + 0.12, 0.0, 1.0));
  ccol += vec3(0.025, 0.035, 0.055) * smoothstep(0.55, 0.9, c2) * 0.6;
  // rain lightning flash through clouds
  float fl = uFlash * (0.35 + 0.65 * smoothstep(0.35, 0.8, c2)) * smoothstep(0.05, 0.4, y + 0.15);
  ccol += vec3(0.5, 0.62, 0.8) * fl * 0.85;
  col = mix(col, ccol, horizonMask * (0.22 + 0.68 * dens) * (1.0 - smoothstep(0.6, 0.96, y)));
  // thin high haze band
  col += vec3(0.14, 0.085, 0.055) * exp(-pow((y - 0.035) * 20.0, 2.0)) * (0.35 + 0.65 * lobeA);
  // subtle stars where cloud deck breaks
  vec2 sp = d.xz / (y + 0.25) * 42.0;
  float star = step(0.9962, hash(floor(sp))) * smoothstep(0.20, 0.62, y) * (1.0 - dens) * 0.55;
  col += vec3(0.55, 0.66, 0.82) * star * (1.0 - uFlash * 0.6);
  // ground below horizon
  col = mix(col, vec3(0.018, 0.025, 0.038), smoothstep(0.0, -0.12, y));
  gl_FragColor = vec4(col, 1.0);
}`;

// ── portals & signs ──────────────────────────────────────────────────────────
function makeDrawnSign(draw, w = 768, h = 180) {
  const [c, x] = canvas2d(w, h); draw(x, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true; return t;
}

export function createWorld(scene, T, shared) {
  const world = new THREE.Group(); scene.add(world);
  const W = { signMats: [], chunks: [], portals: {}, flash: 0 };

  const skyMat = new THREE.ShaderMaterial({
    uniforms: { uTime: shared.uTime, uFlash: { value: 0 }, uZone: { value: 0 } },
    vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, side: THREE.BackSide, depthWrite: false, fog: false,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 40, 20), skyMat);
  sky.renderOrder = -10; sky.frustumCulled = false; world.add(sky);

  // ── road ──────────────────────────────────────────────────────────────────
  const roadGeo = new THREE.PlaneGeometry(ROAD.halfW * 2, 1400, 4, 260);
  roadGeo.rotateX(-Math.PI / 2); roadGeo.translate(0, 0, -650);
  const roadMat = injectBend(new THREE.MeshStandardMaterial({
    map: T.asphalt, color: 0xe6edf5, roughness: 0.26, metalness: 0.3,
  }), shared, 'mapV');
  const road = new THREE.Mesh(roadGeo, roadMat); road.frustumCulled = false; road.renderOrder = 0; world.add(road);

  // long wet-look reflection ribbons baked into road shoulders (scroll with the highway)
  const shoulderMat = new THREE.MeshBasicMaterial({ map: T.streak, color: 0x2cd6ff, transparent: true, opacity: 0.16, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
  // barriers (custom strip geometry, bent by the same vertex shader)
  function barrierGeometry(side) {
    const pos = [], uv = [], idx = [];
    const zs = []; for (let z = 30; z >= -1360; z -= 6.5) zs.push(z);
    const inner = 7.92 * side, outer = 8.26 * side, top = 0.86;
    for (let i = 0; i < zs.length; i++) {
      const z = zs[i], t = i / (zs.length - 1);
      // 4 verts per slice: inner-bottom, inner-top, outer-top, outer-bottom
      pos.push(inner, 0, z, inner, top, z, outer, top, z, outer, 0, z);
      uv.push(t, 0, t, 0.92, t, 1, t, 0.08);
      if (i < zs.length - 1) {
        const a = i * 4, b = (i + 1) * 4;
        for (let k = 0; k < 3; k++) idx.push(a + k, b + k, b + k + 1, a + k, b + k + 1, a + k + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx); g.computeVertexNormals(); return g;
  }
  for (const side of [-1, 1]) {
    const bm = injectBend(new THREE.MeshStandardMaterial({ map: T.barrier, color: 0xcdd6e0, roughness: 0.5, metalness: 0.15, side: THREE.DoubleSide }), shared, 'mapU');
    // texture is horizontal panel: sample bd/11 along U, y along V
    const b = new THREE.Mesh(barrierGeometry(side), bm); b.frustumCulled = false; world.add(b);
    // glowing top rail strip
    const railMat = injectBend(new THREE.MeshBasicMaterial({ color: side < 0 ? 0xffb23e : 0xffb23e, transparent: true, opacity: 0.78, toneMapped: false, side: THREE.DoubleSide }), shared, 'plain');
    const rg = new THREE.PlaneGeometry(0.075, 1390);
    rg.rotateX(-Math.PI / 2); rg.translate(side * 8.07, 0.9, -650);
    const rail = new THREE.Mesh(rg, railMat); rail.frustumCulled = false; world.add(rail);
    // dark outer drop skirt so nothing shows under guardrail on viaduct
    const skirtMat = injectBend(new THREE.MeshBasicMaterial({ color: 0x070b11, side: THREE.DoubleSide }), shared, 'plain');
    const sg = new THREE.PlaneGeometry(0.01, 1390); sg.rotateX(-Math.PI / 2); sg.translate(side * 8.3, -2.6, -650);
    const skirt = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 1390), skirtMat); skirt.rotation.x = -Math.PI / 2; skirt.position.set(side * 8.84, -1.6, -650); skirt.frustumCulled = false; world.add(skirt);
  }

  // ── shared chunk assets ────────────────────────────────────────────────────
  const facadeMats = T.facades.map((t, i) => new THREE.MeshBasicMaterial({ map: t, color: [0xffffff, 0xe8f0fa, 0xdce8f2, 0xfff0e2, 0xe6f0ff][i] }));
  const darkMat = new THREE.MeshBasicMaterial({ color: 0x0b111a });
  const ledgeMat = new THREE.MeshBasicMaterial({ color: 0x2a3442 });
  const acMat = new THREE.MeshBasicMaterial({ color: 0x56616e });
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x070b11 });
  const concreteMat = new THREE.MeshStandardMaterial({ map: T.concrete, color: 0xa6b3c4, roughness: 0.62, metalness: 0.12, emissive: 0x3d495a, emissiveMap: T.concrete, emissiveIntensity: 0.5 });
  const concreteDarkMat = new THREE.MeshStandardMaterial({ map: T.concreteDark, color: 0x7d8a9b, roughness: 0.7, metalness: 0.18, emissive: 0x2c384a, emissiveMap: T.concreteDark, emissiveIntensity: 0.55 });
  const steelMat = new THREE.MeshStandardMaterial({ color: 0x1c2a35, metalness: 0.78, roughness: 0.4, emissive: 0x0b1820, emissiveIntensity: 0.7 });
  const steelMatLight = new THREE.MeshStandardMaterial({ color: 0x3b4c5a, metalness: 0.75, roughness: 0.38, emissive: 0x17232e, emissiveIntensity: 0.8 });
  const skirtMatB = new THREE.MeshStandardMaterial({ color: 0x0d141d, metalness: 0.4, roughness: 0.6 });
  const lampPoleMat = new THREE.MeshBasicMaterial({ color: 0x1c2530 });
  const amberMat = new THREE.MeshBasicMaterial({ color: 0xffa822, toneMapped: false });
  const cyanMat = new THREE.MeshBasicMaterial({ color: 0x00e5ff, toneMapped: false });
  const sodiumMat = new THREE.MeshBasicMaterial({ color: 0xffc272, toneMapped: false });
  const whiteLightMat = new THREE.MeshBasicMaterial({ color: 0xd8ecff, toneMapped: false });
  const cyanDim = new THREE.MeshBasicMaterial({ color: 0x1ab5c8, toneMapped: false });
  const signMatsBase = T.signs.map(s => new THREE.MeshBasicMaterial({ map: s.tex, toneMapped: false }));
  const hsignMatsBase = T.hsigns.map(s => new THREE.MeshBasicMaterial({ map: s.tex, toneMapped: false }));
  const storeMatsBase = T.storefronts.map(t => new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
  const gantryMatsBase = T.gantry.map((t, i) => new THREE.MeshBasicMaterial({ map: t, toneMapped: false, color: i === 2 ? 0xffffff : 0xd5dde4 }));
  // A small pool of flicker phases per sign texture: signs sharing a phase also
  // share a material, so batching can merge them into one draw call per chunk.
  const SIGN_PHASES = 3;
  const signRnd = mulberry32(4242);
  const signMatsPool = T.signs.map((s, si) => {
    const arr = [];
    for (let p = 0; p < SIGN_PHASES; p++) {
      const mat = signMatsBase[si].clone(); mat.color.setScalar(1);
      W.signMats.push({ mat, ph: signRnd() * 20, amp: p === 1 ? 0.55 : 0.14, speed: 0.6 + signRnd() * 1.3 });
      arr.push(mat);
    }
    return arr;
  });
  const stringMat = new THREE.LineBasicMaterial({ color: 0x0a0d12 });

  // Wet-road reflections are queued per chunk and baked into one vertex-coloured
  // additive mesh per texture when the chunk is finalised (1 draw call instead of ~14).
  const reflMats = new Map();
  function makeRefl(g, w, l, color, opacity, x, y, z, map = T.streak) {
    const batch = g.userData.refl || (g.userData.refl = []);
    batch.push({ w, l, color, opacity, x, y, z, map });
  }
  function flushReflections(g) {
    const batch = g.userData.refl;
    if (!batch || !batch.length) { delete g.userData.refl; return; }
    delete g.userData.refl;
    const byMap = new Map();
    for (const r of batch) { if (!byMap.has(r.map)) byMap.set(r.map, []); byMap.get(r.map).push(r); }
    for (const [map, items] of byMap) {
      let mat = reflMats.get(map.uuid);
      if (!mat) {
        mat = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, opacity: 1, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
        reflMats.set(map.uuid, mat);
      }
      const m = new THREE.Mesh(buildFlatReflectionGeometry(items), mat);
      m.renderOrder = 1; g.add(m);
    }
  }
  function addInstances(g, geo, mat, items) {
    const inst = new THREE.InstancedMesh(geo, mat, items.length);
    items.forEach((it, i) => setInst(inst, i, it[0], it[1], it[2], it[3], it[4], it[5], it[6] || 0, it[7] || 0, it[8] || 0));
    inst.instanceMatrix.needsUpdate = true; inst.frustumCulled = false; g.add(inst); return inst;
  }

  // ── canyon chunk ───────────────────────────────────────────────────────────
  function buildCanyon(variant) {
    const g = new THREE.Group();
    const rnd = mulberry32(1000 + variant * 137);
    const halos = [], ledges = [], acs = [], lanterns = [];
    const sphereGeo = new THREE.SphereGeometry(1, 10, 8);
    for (const side of [-1, 1]) {
      const depths = []; let sum = 0;
      for (let k = 0; k < 3; k++) { const d = 19 + rnd() * 4; depths.push(d); sum += d; }
      let zTop = 31;
      for (let k = 0; k < 3; k++) {
        const depth = depths[k] * (61 / sum) - 0.7;
        const zc = zTop - depth / 2; zTop -= depth + 0.7;
        const innerX = side * (12.1 + rnd() * 2.4);
        const width = 15 + rnd() * 9;
        const height = 62 + rnd() * 122;
        const geo = new THREE.BoxGeometry(width, height, depth);
        const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (width / 25.5), uv.getY(i) * (height / 66));
        const b = new THREE.Mesh(geo, facadeMats[(variant * 3 + k * 2 + (side > 0 ? 1 : 0)) % facadeMats.length]);
        b.position.set(innerX + side * width / 2, height / 2 - 1, zc); g.add(b);
        // roof mechanical cap & rooftop beacon
        const cap = new THREE.Mesh(new THREE.BoxGeometry(width * 0.45, 3.2, depth * 0.4), darkMat); cap.position.set(innerX + side * width * 0.52, height + 0.5, zc); g.add(cap);
        halos.push({ p: [innerX + side * width * 0.58, height + 3.8, zc], c: COLORS.crimson, s: 2.6, k: 2, ph: rnd() });
        // storefront at pavement level (faces the road)
        const sfMat = storeMatsBase[(variant + k + (side > 0 ? 1 : 0)) % storeMatsBase.length];
        const sf = new THREE.Mesh(new THREE.PlaneGeometry(Math.min(depth * 0.72, 15), 3.35), sfMat);
        sf.position.set(innerX - side * 0.06, 2.25, zc + (rnd() - 0.5) * 1.5); sf.rotation.y = -side * Math.PI / 2; g.add(sf);
        // canopy above shopfront
        const canopy = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, depth * 0.86), darkMat); canopy.position.set(innerX - side * 0.45, 4.35, zc); g.add(canopy);
        // balcony ledges and AC units
        const step = 5.4 + rnd() * 1.6; let fy = 7.2 + rnd() * 2;
        while (fy < Math.min(height - 6, 52)) {
          ledges.push([innerX - side * 0.36, fy, zc, 0.75, 0.17, depth * 0.95]);
          const acN = 1 + Math.floor(rnd() * 2);
          for (let a = 0; a < acN; a++) acs.push([innerX - side * 0.42, fy + 0.55 + rnd() * 1.0, zc + (rnd() - 0.5) * depth * 0.7, 0.55, 0.46, 0.72]);
          fy += step;
        }
        // AC extras directly on facade
        for (let a = 0; a < 4; a++) acs.push([innerX - side * 0.34, 5 + rnd() * Math.min(height - 8, 46), zc + (rnd() - 0.5) * depth * 0.85, 0.45, 0.42, 0.66]);
        // hanging drain pipes
        const pipe = new THREE.Mesh(new THREE.BoxGeometry(0.14, Math.min(height - 9, 52), 0.14), darkMat);
        pipe.position.set(innerX - side * 0.12, Math.min(height - 9, 52) / 2 + 4, zc + (rnd() > .5 ? 1 : -1) * (depth * 0.36)); g.add(pipe);

        // dense stacked vertical signs bolted to the inner facade / poles
        const signCount = k === 1 ? 2 : 1;
        for (let s = 0; s < signCount; s++) {
          const si = Math.floor(rnd() * T.signs.length);
          const info = T.signs[si];
          const sw = 1.75 + rnd() * 0.55, sh = sw * 4.05;
          const sx = side * (8.8 + rnd() * 1.5);
          const sy = 9 + rnd() * 15;
          const sOff = (k - 1) * 17 + (rnd() - 0.5) * 9;
          const lz = -sOff;
          const mat = signMatsPool[si][Math.floor(rnd() * SIGN_PHASES)];
          const sm = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), mat); sm.position.set(sx, sy, lz + 0.14); g.add(sm);
          const back = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.16, sh + 0.16, 0.24), darkMat); back.position.set(sx, sy, lz); g.add(back);
          const arm = new THREE.Mesh(new THREE.BoxGeometry(Math.max(0.4, Math.abs(innerX) - Math.abs(sx) + 0.2), 0.1, 0.1), darkMat);
          arm.position.set((sx + side * innerX) / 2, sy + sh / 2 - 0.6, lz); g.add(arm);
          halos.push({ p: [sx, sy, lz + 0.5], c: info.color, s: sw * 2.2, k: 5, ph: rnd() });
          // wet reflection on asphalt
          const rx = clamp(sx * 0.72 + (rnd() - 0.5) * 1.4, -6.2, 6.2);
          makeRefl(g, sw * 2.3, 14 + rnd() * 5, info.color, 0.30 + rnd() * 0.12, rx, 0.052, lz + 2);
        }
        // horizontal blade sign at mid height
        if (rnd() < 0.75) {
          const hi = Math.floor(rnd() * T.hsigns.length); const info = T.hsigns[hi];
          const hw = 4.2 + rnd() * 1.1, hh = hw / 4;
          const hx = side * (10.2 + rnd() * 1.6), hy = 5.8 + rnd() * 4, hz = -(rnd() * 30 - 15);
          const hm = new THREE.Mesh(new THREE.PlaneGeometry(hw, hh), hsignMatsBase[hi]); hm.position.set(hx, hy, hz + 0.2); g.add(hm);
          const hb = new THREE.Mesh(new THREE.BoxGeometry(hw + 0.12, hh + 0.12, 0.2), darkMat); hb.position.set(hx, hy, hz + 0.05); g.add(hb);
          halos.push({ p: [hx, hy, hz + 0.45], c: info.color, s: hw * 0.9, k: 5, ph: rnd() });
        }
      }
      // far background towers
      for (let k = 0; k < 3; k++) {
        const w = 16 + rnd() * 14, h = 125 + rnd() * 150, d = 16 + rnd() * 14;
        const geo = new THREE.BoxGeometry(w, h, d); const uv = geo.attributes.uv;
        for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * (w / 26), uv.getY(i) * (h / 70));
        const b = new THREE.Mesh(geo, facadeMats[(variant + k * 2 + (side > 0 ? 2 : 4)) % facadeMats.length]);
        b.position.set(side * (36 + k * 17 + rnd() * 8), h / 2 - 12, 24 - k * 25 - rnd() * 7); g.add(b);
        halos.push({ p: [b.position.x, h - 11, b.position.z], c: COLORS.crimson, s: 2.2, k: 2, ph: rnd() });
      }
      // two street lamps per side
      for (let l = 0; l < 2; l++) {
        const lz = (l === 0 ? 16 : -16) + (rnd() - 0.5) * 5, sx = side * 8.55, sy = 6.6;
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, 6.4, 0.14), lampPoleMat); post.position.set(sx, 3.2, lz); g.add(post);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.1, 0.12), lampPoleMat); arm.position.set(sx - side * 0.8, 6.45, lz); arm.rotation.z = side * 0.14; g.add(arm);
        const head = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.1, 0.28), sodiumMat); head.position.set(sx - side * 1.55, 6.55, lz); g.add(head);
        halos.push({ p: [sx - side * 1.55, 6.42, lz], c: '#ffbf72', s: 3.2, k: 0 });
        makeRefl(g, 2.0, 17, 0xffa23a, 0.26, side * 5.1, 0.05, lz + 3);
      }
    }

    // lantern strings crossing overhead
    for (let s = 0; s < 2; s++) {
      const lz = s === 0 ? 12 - rnd() * 6 : -17 + rnd() * 8;
      const yEnd = 8.2 + rnd() * 0.6, sag = 1.2 + rnd() * 0.5;
      const N = 13, stringPts = [];
      for (let i = 0; i < N; i++) {
        const t = i / (N - 1), x = lerp(-8.4, 8.4, t);
        const y = yEnd - sag * Math.sin(Math.PI * t) + (i === 0 || i === N - 1 ? 0 : (rnd() - .5) * .12);
        stringPts.push([x, y]);
        if (i > 0 && i < N - 1) {
          const crimson = i % 3 === 0;
          lanterns.push({ x, y: y - 0.26, z: lz, c: crimson ? '#ff2a3a' : (i % 2 ? '#ffa822' : '#ff7a2a') });
          halos.push({ p: [x, y - 0.26, lz + 0.1], c: crimson ? '#ff2638' : '#ffa832', s: 1.75 + rnd() * .4, k: 5, ph: rnd() });
        }
      }
      // string line
      const lp = []; for (let i = 0; i < N - 1; i++) lp.push(stringPts[i][0], stringPts[i][1], lz, stringPts[i + 1][0], stringPts[i + 1][1], lz);
      const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(lp, 3));
      g.add(new THREE.LineSegments(lg, stringMat));
      // warm lantern reflections on the wet lane
      makeRefl(g, 2.4, 13, 0xff3a2a, 0.24, -3.6 + s * 7.2, 0.054, lz + 1.5);
      makeRefl(g, 2.4, 11, 0xffa23a, 0.22, 1.8 - s * 5.2, 0.055, lz + 4.5);
    }
    if (lanterns.length) {
      const inst = new THREE.InstancedMesh(sphereGeo, new THREE.MeshBasicMaterial({ toneMapped: false }), lanterns.length);
      const col = new THREE.Color();
      lanterns.forEach((l, i) => { setInst(inst, i, l.x, l.y, l.z, 0.21, 0.25, 0.21); inst.setColorAt(i, col.set(l.c)); });
      inst.instanceMatrix.needsUpdate = true; if (inst.instanceColor) inst.instanceColor.needsUpdate = true; g.add(inst);
    }
    if (ledges.length) addInstances(g, new THREE.BoxGeometry(1, 1, 1), ledgeMat, ledges);
    if (acs.length) addInstances(g, new THREE.BoxGeometry(1, 1, 1), acMat, acs);
    g.add(createGlowPoints(halos, T.glow, shared, { gain: 0.92, soft: 2.0, renderOrder: 2 }));
    return g;
  }

  // ── viaduct chunk ──────────────────────────────────────────────────────────
  const cableMat = new THREE.LineBasicMaterial({ color: 0x9fd6ff, transparent: true, opacity: 0.5 });
  const towerMat = new THREE.MeshStandardMaterial({ color: 0x5d6b7c, metalness: 0.35, roughness: 0.56, emissive: 0x142130, emissiveIntensity: 0.9, map: T.concrete, emissiveMap: T.concrete });
  const towerLightMat = new THREE.MeshBasicMaterial({ color: 0x86e9ff, toneMapped: false });
  const towerAmber = new THREE.MeshBasicMaterial({ color: 0xffad3b, toneMapped: false });
  function buildViaduct(variant) {
    const g = new THREE.Group();
    const rnd = mulberry32(2000 + variant * 211);
    const halos = [];
    // reflector studs along the barriers (instanced, cheap)
    const studs = [];
    for (const side of [-1, 1]) for (let z = -27; z <= 27; z += 9) studs.push([side * 8.0, 1.02, z, 0.14, 0.2, 0.3]);
    addInstances(g, new THREE.BoxGeometry(1, 1, 1), amberMat, studs);
    for (const side of [-1, 1]) for (let z = -27; z <= 27; z += 9) halos.push({ p: [side * 8.0, 1.06, z], c: '#ffb23e', s: 0.9, k: 0 });

    const hasPylon = variant % 2 === 0;
    if (hasPylon) {
      const zc = -6 + (variant % 3) * 5;
      // two raked legs
      for (const side of [-1, 1]) {
        const baseX = side * 14.2, topX = side * 5.2, H = 100;
        const dx = topX - baseX, len = Math.hypot(dx, H);
        const leg = new THREE.Mesh(new THREE.BoxGeometry(1.65, len, 1.65), towerMat);
        leg.position.set((baseX + topX) / 2, H / 2, zc); leg.rotation.z = Math.atan2(-dx, H); g.add(leg);
        // inner face light strips
        for (const off of [-0.55, 0.55]) {
          const strip = new THREE.Mesh(new THREE.BoxGeometry(0.09, len * 0.94, 0.09), towerLightMat);
          strip.position.set((baseX + topX) / 2 - Math.cos(Math.atan2(-dx, H)) * 0 - side * (0.86 + off * 0.0) + side * 0.0, H / 2, zc + off); strip.rotation.z = Math.atan2(-dx, H); g.add(strip);
        }
        // aircraft warning lights up the leg
        for (const yy of [26, 52, 78, 99]) {
          const t = yy / H, xx = side * lerp(baseX, topX, t);
          halos.push({ p: [xx, yy, zc + 1.05], c: COLORS.gold, s: yy > 90 ? 2.8 : 1.5, k: yy > 90 ? 2 : 0, ph: rnd() });
        }
        halos.push({ p: [side * topX, H + 1.1, zc + 1.0], c: COLORS.crimson, s: 3.1, k: 2, ph: 0.1 * side + 0.5 });
      }
      // cross beams
      for (const yy of [37, 67, 94]) {
        const t = yy / 100, half = lerp(14.2, 5.2, t) + 0.8;
        const beam = new THREE.Mesh(new THREE.BoxGeometry(half * 2, yy > 90 ? 2.6 : 1.6, 1.8), towerMat);
        beam.position.set(0, yy, zc); g.add(beam);
        const ul = new THREE.Mesh(new THREE.BoxGeometry(half * 1.8, 0.14, 0.14), towerAmber); ul.position.set(0, yy - 1.0, zc + 0.95); g.add(ul);
        for (let k = -2; k <= 2; k++) halos.push({ p: [k * half * 0.36, yy - 1.2, zc + 1.1], c: yy > 90 ? '#bfeaff' : '#ffb23e', s: yy > 90 ? 3.4 : 2.2, k: yy > 90 ? 1 : 0 });
      }
      // stay cables fanning down to deck anchors on both sides
      const cp = [];
      for (const side of [-1, 1]) {
        const anchors = [];
        for (let k = 0; k < 7; k++) for (const dir of [-1, 1]) anchors.push([side * 8.15, 0.78, zc + dir * (8 + k * 4.1)]);
        for (let k = 0; k < anchors.length; k++) {
          const ay = 38 + (k % 7) * 9.3, t = ay / 100, tx = side * lerp(14.2, 5.2, t);
          cp.push(tx, ay, zc, anchors[k][0], anchors[k][1], anchors[k][2]);
        }
      }
      const cg = new THREE.BufferGeometry(); cg.setAttribute('position', new THREE.Float32BufferAttribute(cp, 3));
      g.add(new THREE.LineSegments(cg, cableMat));
      // pylon light wash on wet road
      makeRefl(g, 2.0, 30, 0x5fdcff, 0.26, -5.8, 0.052, zc - 2);
      makeRefl(g, 2.0, 30, 0xffa23a, 0.2, 5.6, 0.052, zc + 3);
    } else {
      // lamp masts
      const posts = [], heads = [];
      for (const side of [-1, 1]) for (let k = 0; k < 3; k++) {
        const lz = -20 + k * 20 + (rnd() - 0.5) * 4, sx = side * 8.6, sy = 8.6;
        posts.push([sx, sy / 2, lz, 0.16, sy, 0.16]);
        const arm = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.11, 0.14), lampPoleMat); arm.position.set(sx - side * 1.1, sy - 0.1, lz); arm.rotation.z = side * 0.13; g.add(arm);
        heads.push([sx - side * 2.2, sy - 0.25, lz, 0.8, 0.1, 0.34]);
        halos.push({ p: [sx - side * 2.2, sy - 0.36, lz], c: '#ffbf72', s: 3.6, k: 0 });
        makeRefl(g, 2.2, 19, 0xffa23a, 0.24, side * 5.2, 0.05, lz + 3);
      }
      addInstances(g, new THREE.BoxGeometry(1, 1, 1), lampPoleMat, posts);
      addInstances(g, new THREE.BoxGeometry(1, 1, 1), sodiumMat, heads);
    }
    // occasional gantry sign
    if (variant === 1 || variant === 3 || variant === 5) {
      const gi = variant % 3, zc = 14 - (variant % 2) * 10;
      for (const side of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.32, 8.0, 0.32), steelMatLight); post.position.set(side * 7.5, 4.0, zc); g.add(post);
        halos.push({ p: [side * 7.5, 8.1, zc], c: '#ffb23e', s: 1.4, k: 0 });
      }
      const truss = new THREE.Mesh(new THREE.BoxGeometry(15.4, 0.34, 0.34), steelMatLight); truss.position.set(0, 7.9, zc); g.add(truss);
      const board = new THREE.Mesh(new THREE.PlaneGeometry(11.2, 2.8), gantryMatsBase[gi]); board.position.set(0, 6.95, zc + 0.22); g.add(board);
      const back = new THREE.Mesh(new THREE.BoxGeometry(11.5, 3.0, 0.18), darkMat); back.position.set(0, 6.95, zc + 0.08); g.add(back);
      for (const xx of [-4.8, -1.6, 1.6, 4.8]) halos.push({ p: [xx, 8.42, zc + 0.35], c: '#d6e8ff', s: 1.6, k: 0 });
    }
    // ambient cool / gold wet reflections near barriers
    makeRefl(g, 1.5, 24, 0x16d7ff, 0.18, -6.5, 0.053, -8 + (variant % 3) * 8);
    makeRefl(g, 1.5, 22, 0xffa23a, 0.16, 6.4, 0.054, 6 - (variant % 3) * 5);
    g.add(createGlowPoints(halos, T.glow, shared, { gain: 0.95, soft: 2.2, renderOrder: 2 }));
    return g;
  }

  // ── megastructure tunnel chunk ─────────────────────────────────────────────
  function buildTunnel(variant) {
    const g = new THREE.Group();
    const rnd = mulberry32(3000 + variant * 173);
    const halos = [];
    // concrete roof, walls, service kerbs
    const roof = new THREE.Mesh(new THREE.BoxGeometry(21.2, 1.0, 62), concreteDarkMat); roof.position.set(0, 9.65, 0); g.add(roof);
    for (const side of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.BoxGeometry(1.4, 9.4, 62), concreteMat); wall.position.set(side * 9.75, 4.7, 0); g.add(wall);
      const kerb = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.95, 62), concreteDarkMat); kerb.position.set(side * 8.72, 0.47, 0); g.add(kerb);
      // hazard chevron strip low on walls
      const chev = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 61.6), amberMat); chev.position.set(side * 9.02, 1.55, 0); g.add(chev);
      // service pipes
      const pipeA = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 62, 10), steelMat);
      pipeA.position.set(side * 8.95, 7.35, 0); pipeA.rotation.x = Math.PI / 2; g.add(pipeA);
      const pipeB = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 62, 8), steelMatLight);
      pipeB.position.set(side * 8.86, 7.68, 0); pipeB.rotation.x = Math.PI / 2; g.add(pipeB);
    }
    // ribs, pillars, steel girders, diagonal braces (instanced)
    const ribs = [], pillars = [], braces = [];
    for (let k = 0; k < 8; k++) {
      const z = 26 - k * 7.45 + (rnd() - .5) * 0.4;
      ribs.push([0, 8.75, z, 19.2, 0.95, 0.72]);
      for (const side of [-1, 1]) pillars.push([side * 8.86, 4.35, z, 0.62, 8.6, 0.72]);
      braces.push([0, 8.12, z + 3.72, 13.6, 0.16, 0.28, 0, 0, (k % 2 ? 0.13 : -0.13)]);
    }
    addInstances(g, new THREE.BoxGeometry(1, 1, 1), concreteDarkMat, ribs);
    addInstances(g, new THREE.BoxGeometry(1, 1, 1), concreteMat, pillars);
    addInstances(g, new THREE.BoxGeometry(1, 1, 1), steelMat, braces);
    for (const side of [-1, 1]) {
      const girder = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.66, 62), steelMat); girder.position.set(side * 5.35, 8.22, 0); g.add(girder);
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 62), steelMatLight); strip.position.set(side * 5.15, 8.22, 0); g.add(strip);
    }
    // ceiling strip lights + side strip lights
    const ceilLamps = [], ceilCyan = [], sideAmber = [];
    for (let k = 0; k < 8; k++) {
      const z = 24 - k * 7.2;
      ceilLamps.push([0, 9.02, z, 0.26, 0.08, 4.1]);
      halos.push({ p: [0, 8.9, z], c: '#ffd08a', s: 4.2, k: 0 });
      if (k % 2 === 0) {
        for (const side of [-1, 1]) {
          ceilCyan.push([side * 8.92, 5.7, z - 2.6, 0.08, 0.2, 4.8]);
          halos.push({ p: [side * 8.7, 5.7, z - 2.6], c: COLORS.cyan, s: 2.9, k: 5, ph: rnd() });
          sideAmber.push([side * 8.92, 2.75, z - 1.0, 0.08, 0.14, 3.4]);
          halos.push({ p: [side * 8.7, 2.75, z - 1.0], c: '#ffab3d', s: 2.0, k: 0 });
        }
      }
    }
    addInstances(g, new THREE.BoxGeometry(1, 1, 1), sodiumMat, ceilLamps);
    addInstances(g, new THREE.BoxGeometry(1, 1, 1), cyanMat, ceilCyan);
    addInstances(g, new THREE.BoxGeometry(1, 1, 1), amberMat, sideAmber);
    // wet reflections from ceiling / side lamps
    for (let k = 0; k < 4; k++) {
      const z = 21 - k * 14;
      makeRefl(g, 2.8 + (k % 2) * 1.1, 16, k % 2 ? 0xffa23a : 0xffc46e, 0.24, (k % 2 ? 1 : -1) * (2.5 + rnd() * 2), 0.052, z);
      makeRefl(g, 1.6, 18, 0x13cfe8, 0.16, (k % 2 ? -1 : 1) * (4.4 + rnd()), 0.053, z + 4);
    }
    // overhead gantry signs
    if (variant % 2 === 0 || variant === 3) {
      const gi = variant === 3 ? 2 : (variant / 2) % 2;
      const zc = variant % 2 === 0 ? 7 + (variant % 3) * 2 : -13;
      const truss = new THREE.Mesh(new THREE.BoxGeometry(16.4, 0.38, 0.42), steelMatLight); truss.position.set(0, 8.0, zc); g.add(truss);
      for (const side of [-1, 1]) {
        const hanger = new THREE.Mesh(new THREE.BoxGeometry(0.26, 1.5, 0.26), steelMatLight); hanger.position.set(side * 5.4, 8.5, zc); g.add(hanger);
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.24, 7.5, 0.24), steelMatLight); post.position.set(side * 7.3, 4.1, zc); g.add(post);
      }
      const board = new THREE.Mesh(new THREE.PlaneGeometry(10.8, 2.7), gantryMatsBase[gi]); board.position.set(0, 6.55, zc + 0.26); g.add(board);
      const back = new THREE.Mesh(new THREE.BoxGeometry(11.0, 2.9, 0.18), darkMat); back.position.set(0, 6.55, zc + 0.12); g.add(back);
      for (const xx of [-4.4, -1.5, 1.5, 4.4]) halos.push({ p: [xx, 8.05, zc + 0.4], c: '#e4f1ff', s: 1.9, k: 0 });
      halos.push({ p: [0, 6.55, zc + 0.55], c: gi === 2 ? '#ffb23e' : '#bfe6ff', s: 4.4, k: 1 });
    }
    // exhaust vents along walls
    for (let k = 0; k < 4; k++) {
      const z = -24 + k * 16 + rnd() * 4, side = k % 2 ? 1 : -1;
      const vent = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.0, 1.8), darkMat); vent.position.set(side * 9.0, 6.2, z); g.add(vent);
    }
    g.add(createGlowPoints(halos, T.glow, shared, { gain: 0.92, soft: 2.0, renderOrder: 2 }));
    return g;
  }

  // ── build pools ────────────────────────────────────────────────────────────
  function finishScenery(g) {
    flushReflections(g);
    mergeStaticByMaterial(g);
    return g;
  }
  const V = 6, COPIES = 3, POOL = V * COPIES;
  const chunks = [[], [], []];
  // Each variant is built once, then cloned into extra pool copies so every visible
  // chunk along the route can occupy the same pool index without aliasing.
  for (const [z, builder] of [[0, buildCanyon], [1, buildViaduct], [2, buildTunnel]]) {
    const base = [];
    for (let v = 0; v < V; v++) { const a = finishScenery(builder(v)); a.visible = false; world.add(a); base.push(a); chunks[z].push(a); }
    for (let c = 1; c < COPIES; c++) for (let v = 0; v < V; v++) {
      const b = base[v].clone(true); b.visible = false; world.add(b); chunks[z].push(b);
    }
  }

  // ── portals at zone seams ──────────────────────────────────────────────────
  const portalSignTunnel = makeDrawnSign((x, w, h) => {
    x.fillStyle = '#0a0d12'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#ffb23e'; x.lineWidth = 5; x.shadowColor = '#ffa822'; x.shadowBlur = 14; rr(x, 10, 10, w - 20, h - 20, 12); x.stroke(); x.shadowBlur = 0;
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffe3ad'; x.shadowColor = '#ffa822'; x.shadowBlur = 16;
    x.font = `700 82px ${CJK_FONT}`; x.fillText('九龍隧道', w * 0.36, 78);
    x.font = `700 50px ${SANS_FONT}`; x.fillText('KOWLOON TUNNEL', w * 0.36, 142);
    x.font = `700 74px ${CJK_FONT}`; x.fillStyle = '#8ef1ff'; x.shadowColor = '#00e5ff'; x.fillText('慢駛', w * 0.83, 86);
    x.font = `600 26px ${MONO_FONT}`; x.fillStyle = '#8ef1ff'; x.fillText('SLOW 60', w * 0.83, 142);
  });
  const portalSignExit = makeDrawnSign((x, w, h) => {
    x.fillStyle = '#07131a'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#00e5ff'; x.lineWidth = 4; rr(x, 10, 10, w - 20, h - 20, 12); x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#c9f6ff'; x.shadowColor = '#00e5ff'; x.shadowBlur = 14;
    x.font = `700 78px ${CJK_FONT}`; x.fillText('油麻地 · 旺角', w * 0.36, 76);
    x.font = `600 42px ${SANS_FONT}`; x.fillText('YAU MA TEI · MONG KOK', w * 0.36, 140);
    x.fillStyle = '#ffb23e'; x.shadowColor = '#ffa822'; x.font = `700 64px ${CJK_FONT}`; x.fillText('九龍城', w * 0.83, 84); x.font = `600 28px ${MONO_FONT}`; x.fillText('EXIT 3', w * 0.83, 140);
  });
  const portalGate = makeDrawnSign((x, w, h) => {
    x.fillStyle = '#070c12'; x.fillRect(0, 0, w, h);
    x.strokeStyle = '#ffa822'; x.lineWidth = 3; rr(x, 8, 8, w - 16, h - 16, 10); x.stroke();
    x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = '#ffe3b0'; x.shadowColor = '#ffa822'; x.shadowBlur = 12;
    x.font = `700 60px ${CJK_FONT}`; x.fillText('維多利亞港大橋', w * 0.5, 66);
    x.font = `600 34px ${SANS_FONT}`; x.fillText('VICTORIA HARBOUR SKYWAY', w * 0.5, 128);
    x.fillStyle = '#8eefff'; x.shadowColor = '#00e5ff'; x.font = `600 22px ${MONO_FONT}`; x.fillText('STAY IN YOUR LANE · 2.4 KM', w * 0.5, 170); x.letterSpacing = '2px';
  });
  function buildPortal(type) {
    const g = new THREE.Group();
    const halos = [];
    if (type === 0 || type === 1) { // 0 tunnel entry, 1 exit
      const col = new THREE.Mesh(new THREE.BoxGeometry(2.6, 11.2, 2.2), concreteDarkMat); col.position.set(-10.4, 5.6, 0); g.add(col);
      const col2 = col.clone(); col2.position.x = 10.4; g.add(col2);
      const top = new THREE.Mesh(new THREE.BoxGeometry(23.4, 2.6, 2.4), concreteDarkMat); top.position.set(0, 11.1, 0); g.add(top);
      const trim = new THREE.Mesh(new THREE.BoxGeometry(23.8, 0.26, 2.6), type === 0 ? amberMat : cyanMat); trim.position.set(0, 9.72, 0); g.add(trim);
      for (const side of [-1, 1]) {
        const vstrip = new THREE.Mesh(new THREE.BoxGeometry(0.12, 9.2, 0.12), type === 0 ? amberMat : cyanMat); vstrip.position.set(side * 9.05, 4.8, 1.15); g.add(vstrip);
        halos.push({ p: [side * 9.05, 2.2, 1.3], c: type === 0 ? COLORS.gold : COLORS.cyan, s: 2.2, k: type === 2 ? 1 : 0 });
        halos.push({ p: [side * 9.05, 7.8, 1.3], c: type === 0 ? COLORS.gold : COLORS.cyan, s: 2.2, k: 0 });
        halos.push({ p: [side * 9.9, 12.6, 1.3], c: COLORS.crimson, s: 2.4, k: 2, ph: side * .3 });
      }
      const signMat = new THREE.MeshBasicMaterial({ map: type === 0 ? portalSignTunnel : portalSignExit, toneMapped: false });
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(11.6, 2.72), signMat); sign.position.set(0, 11.2, 1.26); g.add(sign);
      halos.push({ p: [0, 11.2, 1.7], c: type === 0 ? '#ffb23e' : '#4ee8ff', s: 5.2, k: 1 });
      makeRefl(g, 5.2, 20, type === 0 ? 0xffa23a : 0x15d4ee, 0.25, 0, 0.05, 3);
    } else { // viaduct gate
      for (const side of [-1, 1]) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(1.5, 12.5, 1.5), towerMat); col.position.set(side * 10.6, 5.2, 0); g.add(col);
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.1, 11.8, 0.1), towerLightMat); strip.position.set(side * 9.88, 5.4, 0.78); g.add(strip);
        for (const yy of [2.4, 6.2, 10.4]) halos.push({ p: [side * 10.6, yy, 1.0], c: COLORS.gold, s: yy > 9 ? 2.6 : 1.6, k: yy > 9 ? 2 : 0, ph: side * .2 });
      }
      const truss = new THREE.Mesh(new THREE.BoxGeometry(21.2, 0.36, 0.5), steelMatLight); truss.position.set(0, 9.1, 0); g.add(truss);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(10.4, 2.38), new THREE.MeshBasicMaterial({ map: portalGate, toneMapped: false })); sign.position.set(0, 10.15, 0.3); g.add(sign);
      const back = new THREE.Mesh(new THREE.BoxGeometry(10.7, 2.6, 0.18), darkMat); back.position.set(0, 10.15, 0.14); g.add(back);
      halos.push({ p: [0, 10.8, 0.8], c: '#ffb23e', s: 5.4, k: 1 });
      makeRefl(g, 6, 20, 0xffa23a, 0.22, 0, 0.05, 2);
    }
    g.add(createGlowPoints(halos, T.glow, shared, { gain: 0.95, soft: 2.2, renderOrder: 2 }));
    finishScenery(g);
    g.visible = false; world.add(g); return g;
  }
  W.portals = { 0: [buildPortal(0), buildPortal(0)], 1: [buildPortal(1), buildPortal(1)], 2: [buildPortal(2), buildPortal(2)] };

  // ── valley / abyss city ────────────────────────────────────────────────────
  const abyss = new THREE.Group(); world.add(abyss);
  const abyssGridMat = new THREE.MeshBasicMaterial({ map: T.abyssGrid, color: 0x9fb0c4 });
  T.abyssGrid.repeat.set(11, 11);
  const abyssFloor = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), abyssGridMat);
  abyssFloor.rotation.x = -Math.PI / 2; abyssFloor.position.set(0, -86, -760); abyss.add(abyssFloor);
  // instanced low/mid towers rising from the valley
  const abyssBuildings = [];
  for (let v = 0; v < 3; v++) {
    const N = 24, inst = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), facadeMats[(v * 2) % facadeMats.length], N);
    abyss.add(inst);
    const rnd = mulberry32(4100 + v * 97);
    for (let i = 0; i < N; i++) {
      const side = rnd() < 0.5 ? -1 : 1;
      abyssBuildings.push({ inst, idx: i, d: rnd() * 1700, x: side * (42 + Math.pow(rnd(), 1.35) * 520), w: 12 + rnd() * 22, h: 28 + rnd() * 118, dep: 12 + rnd() * 22, yaw: (rnd() - .5) * .7, hidden: false });
    }
  }
  // mega pylons far out in the valley
  const megaPylons = [];
  const megaMat = new THREE.MeshBasicMaterial({ map: T.facades[0], color: 0x91a3b8 });
  const megaStripMat = new THREE.MeshBasicMaterial({ map: T.pylonStrip, toneMapped: false, color: 0xbfe6ff });
  const megaDefs = [{ d: 290, x: -300, h: 300, w: 30 }, { d: 680, x: 245, h: 345, w: 36 }, { d: 980, x: -190, h: 285, w: 26 }, { d: 1270, x: 360, h: 365, w: 40 }, { d: 1480, x: -420, h: 320, w: 34 }];
  for (const def of megaDefs) {
    const pg = new THREE.Group();
    const box = new THREE.Mesh(new THREE.BoxGeometry(def.w, def.h, def.w), megaMat); box.position.y = def.h / 2 - 84; pg.add(box);
    const crown = new THREE.Mesh(new THREE.BoxGeometry(def.w * 1.25, 7, def.w * 1.25), darkMat); crown.position.y = def.h - 80; pg.add(crown);
    const spire = new THREE.Mesh(new THREE.BoxGeometry(1.2, 46, 1.2), darkMat); spire.position.y = def.h - 55; pg.add(spire);
    for (const s of [-1, 1]) {
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(2.6, def.h * .9), megaStripMat); strip.position.set(s * (def.w / 2 + 0.2), def.h / 2 - 84, 0); strip.rotation.y = s * Math.PI / 2; pg.add(strip);
    }
    const gp = createGlowPoints([
      { p: [0, def.h - 30, 0], c: COLORS.crimson, s: 9, k: 2, ph: def.d * .01 },
      { p: [0, def.h - 72, def.w / 2 + 1], c: '#ffbf70', s: 10, k: 5, ph: .3 },
      { p: [-def.w / 2, def.h - 110, def.w / 2 + 1], c: COLORS.cyan, s: 8, k: 5, ph: .6 }, { p: [def.w / 2, def.h - 110, def.w / 2 + 1], c: COLORS.cyan, s: 8, k: 5, ph: .8 },
    ], T.glow, shared, { gain: 0.9, renderOrder: 2 });
    gp.frustumCulled = false; pg.add(gp);
    mergeStaticByMaterial(pg);
    abyss.add(pg);
    megaPylons.push({ g: pg, ...def });
  }
  // sweeping searchlights
  const searchMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(0.45, 0.72, 1.0) }, uAmt: { value: 1 } },
    vertexShader: `varying float vY; void main(){ vY = position.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 uColor; uniform float uAmt; varying float vY; void main(){ float t = clamp(vY / 200.0 + 0.5, 0.0, 1.0); float a = pow(t, 1.55) * 0.115 * uAmt; gl_FragColor = vec4(uColor * a, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
  });
  const searchGroup = new THREE.Group(); world.add(searchGroup);
  const searchDefs = [
    { x: -150, z: -330, y: -84, h: 400, r: 38, speed: 0.16, ph: 0.0, tilt: 0.34 },
    { x: -52, z: -420, y: -84, h: 430, r: 44, speed: -0.12, ph: 1.9, tilt: 0.26 },
    { x: 78, z: -500, y: -84, h: 460, r: 46, speed: 0.1, ph: 3.3, tilt: 0.3 },
    { x: 188, z: -380, y: -84, h: 400, r: 36, speed: -0.18, ph: 4.7, tilt: 0.4 },
    { x: 22, z: -640, y: -84, h: 520, r: 52, speed: 0.08, ph: 2.6, tilt: 0.18 },
  ];
  const searchlights = [];
  for (const sd of searchDefs) {
    const geo = new THREE.ConeGeometry(sd.r, sd.h, 24, 1, true); geo.rotateX(Math.PI);
    const mat = searchMat.clone(); const m = new THREE.Mesh(geo, mat); m.position.set(sd.x, sd.y + sd.h / 2, sd.z); m.renderOrder = 5; m.frustumCulled = false; searchGroup.add(m);
    searchlights.push({ mesh: m, mat, ...sd });
  }
  // distant lower highway ribbons
  const ribbonMats = [];
  const ribbonGroup = new THREE.Group(); abyss.add(ribbonGroup);
  for (const [rx, ry, rz, col, sp] of [[-150, -62, -420, 0xffc27a, 1.0], [118, -68, -520, 0xff5a4a, 0.8], [-290, -58, -560, 0x8fe6ff, 0.6], [255, -64, -340, 0xffb060, 0.9]]) {
    const t = T.lightRibbon.clone(); t.needsUpdate = true; t.repeat.set(1, 7);
    const mat = new THREE.MeshBasicMaterial({ map: t, color: col, transparent: true, opacity: 0.9, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(13, 1000), mat); m.rotation.x = -Math.PI / 2; m.position.set(rx, ry, rz); m.renderOrder = 2; ribbonGroup.add(m);
    ribbonMats.push({ t, speed: sp });
  }

  // ── monorail crossing far ahead ────────────────────────────────────────────
  const monoGroup = new THREE.Group(); world.add(monoGroup);
  const monoY = 52, monoZ = -430;
  const guide = new THREE.Mesh(new THREE.BoxGeometry(520, 1.5, 3.6), new THREE.MeshBasicMaterial({ color: 0x101b26 })); guide.position.set(0, monoY - 2.2, monoZ); monoGroup.add(guide);
  const guideGlow = new THREE.Mesh(new THREE.BoxGeometry(520, 0.12, 0.16), new THREE.MeshBasicMaterial({ color: 0x18c6dc, toneMapped: false })); guideGlow.position.set(0, monoY - 1.5, monoZ + 1.85); monoGroup.add(guideGlow);
  // support piers
  for (const px of [-230, -115, 0, 115, 230]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(2.4, 130, 2.8), darkMat); pier.position.set(px, monoY - 66, monoZ - 2.5); monoGroup.add(pier);
  }
  const train = new THREE.Group(); monoGroup.add(train);
  const monoCarMat = new THREE.MeshBasicMaterial({ map: T.monorail, toneMapped: false, color: 0xe9f1fa });
  const monoCars = 7;
  for (let i = 0; i < monoCars; i++) {
    const cx = i * 15.4 - 48;
    const car = new THREE.Mesh(new THREE.BoxGeometry(14.5, 3.4, 4.3), darkMat);
    car.position.set(cx, monoY, monoZ); train.add(car);
    for (const s of [-1, 1]) {
      const end = new THREE.Mesh(new THREE.PlaneGeometry(14.5, 3.4), monoCarMat);
      end.position.set(cx, monoY, monoZ + s * 2.16); if (s < 0) end.rotation.y = Math.PI; train.add(end);
    }
  }
  mergeStaticByMaterial(train);
  const monoHeadGlow = createGlowPoints([{ p: [-48, monoY + 0.2, monoZ + 2.5], c: '#fff0cf', s: 9, k: 0 }, { p: [47, monoY + 0.2, monoZ + 2.5], c: '#ff2a3e', s: 7, k: 0 }, { p: [0, monoY + 2.0, monoZ + 2.6], c: '#8fe9ff', s: 8, k: 1 }], T.glow, shared, { gain: 0.9, renderOrder: 3 });
  monoHeadGlow.frustumCulled = false; train.add(monoHeadGlow);
  let monoActive = false;

  // ── distant flying traffic ribbons ─────────────────────────────────────────
  const RIB_N = 3, RIB_L = 38;
  const ribCount = RIB_N * RIB_L;
  const ribPos = new Float32Array(ribCount * 3), ribCol = new Float32Array(ribCount * 3), ribSize = new Float32Array(ribCount), ribSeed = new Float32Array(ribCount);
  const ribCols = [[1.0, 0.92, 0.78], [1.0, 0.25, 0.22], [1.0, 0.68, 0.3], [0.25, 0.88, 1.0], [1.0, 0.95, 0.85]];
  const rr2 = mulberry32(777);
  for (let i = 0; i < ribCount; i++) {
    const c = ribCols[Math.floor(rr2() * ribCols.length)];
    ribCol.set(c, i * 3); ribSize[i] = 1.5 + rr2() * 1.5; ribSeed[i] = rr2();
  }
  const ribGeo = new THREE.BufferGeometry();
  ribGeo.setAttribute('position', new THREE.BufferAttribute(ribPos, 3).setUsage(THREE.DynamicDrawUsage));
  ribGeo.setAttribute('aColor', new THREE.BufferAttribute(ribCol, 3));
  ribGeo.setAttribute('aSize', new THREE.BufferAttribute(ribSize, 1));
  const ribMat = new THREE.ShaderMaterial({
    uniforms: { uViewH: shared.uViewH },
    vertexShader: `attribute vec3 aColor; attribute float aSize; uniform float uViewH; varying vec3 vColor; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); float d = max(10.0, -mv.z); vColor = aColor; gl_PointSize = clamp(aSize * uViewH / d, 1.0, 16.0); gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `varying vec3 vColor; void main(){ float d = length(gl_PointCoord - .5) * 2.0; float a = pow(max(0.0, 1.0 - d), 1.8); gl_FragColor = vec4(vColor * a * 1.5, 1.0); }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
  });
  const ribPoints = new THREE.Points(ribGeo, ribMat); ribPoints.frustumCulled = false; ribPoints.renderOrder = 2; world.add(ribPoints);
  const ribDefs = [
    { y: 62, z: -250, phase: 0.2, speed: 34, span: 480, amp: 18, col: 0 },
    { y: 86, z: -390, phase: 0.63, speed: 46, span: 560, amp: 20, col: 1 },
    { y: 48, z: -320, phase: 0.45, speed: 28, span: 440, amp: 24, col: 2 },
  ];

  // ── rain streaks ───────────────────────────────────────────────────────────
  const RAIN_N = 1150;
  const rain = { x: new Float32Array(RAIN_N), y: new Float32Array(RAIN_N), z: new Float32Array(RAIN_N), len: new Float32Array(RAIN_N), sp: new Float32Array(RAIN_N) };
  const rr3 = mulberry32(2025);
  for (let i = 0; i < RAIN_N; i++) {
    rain.x[i] = (rr3() - 0.5) * 86; rain.y[i] = rr3() * 32; rain.z[i] = -rr3() * 82 + 5;
    rain.len[i] = 1.15 + rr3() * 1.8; rain.sp[i] = 23 + rr3() * 13;
  }
  const rainPos = new Float32Array(RAIN_N * 6), rainCol = new Float32Array(RAIN_N * 6);
  for (let i = 0; i < RAIN_N; i++) {
    const warm = rr3() < 0.3; const c = warm ? [1.0, 0.72, 0.46] : [0.56, 0.74, 0.9]; const b = 0.42 + rr3() * 0.5;
    rainCol.set([c[0] * b, c[1] * b, c[2] * b, c[0] * b * 0.15, c[1] * b * 0.15, c[2] * b * 0.15], i * 6);
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3).setUsage(THREE.DynamicDrawUsage));
  rainGeo.setAttribute('color', new THREE.BufferAttribute(rainCol, 3));
  const rainMat = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.62, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, toneMapped: false });
  const rainLines = new THREE.LineSegments(rainGeo, rainMat); rainLines.frustumCulled = false; rainLines.renderOrder = 6; world.add(rainLines);

  // ── update ─────────────────────────────────────────────────────────────────
  const chunkGroups = [chunks[0].flat(), chunks[1].flat(), chunks[2].flat()];
  const allChunkGroups = [...chunks[0], ...chunks[1], ...chunks[2]];
  const viewN = ROAD.viewChunks, chunkLen = ROAD.chunkLen;
  let lastTravelX = 0;

  W.update = function (opts) {
    const { dt, time, travel, camera, zone, tunnelAmt, fov, speed, slip, flash } = opts;
    shared.uTravel.value = travel; shared.uTime.value = time;
    // sign flicker
    for (const s of W.signMats) {
      const t = time * s.speed * 11 + s.ph * 13.7;
      let b = 1.0 + s.amp * (Math.sin(t) * 0.45 + Math.sin(t * 2.17 + 1.3) * 0.3 + Math.sin(t * 0.41) * 0.25);
      if (s.amp > 0.3) { const drop = Math.sin(t * 3.3 + s.ph) * Math.sin(t * 1.7); if (drop > 0.74) b *= 0.42; }
      s.mat.color.setScalar(clamp(b, 0.3, 1.3));
    }
    // chunks
    for (const c of allChunkGroups) c.visible = false;
    const baseS = Math.floor((travel + ROAD.chunkStart) / chunkLen) * chunkLen;
    for (let i = 0; i < viewN; i++) {
      const chunkD = baseS + i * chunkLen;
      const centerD = chunkD + chunkLen / 2;
      const z = zoneAt(centerD);
      const slot = mod(Math.round(chunkD / chunkLen), POOL);
      const g = chunks[z][slot];
      const s = centerD - travel;
      g.visible = true;
      g.position.set(bend(centerD) - bend(travel), hill(centerD) - hill(travel), -s);
      g.rotation.y = roadYaw(centerD);
    }
    // portals: boundaries every 600m
    for (const k of [0, 1, 2]) for (const g of W.portals[k]) g.visible = false;
    const firstB = Math.floor((travel + 25) / 600) * 600;
    for (let b = firstB; b < travel + 940; b += 600) {
      const type = mod(b, 1800) === 0 ? 1 : mod(b, 1800) === 600 ? 2 : 0;
      const slot = Math.floor(b / 600) % 2;
      const g = W.portals[type][slot];
      if (!g) continue;
      g.visible = true; g.position.set(bend(b) - bend(travel), hill(b) - hill(travel), -(b - travel)); g.rotation.y = roadYaw(b);
    }
    // abyss / valley world
    const valleyOn = zone === 1 || zoneAt(travel + 150) === 1 || zoneAt(travel - 30) === 1;
    abyss.visible = valleyOn;
    if (valleyOn) {
      T.abyssGrid.offset.y = mod(-travel / 236, 1); T.abyssGrid.offset.x = mod(bend(travel + 400) / 236, 1);
      const period = 1700;
      for (const b of abyssBuildings) {
        const s = mod(b.d - travel + 140, period) - 140;
        if (s > 900) { setInst(b.inst, b.idx, b.x, -300, -s, 0.001, 0.001, 0.001); continue; }
        const dw = travel + s;
        const X = bend(dw) - bend(travel) + b.x, Y = hill(dw) - hill(travel) - 86 + b.h / 2;
        setInst(b.inst, b.idx, X, Y, -s, b.w, b.h, b.dep, 0, b.yaw, 0);
      }
      for (let i = 0; i < abyssBuildings.length; i += 24) abyssBuildings[i].inst.instanceMatrix.needsUpdate = true;
      for (const p of megaPylons) {
        const s = mod(p.d - travel + 200, period) - 200;
        const dw = travel + Math.max(s, 0);
        p.g.position.set(bend(dw) - bend(travel) + p.x, hill(dw) - hill(travel), -s); p.g.visible = s > -150 && s < 900;
      }
      const shiftX = bend(travel + 480) - bend(travel), shiftY = hill(travel + 480) - hill(travel);
      searchGroup.position.set(shiftX, shiftY, 0);
      ribbonGroup.position.set(shiftX * .7, shiftY, 0);
      for (const r of ribbonMats) r.t.offset.y = mod(time * 0.09 * r.speed + travel * 0.001, 1);
      // searchlights sweep slowly
      for (const sl of searchlights) {
        const a = time * sl.speed + sl.ph, a2 = time * sl.speed * 1.37 + sl.ph * 2;
        sl.mesh.rotation.z = sl.tilt * Math.sin(a); sl.mesh.rotation.x = sl.tilt * 0.75 * Math.sin(a2);
        sl.mat.uniforms.uAmt.value = 0.75 + 0.25 * Math.sin(time * 0.5 + sl.ph);
      }
    }
    // monorail
    const mp = mod(time + 4.0, 26) / 26;
    if (mp < 0.82) {
      monoActive = true; train.visible = true;
      const x = lerp(-300, 300, mp / 0.82);
      train.position.x = x;
    } else { train.visible = false; }
    const mShiftX = bend(travel + 420) - bend(travel);
    monoGroup.position.set(mShiftX, hill(travel + 420) - hill(travel), 0);
    monoGroup.visible = valleyOn;
    // flying light ribbons
    for (let k = 0; k < RIB_N; k++) {
      const rd = ribDefs[k];
      for (let j = 0; j < RIB_L; j++) {
        const i = k * RIB_L + j;
        const u = mod(rd.phase + j / RIB_L + time * rd.speed / rd.span, 1);
        const x = (u - 0.5) * rd.span;
        ribPos[i * 3] = x + bend(travel + 300) - bend(travel) * 0.85;
        ribPos[i * 3 + 1] = rd.y + Math.sin(u * Math.PI * 2 + k * 1.7) * rd.amp + Math.sin(u * 55) * 2.5;
        ribPos[i * 3 + 2] = rd.z - Math.cos(u * Math.PI * 2 + k) * 30;
      }
    }
    ribGeo.attributes.position.needsUpdate = true;
    // rain: local to camera
    const camX = camera.position.x, camY = camera.position.y, camZ = camera.position.z;
    const windX = -1.4 + (opts.steer || 0) * -2.5, tiltZ = 0.30 + (slip || 0) * 0.5;
    for (let i = 0; i < RAIN_N; i++) {
      rain.y[i] -= rain.sp[i] * dt; rain.x[i] += windX * dt * 1.8;
      if (rain.y[i] < -3) { rain.y[i] += 33 + rrSeed(i) * 2; rain.x[i] = (((rain.x[i] + 43) % 86) + 86) % 86 - 43; }
      if (rain.x[i] < -43) rain.x[i] += 86; else if (rain.x[i] > 43) rain.x[i] -= 86;
      const L = rain.len[i];
      const X = camX + rain.x[i], Y = camY - 3 + rain.y[i], Z = camZ + rain.z[i];
      rainPos[i * 6] = X; rainPos[i * 6 + 1] = Y; rainPos[i * 6 + 2] = Z;
      rainPos[i * 6 + 3] = X - windX * 0.07 * L - (opts.steer || 0) * L * 0.12; rainPos[i * 6 + 4] = Y + L; rainPos[i * 6 + 5] = Z + tiltZ * L * 0.42;
    }
    rainGeo.attributes.position.needsUpdate = true;
    rainMat.opacity = (0.55 + (slip || 0) * 0.25) * (1 - (tunnelAmt || 0) * 0.9);
    // sky flash
    W.flash = Math.max((flash || 0), W.flash * Math.exp(-dt * 1.6));
    skyMat.uniforms.uFlash.value = W.flash; skyMat.uniforms.uZone.value = zone;
    sky.position.set(camX * 0.85, camY * 0.35, camZ);
  };
  function rrSeed(i) { return ((i * 1013904223) % 1000) / 1000; }

  W.zone = zoneAt;
  W.abyss = abyss;
  W.searchMat = searchMat;
  return W;
}
