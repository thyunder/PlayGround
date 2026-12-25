// Additive glow point clouds, drifting mist and sparks.
import * as THREE from '../vendor/three.module.min.js';
import { bend, hill, hexToRgb, clamp } from './utils.js';

const GLOW_VERT = /* glsl */`
attribute vec3 aColor;
attribute float aSize;
attribute float aKind;
attribute float aPhase;
uniform float uTime;
uniform float uViewH;
uniform float uSignal;
uniform float uGain;
varying vec3 vColor;
varying float vAlpha;
float hash(float n){ return fract(sin(n * 91.345) * 47453.123); }
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(0.6, -mv.z);
  float a = 1.0;
  float k = aKind;
  if (k > 0.5 && k < 1.5) {            // pulsing roof/ad panel
    a = 0.82 + 0.18 * sin(uTime * 2.2 + aPhase);
  } else if (k > 1.5 && k < 2.5) {     // double-flash aviation beacon
    float t = fract(uTime * 0.72 + aPhase);
    a = smoothstep(0.0, 0.05, t) * (1.0 - smoothstep(0.10, 0.20, t)) + 0.8 * smoothstep(0.24, 0.29, t) * (1.0 - smoothstep(0.34, 0.45, t));
    a = max(a, 0.05);
  } else if (k > 2.5 && k < 3.5) {     // left indicator
    float t = fract(uTime * 2.7 + aPhase);
    a = uSignal < -0.5 ? smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.42, 0.55, t)) : 0.0;
  } else if (k > 3.5 && k < 4.5) {     // right indicator
    float t = fract(uTime * 2.7 + aPhase);
    a = uSignal > 0.5 ? smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.42, 0.55, t)) : 0.0;
  } else if (k > 4.5 && k < 5.5) {     // lazy neon flicker
    float t = uTime * 16.0 + aPhase * 31.0;
    a = 0.80 + 0.20 * sin(t) * sin(t * 0.371 + 1.7);
    float drop = step(0.972, hash(floor(uTime * 9.0 + aPhase * 21.0)));
    a *= mix(1.0, 0.32, drop * step(0.4, hash(floor(uTime * 4.0) + aPhase)));
  }
  vAlpha = a * uGain;
  vColor = aColor;
  gl_PointSize = clamp(aSize * uViewH / dist, 0.0, 420.0);
  gl_Position = projectionMatrix * mv;
}`;
const GLOW_FRAG = /* glsl */`
uniform sampler2D uMap;
uniform float uSoft;
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec2 p = gl_PointCoord - 0.5;
  float d = length(p) * 2.0;
  float tex = texture2D(uMap, gl_PointCoord).a;
  float halo = pow(max(0.0, 1.0 - d), uSoft);
  float core = exp(-d * d * 22.0);
  float a = tex * (0.55 + core * 0.9);
  if (a * vAlpha < 0.003) discard;
  gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
}`;

/**
 * entries: [{p:[x,y,z], c:'#ff1c3a'| [r,g,b], s:worldSize, k:kind, ph:phase}]
 */
export function createGlowPoints(entries, texture, shared, { gain = 1, signal = 0, soft = 2.0, renderOrder = 2 } = {}) {
  const n = entries.length;
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), kind = new Float32Array(n), phase = new Float32Array(n);
  entries.forEach((e, i) => {
    pos.set(e.p, i * 3);
    const c = Array.isArray(e.c) ? e.c : hexToRgb(e.c);
    col.set(c, i * 3);
    size[i] = e.s; kind[i] = e.k || 0; phase[i] = e.ph ?? (i * 0.137);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1));
  g.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: shared.uTime, uViewH: shared.uViewH, uMap: { value: texture },
      uSignal: { value: signal }, uGain: { value: gain }, uSoft: { value: soft },
    },
    vertexShader: GLOW_VERT, fragmentShader: GLOW_FRAG,
    transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false; pts.renderOrder = renderOrder;
  pts.userData.glowMat = mat;
  return pts;
}

const MIST_VERT = /* glsl */`
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float uViewH;
varying vec3 vColor;
varying float vAlpha;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(0.8, -mv.z);
  vColor = aColor; vAlpha = aAlpha;
  gl_PointSize = clamp(aSize * uViewH / dist, 0.0, 360.0);
  gl_Position = projectionMatrix * mv;
}`;
const MIST_FRAG = /* glsl */`
uniform sampler2D uMap;
varying vec3 vColor;
varying float vAlpha;
void main(){
  float a = texture2D(uMap, gl_PointCoord).a;
  if (a * vAlpha < 0.002) discard;
  gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
}`;

export class MistSystem {
  constructor(scene, texture, shared, max = 150) {
    this.max = max; this.cursor = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.p = [];
    for (let i = 0; i < max; i++) this.p.push({ alive: false, d: 0, lat: 0, y: 0, vd: 0, vlat: 0, vy: 0, age: 0, life: 1, s0: 1, s1: 3, color: [0.5, 0.6, 0.7], a: 0.3 });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uViewH: shared.uViewH, uMap: { value: texture } },
      vertexShader: MIST_VERT, fragmentShader: MIST_FRAG,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false; this.points.renderOrder = 4;
    scene.add(this.points);
    this.geom = g;
  }
  spawn(o) {
    const p = this.p[this.cursor]; this.cursor = (this.cursor + 1) % this.max;
    p.alive = true; p.d = o.d; p.lat = o.lat; p.y = o.y; p.vd = o.vd ?? 0; p.vlat = o.vlat ?? 0; p.vy = o.vy ?? 0.8;
    p.age = 0; p.life = o.life ?? 1.6; p.s0 = o.s0 ?? 1.2; p.s1 = o.s1 ?? 5; p.color = o.color || [0.45, 0.56, 0.68]; p.a = o.a ?? 0.22;
  }
  update(dt, travel) {
    const { p, pos, col, size, alpha, max } = this;
    for (let i = 0; i < max; i++) {
      const q = p[i];
      if (!q.alive) { alpha[i] = 0; continue; }
      q.age += dt;
      const t = q.age / q.life;
      if (t >= 1) { q.alive = false; alpha[i] = 0; continue; }
      q.d += q.vd * dt; q.lat += q.vlat * dt; q.y += q.vy * dt;
      q.vd *= (1 - 0.45 * dt); q.vlat *= (1 - 0.6 * dt);
      const s = q.d - travel;
      pos[i * 3] = bend(q.d) - bend(travel) + q.lat;
      pos[i * 3 + 1] = hill(q.d) - hill(travel) + q.y;
      pos[i * 3 + 2] = -s;
      col[i * 3] = q.color[0]; col[i * 3 + 1] = q.color[1]; col[i * 3 + 2] = q.color[2];
      size[i] = q.s0 + (q.s1 - q.s0) * Math.pow(t, 0.65);
      const env = Math.pow(Math.sin(Math.PI * t), 0.7);
      alpha[i] = q.a * env * (s > -20 && s < 850 ? 1 : 0);
    }
    this.geom.attributes.position.needsUpdate = true;
    this.geom.attributes.aColor.needsUpdate = true;
    this.geom.attributes.aSize.needsUpdate = true;
    this.geom.attributes.aAlpha.needsUpdate = true;
  }
}

const SPARK_VERT = /* glsl */`
attribute vec3 aColor;
attribute float aSize;
attribute float aAlpha;
uniform float uViewH;
varying vec3 vColor; varying float vAlpha;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float dist = max(0.5, -mv.z);
  vColor = aColor; vAlpha = aAlpha;
  gl_PointSize = clamp(aSize * uViewH / dist, 1.0, 34.0);
  gl_Position = projectionMatrix * mv;
}`;
const SPARK_FRAG = /* glsl */`
varying vec3 vColor; varying float vAlpha;
void main(){
  float d = length(gl_PointCoord - 0.5) * 2.0;
  float a = pow(max(0.0, 1.0 - d), 1.6);
  gl_FragColor = vec4(vColor * a * vAlpha * 1.8, 1.0);
}`;

export class SparkSystem {
  constructor(scene, shared, max = 150) {
    this.max = max; this.cursor = 0;
    this.pos = new Float32Array(max * 3); this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max); this.alpha = new Float32Array(max);
    this.p = []; for (let i = 0; i < max; i++) this.p.push({ alive: false });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aColor', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      uniforms: { uViewH: shared.uViewH }, vertexShader: SPARK_VERT, fragmentShader: SPARK_FRAG,
      transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(g, mat); this.points.frustumCulled = false; this.points.renderOrder = 5;
    scene.add(this.points); this.geom = g;
  }
  burst(d, lat, y, count, power = 6, dir = 0, baseVd = 0) {
    for (let i = 0; i < count; i++) {
      const q = this.p[this.cursor]; this.cursor = (this.cursor + 1) % this.max;
      q.alive = true; q.d = d + (Math.random() - 0.5) * 1.4; q.lat = lat + (Math.random() - 0.5) * 0.25; q.y = y + Math.random() * 0.35;
      q.vd = baseVd - 0.5 + Math.random() * power * (Math.random() < 0.2 ? -0.8 : 0.35);
      q.vlat = (Math.random() - 0.5) * power + dir * power * 0.35;
      q.vy = 0.8 + Math.random() * power * 0.75;
      q.age = 0; q.life = 0.25 + Math.random() * 0.55; q.size = 0.06 + Math.random() * 0.13;
      const w = Math.random() < 0.25;
      q.color = [1.0, w ? 0.9 : 0.48 + Math.random() * 0.3, w ? 0.7 : 0.1];
    }
  }
  update(dt, travel, gravity = 9.5) {
    const { p, pos, col, size, alpha, max } = this;
    for (let i = 0; i < max; i++) {
      const q = p[i];
      if (!q.alive) { alpha[i] = 0; continue; }
      q.age += dt; const t = q.age / q.life;
      if (t >= 1) { q.alive = false; alpha[i] = 0; continue; }
      q.vy -= gravity * dt; q.d += q.vd * dt; q.lat += q.vlat * dt; q.y += q.vy * dt;
      if (q.y < 0.03) { q.y = 0.03; q.vy = Math.abs(q.vy) * 0.35; q.vlat *= 0.55; q.vd *= 0.6; }
      const s = q.d - travel;
      pos[i * 3] = bend(q.d) - bend(travel) + q.lat;
      pos[i * 3 + 1] = hill(q.d) - hill(travel) + q.y;
      pos[i * 3 + 2] = -s;
      col.set(q.color, i * 3);
      size[i] = q.size; alpha[i] = (1 - t) * (1 - t * 0.3);
    }
    this.geom.attributes.position.needsUpdate = true;
    this.geom.attributes.aColor.needsUpdate = true;
    this.geom.attributes.aSize.needsUpdate = true;
    this.geom.attributes.aAlpha.needsUpdate = true;
  }
}
