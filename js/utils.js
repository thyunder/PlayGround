// NIGHTLINE: KOWLOON — shared math, road geometry, palette
export const TAU = Math.PI * 2;
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const mod = (a, n) => ((a % n) + n) % n;
export const damp = (cur, target, lambda, dt) => cur + (target - cur) * (1 - Math.exp(-lambda * dt));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hash1(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123; return s - Math.floor(s); }

// ── Road / world curvature. All distances d are absolute metres along the route.
export function bend(d) {
  return 32.0 * Math.sin(d * 0.0026) + 14.0 * Math.sin(d * 0.0061 + 1.3) + 4.0 * Math.sin(d * 0.011 + 0.5);
}
export function dBend(d) {
  return 32.0 * 0.0026 * Math.cos(d * 0.0026) + 14.0 * 0.0061 * Math.cos(d * 0.0061 + 1.3) + 4.0 * 0.011 * Math.cos(d * 0.011 + 0.5);
}
export function hill(d) {
  return 2.6 * Math.sin(d * 0.004 + 0.6) + 1.4 * Math.sin(d * 0.0093 + 1.9);
}
export function roadYaw(d) { return -Math.atan(dBend(d)); }

export const ROAD = {
  halfW: 8.2,
  laneW: 3.6,
  lanes: [-5.4, -1.8, 1.8, 5.4],
  steerLimit: 6.65,
  chunkLen: 60,
  viewChunks: 12,
  chunkStart: -30,
  texLen: 24,
  zoneLen: 600,
  cycle: 1800,
  fogNear: 75,
  fogFar: 690,
};
export function zoneAt(d) {
  const dd = mod(d, ROAD.cycle);
  return dd < ROAD.zoneLen ? 0 : dd < ROAD.zoneLen * 2 ? 1 : 2;
}
export const ZONE_NAMES = ['LOWER NEON CANYON', 'VIADUCT', 'MEGASTUCTURE TUNNEL'];

// GLSL copies used by road / barrier vertex shaders
export const GLSL_CURVE = /* glsl */`
float bendJW(float d){
  return 32.0 * sin(d * 0.0026) + 14.0 * sin(d * 0.0061 + 1.3) + 4.0 * sin(d * 0.011 + 0.5);
}
float hillJW(float d){
  return 2.6 * sin(d * 0.004 + 0.6) + 1.4 * sin(d * 0.0093 + 1.9);
}
`;

export const COLORS = {
  ink: '#05070e',
  deep: '#080d16',
  slate: '#0d1624',
  crimson: '#ff1c3a',
  gold: '#ffa822',
  amber: '#ff8a1e',
  cyan: '#00e5ff',
  white: '#c8e6ff',
  magenta: '#e60099',
  warmWhite: '#fff0d2',
  sodium: '#ffb24a',
};

export function hexToRgb(hex) {
  if (Array.isArray(hex)) return hex;
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}
export function hexToLinear(hex) {
  const [r, g, b] = hexToRgb(hex).map(c => c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return [r, g, b];
}

export function canvas2d(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  return [c, x];
}

export function rr(ctx, x, y, w, h, r) {
  const q = Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2);
  ctx.beginPath();
  ctx.moveTo(x + q, y); ctx.lineTo(x + w - q, y); ctx.quadraticCurveTo(x + w, y, x + w, y + q);
  ctx.lineTo(x + w, y + h - q); ctx.quadraticCurveTo(x + w, y + h, x + w - q, y + h);
  ctx.lineTo(x + q, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - q);
  ctx.lineTo(x, y + q); ctx.quadraticCurveTo(x, y, x + q, y);
  ctx.closePath();
}

export const CJK_FONT = '"WenQuanYi Zen Hei","Noto Sans CJK TC","Noto Sans CJK SC","PingFang TC","PingFang SC","Microsoft JhengHei","Microsoft YaHei",sans-serif';
export const SANS_FONT = '"Helvetica Neue","Avenir Next","Segoe UI","Arial Narrow",Arial,sans-serif';
export const MONO_FONT = 'ui-monospace,"SFMono-Regular",Menlo,Consolas,monospace';
