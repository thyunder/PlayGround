// NIGHTLINE: KOWLOON — every surface, sign, vehicle panel and glow is painted here at runtime.
import * as THREE from '../vendor/three.module.min.js';
import { canvas2d, rr, mulberry32, CJK_FONT, SANS_FONT, MONO_FONT, COLORS, ROAD } from './utils.js';

function tex(canvas, { repeat = null, srgb = true, clamp = false } = {}) {
  const t = new THREE.CanvasTexture(canvas);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = clamp ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// ── Soft light sprites ───────────────────────────────────────────────────────
function makeGlow() {
  const [c, x] = canvas2d(128, 128);
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.12, 'rgba(255,255,255,.92)');
  g.addColorStop(0.3, 'rgba(255,255,255,.42)');
  g.addColorStop(0.6, 'rgba(255,255,255,.11)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return tex(c, { clamp: true });
}
function makeMistTex() {
  const [c, x] = canvas2d(128, 128);
  const r = mulberry32(404);
  for (let i = 0; i < 16; i++) {
    const px = 30 + r() * 68, py = 30 + r() * 68, rad = 16 + r() * 26;
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    g.addColorStop(0, 'rgba(255,255,255,.2)'); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  }
  return tex(c, { clamp: true });
}
function makeStreak() {
  // horizontal reflection smear: narrow centre, ragged ends
  const [c, x] = canvas2d(64, 256);
  const r = mulberry32(88);
  for (let y = 0; y < 256; y++) {
    const v = y / 255;
    const env = Math.pow(Math.sin(v * Math.PI), 0.7);
    for (let i = 0; i < 7; i++) {
      const off = (r() - 0.5) * 26 * env;
      const w = 2 + r() * 5;
      const a = env * (0.25 + r() * 0.6) * 0.22;
      const g = x.createLinearGradient(32 - w + off, 0, 32 + w + off, 0);
      g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${a})`); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, y, 64, 1);
    }
  }
  return tex(c, { clamp: true });
}
function makeRearReflect() {
  // road smear behind a vehicle: two hot columns near vehicle fading with distance
  const [c, x] = canvas2d(128, 256);
  const r = mulberry32(501);
  for (let y = 0; y < 256; y++) {
    const near = 1 - y / 255; // top = near vehicle
    const env = Math.pow(near, 1.55) * (0.78 + 0.22 * Math.sin(y * 0.9 + Math.sin(y * 0.11) * 3));
    for (const cx of [34, 94]) {
      const w = 10 + near * 24;
      for (let k = 0; k < 5; k++) {
        const off = (r() - 0.5) * 16 * near;
        const g = x.createLinearGradient(cx - w + off, 0, cx + w + off, 0);
        const col = k === 0 ? '255,225,205' : '255,255,255';
        g.addColorStop(0, 'rgba(255,255,255,0)');
        g.addColorStop(0.5, `rgba(${col},${0.12 * env})`);
        g.addColorStop(1, 'rgba(255,255,255,0)');
        x.fillStyle = g; x.fillRect(0, y, 128, 1);
      }
    }
    // broad wet wash
    const g2 = x.createLinearGradient(0, 0, 128, 0);
    const a = 0.055 * env + 0.02 * env * Math.sin(y * 0.33);
    g2.addColorStop(0, 'rgba(255,255,255,0)'); g2.addColorStop(0.5, `rgba(255,255,255,${Math.max(0, a)})`); g2.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g2; x.fillRect(0, y, 128, 1);
  }
  return tex(c, { clamp: true });
}
function makeHeadWash() {
  const [c, x] = canvas2d(128, 256);
  for (let y = 0; y < 256; y++) {
    const near = 1 - y / 255;
    const env = Math.pow(near, 0.9) * (0.72 + 0.28 * Math.sin(y * 0.21));
    const w = 16 + near * 46;
    const g = x.createLinearGradient(64 - w, 0, 64 + w, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${0.24 * env})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, y, 128, 1);
  }
  return tex(c, { clamp: true });
}
function makeBeam() {
  const [c, x] = canvas2d(128, 256);
  for (let y = 0; y < 256; y++) {
    const t = y / 255; // 0 near source, 1 far
    const env = Math.pow(1 - t, 1.7) * 0.6;
    const half = 14 + t * 52;
    const g = x.createLinearGradient(64 - half, 0, 64 + half, 0);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, `rgba(255,255,255,${env})`); g.addColorStop(1, 'rgba(255,255,255,0)');
    x.fillStyle = g; x.fillRect(0, y, 128, 1);
  }
  return tex(c, { clamp: true });
}

// ── Wet asphalt with crisp lane paint ────────────────────────────────────────
function makeAsphalt() {
  const S = 1024;
  const [c, x] = canvas2d(S, S);
  const r = mulberry32(1337);
  x.fillStyle = '#0b0f16'; x.fillRect(0, 0, S, S);
  // large tonal blotches / old patches / puddles
  for (let i = 0; i < 70; i++) {
    const px = r() * S, py = r() * S, rad = 30 + r() * 150;
    const g = x.createRadialGradient(px, py, 0, px, py, rad);
    const cool = r() > 0.5;
    const hi = r() > 0.55;
    g.addColorStop(0, cool ? `rgba(36,54,74,${hi ? 0.26 : 0.11})` : `rgba(2,4,8,${hi ? 0.5 : 0.25})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.beginPath(); x.ellipse(px, py, rad, rad * (0.35 + r() * 0.9), r() * 3, 0, Math.PI * 2); x.fill();
  }
  // tyre-polished bands along lane centres
  const cxToU = cx => (cx + ROAD.halfW) / (ROAD.halfW * 2) * S;
  for (const lane of ROAD.lanes) {
    for (const off of [-0.78, 0.78]) {
      const u = cxToU(lane + off);
      const g = x.createLinearGradient(u - 26, 0, u + 26, 0);
      g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(0.5, 'rgba(1,3,6,.34)'); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.fillRect(u - 26, 0, 52, S);
    }
  }
  // aggregate speckle
  for (let i = 0; i < 22000; i++) {
    const px = r() * S, py = r() * S, s = 0.5 + r() * 1.6;
    x.fillStyle = r() > 0.55 ? `rgba(150,175,200,${0.025 + r() * 0.085})` : `rgba(0,0,0,${0.1 + r() * 0.3})`;
    x.fillRect(px, py, s, s);
  }
  // fine tar cracks
  x.strokeStyle = 'rgba(1,2,4,.55)'; x.lineWidth = 1.2;
  for (let i = 0; i < 9; i++) {
    let px = r() * S, py = r() * S; x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 7; k++) { px += (r() - 0.5) * 42; py += 12 + r() * 22; x.lineTo(px, py); }
    x.stroke();
  }
  // tar seam repair strips
  x.strokeStyle = 'rgba(2,4,7,.8)'; x.lineWidth = 5;
  for (let i = 0; i < 3; i++) { const py = r() * S; x.beginPath(); x.moveTo(0, py); x.bezierCurveTo(S * .3, py + 6, S * .6, py - 8, S, py + 2); x.stroke(); }
  // wet sheen streaks (long in z)
  for (let i = 0; i < 26; i++) {
    const px = r() * S, py = r() * S, w = 8 + r() * 42;
    const g = x.createLinearGradient(px - w, 0, px + w, 0);
    g.addColorStop(0, 'rgba(70,110,145,0)'); g.addColorStop(0.5, `rgba(80,125,165,${0.035 + r() * 0.055})`); g.addColorStop(1, 'rgba(70,110,145,0)');
    x.fillStyle = g; x.fillRect(px - w, 0, w * 2, S);
  }
  // lane paint
  const paint = (cx, w, color, alpha) => {
    const u = cxToU(cx); const pw = w / (ROAD.halfW * 2) * S;
    x.fillStyle = color; x.globalAlpha = alpha; x.fillRect(u - pw / 2, 0, pw, S); x.globalAlpha = 1;
  };
  // edges
  paint(-7.2, 0.17, '#d9d5c4', 0.86); paint(7.2, 0.17, '#d9d5c4', 0.86);
  paint(-7.42, 0.06, '#b98a2a', 0.4); paint(7.42, 0.06, '#b98a2a', 0.4);
  // dashed dividers, two dashes per tile (5 m on, 7 m off)
  for (const cx of [-3.6, 0, 3.6]) {
    const u = cxToU(cx); const pw = 0.16 / (ROAD.halfW * 2) * S;
    x.fillStyle = '#d7d4c6'; x.globalAlpha = 0.84;
    for (const y0 of [0, 512]) {
      // slightly worn irregular dash edge
      for (let y = y0 + 12; y < y0 + 225; y += 4) {
        x.globalAlpha = 0.62 + r() * 0.28;
        x.fillRect(u - pw / 2 + (r() - 0.5) * 0.8, y, pw, 4.5);
      }
    }
    x.globalAlpha = 1;
  }
  // tire wear scuffs over paint
  x.globalCompositeOperation = 'destination-over';
  x.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 90; i++) {
    x.fillStyle = `rgba(7,10,15,${0.12 + r() * 0.22})`;
    x.fillRect(r() * S, r() * S, 3 + r() * 22, 8 + r() * 46);
  }
  // road studs (cat eyes) at divider positions, 0, 6, 12, 18 m
  for (const cx of [-7.2, -3.6, 0, 3.6, 7.2]) {
    for (let k = 0; k < 4; k++) {
      const u = cxToU(cx), v = k * 256 + 128;
      const g = x.createRadialGradient(u, v, 0, u, v, 11);
      g.addColorStop(0, 'rgba(255,225,170,.95)'); g.addColorStop(0.3, 'rgba(255,170,70,.5)'); g.addColorStop(1, 'rgba(255,150,40,0)');
      x.fillStyle = g; x.beginPath(); x.arc(u, v, 12, 0, 7); x.fill();
    }
  }
  return tex(c);
}

// ── Barrier / guardrail ──────────────────────────────────────────────────────
function makeBarrier() {
  const [c, x] = canvas2d(512, 96);
  const r = mulberry32(21);
  const g = x.createLinearGradient(0, 0, 0, 96);
  g.addColorStop(0, '#343b46'); g.addColorStop(0.18, '#1d232c'); g.addColorStop(0.75, '#10151d'); g.addColorStop(1, '#070a0f');
  x.fillStyle = g; x.fillRect(0, 0, 512, 96);
  for (let i = 0; i < 500; i++) { x.fillStyle = `rgba(${r() > .5 ? '160,175,190' : '0,0,0'},${r() * .11})`; x.fillRect(r() * 512, r() * 96, 2 + r() * 12, 1 + r() * 3); }
  // rain streaks
  for (let i = 0; i < 24; i++) { const px = r() * 512; const gg = x.createLinearGradient(0, 0, 0, 96); gg.addColorStop(0, 'rgba(3,5,8,.55)'); gg.addColorStop(1, 'rgba(3,5,8,0)'); x.fillStyle = gg; x.fillRect(px, 0, 2 + r() * 5, 30 + r() * 66); }
  // concrete panel seams
  x.fillStyle = 'rgba(3,5,8,.85)'; x.fillRect(0, 0, 4, 96); x.fillRect(254, 0, 4, 96); x.fillRect(508, 0, 4, 96);
  x.fillStyle = 'rgba(190,205,220,.12)'; x.fillRect(4, 0, 2, 96); x.fillRect(258, 0, 2, 96);
  // reflective red/amber markers and hazard plates
  for (let k = 0; k < 2; k++) {
    const bx = 56 + k * 256;
    x.fillStyle = '#ffb22e'; rr(x, bx, 22, 58, 28, 5); x.fill();
    x.fillStyle = 'rgba(255,235,180,.85)'; for (let s = 0; s < 4; s++) x.fillRect(bx + 6 + s * 13, 28, 6, 16);
    x.shadowColor = '#ffa822'; x.shadowBlur = 16; x.fillStyle = 'rgba(255,180,60,.45)'; x.fillRect(bx + 4, 26, 50, 20); x.shadowBlur = 0;
    // small white chevrons
    x.strokeStyle = 'rgba(220,232,245,.6)'; x.lineWidth = 3;
    for (let s = 0; s < 2; s++) { x.beginPath(); x.moveTo(bx + 84 + s * 16, 30); x.lineTo(bx + 94 + s * 16, 41); x.lineTo(bx + 84 + s * 16, 52); x.stroke(); }
  }
  return tex(c, { repeat: [1, 1] });
}

// ── Skyscraper window facades ────────────────────────────────────────────────
function makeFacade(seed, palette) {
  const W = 512, H = 1024;
  const [c, x] = canvas2d(W, H);
  const r = mulberry32(seed);
  const cols = 12, rows = 22, cw = W / cols, ch = H / rows;
  // concrete base
  x.fillStyle = palette.base; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 900; i++) {
    x.fillStyle = `rgba(${r() > .5 ? '120,140,160' : '0,0,0'},${r() * .09})`;
    x.fillRect(r() * W, r() * H, 2 + r() * 20, 2 + r() * 44);
  }
  // grime streaks
  for (let i = 0; i < 70; i++) {
    const px = r() * W, w = 2 + r() * 9, py = r() * H, len = 40 + r() * 260;
    const g = x.createLinearGradient(0, py, 0, py + len);
    g.addColorStop(0, 'rgba(0,0,0,.34)'); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.fillStyle = g; x.fillRect(px, py, w, len);
  }
  // structural columns & floor bands
  x.fillStyle = palette.column;
  for (let cc = 0; cc <= cols; cc++) x.fillRect(cc * cw - 2.5, 0, 5, H);
  for (let rw = 0; rw <= rows; rw++) { x.fillStyle = 'rgba(0,0,0,.5)'; x.fillRect(0, rw * ch - 4, W, 5); x.fillStyle = 'rgba(180,205,230,.07)'; x.fillRect(0, rw * ch + 1, W, 1); }

  const warmCols = ['#ffb451', '#ffc06a', '#ff9c3a', '#ffd08a', '#ffa04b'];
  const coolCols = ['#b9dcff', '#8ec9ff', '#d6ecff', '#79b8e8'];
  // some whole office floors lit cool, some warm residential floors
  const floorMood = [];
  for (let rw = 0; rw < rows; rw++) {
    const q = r();
    floorMood.push(q < 0.12 ? 'office' : q < 0.2 ? 'party' : q < 0.27 ? 'dark' : 'mixed');
  }
  for (let rw = 0; rw < rows; rw++) {
    const mood = floorMood[rw];
    for (let cc = 0; cc < cols; cc++) {
      const wx = cc * cw + 6, wy = rw * ch + 7, ww = cw - 12, wh = ch - 13;
      // frame shadow
      x.fillStyle = 'rgba(0,0,0,.7)'; x.fillRect(wx - 2, wy - 2, ww + 4, wh + 4);
      let lit = r() < 0.36, kind = r() < 0.58 ? 'warm' : 'cool';
      if (mood === 'office') { lit = r() < 0.84; kind = 'cool'; }
      if (mood === 'party') { lit = r() < 0.92; kind = r() < 0.3 ? 'red' : 'warm'; }
      if (mood === 'dark') lit = r() < 0.06;
      if (lit) {
        const palette2 = kind === 'warm' ? warmCols : kind === 'cool' ? coolCols : ['#ff4a48', '#ff6a52', '#e83b52'];
        const col = palette2[Math.floor(r() * palette2.length)];
        const bright = 0.52 + r() * 0.48;
        const g = x.createLinearGradient(wx, wy, wx + ww * (r() > .5 ? 0.3 : 0.9), wy + wh);
        g.addColorStop(0, col); g.addColorStop(0.55, col); g.addColorStop(1, '#20140c');
        x.globalAlpha = bright; x.fillStyle = g; x.fillRect(wx, wy, ww, wh); x.globalAlpha = 1;
        // interior layers
        if (r() < 0.5) { // blinds
          x.fillStyle = 'rgba(6,10,16,.42)';
          const bh = 3 + Math.floor(r() * 12);
          for (let b = 0; b < bh; b++) x.fillRect(wx, wy + b * 3.2, ww, 1.4);
        }
        if (r() < 0.36) { // furniture / figure silhouette
          x.fillStyle = 'rgba(5,8,12,.62)';
          const sw = 5 + r() * 9, sh = 8 + r() * 14;
          x.fillRect(wx + r() * (ww - sw), wy + wh - sh, sw, sh);
          if (r() < 0.4) { x.beginPath(); x.arc(wx + 4 + r() * (ww - 8), wy + wh - sh - 4, 3.2, 0, 7); x.fill(); }
        }
        if (r() < 0.3) { // curtain / interior wall
          x.fillStyle = 'rgba(10,14,20,.36)';
          const cwid = 5 + r() * (ww * 0.4);
          x.fillRect(r() > .5 ? wx : wx + ww - cwid, wy, cwid, wh);
        }
        if (r() < 0.22) { // ceiling light strip
          x.fillStyle = 'rgba(255,255,245,.8)'; x.fillRect(wx + 3, wy + 2, ww - 6, 1.6);
        }
      } else {
        const g = x.createLinearGradient(wx, wy, wx + ww, wy + wh);
        g.addColorStop(0, '#0f1722'); g.addColorStop(0.5, '#070b12'); g.addColorStop(1, '#111c2a');
        x.fillStyle = g; x.fillRect(wx, wy, ww, wh);
        if (r() < 0.35) { x.strokeStyle = 'rgba(110,150,190,.13)'; x.lineWidth = 1; x.beginPath(); x.moveTo(wx + ww * .15, wy + wh); x.lineTo(wx + ww * .5, wy); x.stroke(); }
      }
      // mullion
      x.fillStyle = 'rgba(4,7,11,.82)'; x.fillRect(wx + ww * .5 - 1, wy, 2, wh);
      x.fillStyle = 'rgba(200,220,240,.07)'; x.fillRect(wx + ww * .5 + 1, wy, 1, wh);
      // AC unit under some windows
      if (r() < 0.24) {
        x.fillStyle = '#1d242d'; x.fillRect(wx + 4 + r() * (ww - 20), wy + wh + 1, 14, 7);
        x.fillStyle = '#3f4b58'; x.fillRect(wx + 6, wy + wh + 2, 6, 4);
      }
      // sill highlight
      x.fillStyle = 'rgba(170,190,210,.12)'; x.fillRect(wx - 3, wy + wh + 1, ww + 6, 1.4);
    }
  }
  // rooftop grime fade
  const topFade = x.createLinearGradient(0, 0, 0, 90);
  topFade.addColorStop(0, 'rgba(2,4,8,.7)'); topFade.addColorStop(1, 'rgba(2,4,8,0)');
  x.fillStyle = topFade; x.fillRect(0, 0, W, 90);
  return tex(c);
}

// ── Vertical Hanzi neon signs ────────────────────────────────────────────────
const SIGN_DEFS = [
  { chars: ['龍'], color: '#ff1c3a', latin: 'DRAGON', bg: '#16060a' },
  { chars: ['夜'], color: '#00e5ff', latin: 'NIGHT', bg: '#04121a' },
  { chars: ['電'], color: '#ffa822', latin: 'ELECTRIC', bg: '#160e04' },
  { chars: ['光'], color: '#ffd9a0', latin: 'LIGHT', bg: '#14100a' },
  { chars: ['城'], color: '#ff2e4c', latin: 'CITY', bg: '#150609' },
  { chars: ['夢'], color: '#ff4cb0', latin: 'DREAM', bg: '#150512' },
  { chars: ['港'], color: '#ffb338', latin: 'HARBOUR', bg: '#150e04' },
  { chars: ['道'], color: '#38e8ff', latin: 'WAY', bg: '#04141b' },
  { chars: ['九', '龍'], color: '#ff1c3a', latin: 'KOWLOON', bg: '#160609' },
  { chars: ['不', '夜'], color: '#ffa822', latin: 'NO SLEEP', bg: '#160f05' },
  { chars: ['香', '港'], color: '#00e5ff', latin: 'HONG KONG', bg: '#04131a' },
  { chars: ['霓', '虹'], color: '#ff3bb4', latin: 'NEON', bg: '#160713' },
];
function makeSign(def, seed) {
  const W = 192, H = 768;
  const [c, x] = canvas2d(W, H);
  const r = mulberry32(seed);
  // dark metal casing
  const g = x.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#05080d'); g.addColorStop(0.5, def.bg); g.addColorStop(1, '#05080d');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // frame
  x.strokeStyle = def.color; x.lineWidth = 5; x.shadowColor = def.color; x.shadowBlur = 22;
  rr(x, 9, 9, W - 18, H - 18, 8); x.stroke();
  x.lineWidth = 1.4; x.shadowBlur = 8; rr(x, 19, 19, W - 38, H - 38, 4); x.stroke();
  x.shadowBlur = 0;
  // characters
  const chars = def.chars, n = chars.length;
  const top = 76, bottom = 84, avail = H - top - bottom;
  const fontPx = n === 1 ? 142 : n === 2 ? 122 : 96;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  for (let i = 0; i < n; i++) {
    const cx = W / 2, cy = top + avail * (i + 0.5) / n - 8;
    x.font = `700 ${fontPx}px ${CJK_FONT}`;
    x.shadowColor = def.color; x.shadowBlur = 36;
    x.lineWidth = 3; x.strokeStyle = def.color; x.globalAlpha = 0.42; x.strokeText(chars[i], cx, cy);
    x.shadowBlur = 24; x.globalAlpha = 1; x.fillStyle = def.color; x.fillText(chars[i], cx, cy);
    x.shadowBlur = 6; x.fillStyle = 'rgba(255,255,255,.72)'; x.save(); x.translate(0, -1.5); x.fillText(chars[i], cx, cy); x.restore();
    x.shadowBlur = 0;
  }
  // small rotated latin caption in the margin
  x.save(); x.translate(24, H / 2); x.rotate(-Math.PI / 2);
  x.font = `600 15px ${MONO_FONT}`; x.fillStyle = def.color; x.globalAlpha = 0.82; x.textAlign = 'center'; x.letterSpacing = '5px';
  x.fillText(def.latin.split('').join(' '), 0, 0); x.restore();
  // decorative ticks
  x.strokeStyle = def.color; x.globalAlpha = 0.55; x.lineWidth = 2;
  for (let k = 0; k < 4; k++) { x.beginPath(); x.moveTo(W - 36, 60 + k * 9); x.lineTo(W - 24, 60 + k * 9); x.stroke(); }
  // scanlines
  x.globalAlpha = 1;
  for (let y = 0; y < H; y += 4) { x.fillStyle = 'rgba(0,0,0,.22)'; x.fillRect(0, y, W, 1.5); }
  // grime / dead pixels
  for (let i = 0; i < 16; i++) { x.fillStyle = `rgba(0,0,0,${0.3 + r() * 0.5})`; x.fillRect(r() * W, r() * H, 2 + r() * 18, 1 + r() * 4); }
  for (let i = 0; i < 5; i++) { x.fillStyle = `rgba(255,255,255,${0.08 + r() * .1})`; x.fillRect(4, r() * H, 3, 20 + r() * 80); }
  return tex(c, { clamp: true });
}

const H_SIGNS = [
  { text: '九龍冰室', latin: 'KOWLOON CAFE', color: '#00e5ff', bg: '#04121a' },
  { text: '夜行拉麵', latin: 'MIDNIGHT RAMEN', color: '#ffa822', bg: '#160e04' },
  { text: '當舖', latin: 'PAWN · EST. 1987', color: '#ff1c3a', bg: '#160609' },
  { text: '電器行', latin: 'ELECTRIC CO.', color: '#ff2e4c', bg: '#150609' },
  { text: '茶餐廳', latin: 'CHA CHAN TENG', color: '#ffd9a0', bg: '#14100a' },
  { text: '夜上海', latin: 'NIGHT LOUNGE', color: '#ff3bb4', bg: '#160713' },
  { text: '大押', latin: 'GOLD & JADE', color: '#ffa822', bg: '#160e04' },
  { text: '海鮮酒家', latin: 'HARBOUR SEAFOOD', color: '#00e5ff', bg: '#04131a' },
];
function makeHSign(def, seed) {
  const W = 512, H = 128;
  const [c, x] = canvas2d(W, H);
  const r = mulberry32(seed);
  const g = x.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#06090e'); g.addColorStop(0.5, def.bg); g.addColorStop(1, '#05070b');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = def.color; x.shadowColor = def.color; x.shadowBlur = 16; x.lineWidth = 4; rr(x, 7, 7, W - 14, H - 14, 7); x.stroke(); x.shadowBlur = 0;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  const n = def.text.length;
  x.font = `700 ${n > 3 ? 65 : 78}px ${CJK_FONT}`;
  x.fillStyle = def.color; x.shadowColor = def.color; x.shadowBlur = 24;
  x.fillText(def.text, W / 2, H * 0.43);
  x.shadowBlur = 8; x.fillStyle = 'rgba(255,255,255,.78)'; x.fillText(def.text, W / 2, H * 0.43 - 1.5); x.shadowBlur = 0;
  x.font = `600 16px ${MONO_FONT}`; x.fillStyle = def.color; x.globalAlpha = 0.88; x.letterSpacing = '5px';
  x.fillText(def.latin, W / 2 + 3, H - 27);
  x.globalAlpha = 1;
  for (let y = 0; y < H; y += 4) { x.fillStyle = 'rgba(0,0,0,.2)'; x.fillRect(0, y, W, 1.4); }
  for (let i = 0; i < 10; i++) { x.fillStyle = `rgba(0,0,0,${0.25 + r() * .4})`; x.fillRect(r() * W, r() * H, 6 + r() * 26, 1 + r() * 3); }
  return tex(c, { clamp: true });
}

// ── Street-level storefronts ─────────────────────────────────────────────────
function makeStorefront(seed, mood) {
  const W = 512, H = 256;
  const [c, x] = canvas2d(W, H);
  const r = mulberry32(seed);
  const cols = mood === 0 ? ['#ffb34e', '#ff8d2e', '#fff0c8', '#ffcc7a'] : mood === 1 ? ['#8fd2ff', '#c6e8ff', '#59b6f0', '#e8f6ff'] : ['#ff4f58', '#ff2f64', '#ffc25c', '#ffe0a8'];
  x.fillStyle = '#070b11'; x.fillRect(0, 0, W, H);
  // fascia sign band
  const fg = x.createLinearGradient(0, 0, W, 0);
  fg.addColorStop(0, '#0a0e15'); fg.addColorStop(0.5, cols[0]); fg.addColorStop(1, '#0a0e15');
  x.fillStyle = 'rgba(6,10,15,.92)'; x.fillRect(0, 0, W, 58);
  const neon = mood === 1 ? '#00e5ff' : mood === 2 ? '#ff1c3a' : '#ffa822';
  x.strokeStyle = neon; x.lineWidth = 2; x.shadowColor = neon; x.shadowBlur = 14; x.strokeRect(8, 7, W - 16, 44); x.shadowBlur = 0;
  x.font = `700 33px ${CJK_FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillStyle = neon; x.shadowColor = neon; x.shadowBlur = 15;
  const names = ['九龍冰室', '金華電器', '夜行麵館', '大華當舖', '海港茶餐廳', '新光藥房'];
  x.fillText(names[Math.floor(r() * names.length)], W / 2, 30);
  x.shadowBlur = 0;
  // glowing shop window panels
  const bays = 5, bw = (W - 24) / bays;
  for (let b = 0; b < bays; b++) {
    const bx = 12 + b * bw + 4, by = 68, ww = bw - 8, wh = H - 86;
    const g = x.createLinearGradient(0, by, 0, by + wh);
    const col = cols[b % cols.length];
    g.addColorStop(0, col); g.addColorStop(0.55, mood === 1 ? '#bfe4ff' : '#ffd58f'); g.addColorStop(1, '#3a2612');
    x.globalAlpha = b === 2 ? 0.8 : 0.95; x.fillStyle = g; x.fillRect(bx, by, ww, wh); x.globalAlpha = 1;
    // interior silhouettes: shelves, heads, hanging lamps
    x.fillStyle = 'rgba(14,10,8,.55)';
    for (let s = 0; s < 3; s++) x.fillRect(bx + 4, by + 38 + s * 34, ww - 8, 5);
    for (let s = 0; s < 8; s++) { x.fillStyle = `rgba(20,12,8,${0.25 + r() * .4})`; x.fillRect(bx + 5 + r() * (ww - 14), by + 26 + s * 18, 5 + r() * 9, 10 + r() * 20); }
    x.fillStyle = 'rgba(8,7,6,.72)';
    if (r() < 0.6) { const hx = bx + 12 + r() * (ww - 24); x.beginPath(); x.arc(hx, by + wh - 56, 9, 0, 7); x.fill(); x.fillRect(hx - 10, by + wh - 48, 20, 48); }
    x.fillStyle = 'rgba(255,246,214,.8)';
    for (let l = 0; l < 2; l++) x.fillRect(bx + 6 + r() * (ww - 24), by + 5, 14, 3);
    // mullions
    x.fillStyle = '#05080c'; x.fillRect(bx - 3, by, 4, wh); x.fillRect(bx + ww - 1, by, 4, wh); x.fillRect(bx, by, ww, 4); x.fillRect(bx, by + 54, ww, 3);
    // glass reflection
    x.fillStyle = 'rgba(200,230,255,.1)'; x.beginPath(); x.moveTo(bx + ww * .15, by + 5); x.lineTo(bx + ww * .45, by + 5); x.lineTo(bx + ww * .2, by + wh); x.lineTo(bx + ww * .05, by + wh); x.fill();
  }
  // pavement plinth
  x.fillStyle = '#0c1118'; x.fillRect(0, H - 18, W, 18);
  x.fillStyle = 'rgba(170,190,210,.12)'; x.fillRect(0, H - 18, W, 2);
  // scanline / rain overlay
  for (let y = 0; y < H; y += 4) { x.fillStyle = 'rgba(0,0,0,.14)'; x.fillRect(0, y, W, 1); }
  for (let i = 0; i < 28; i++) { x.fillStyle = `rgba(0,0,0,${0.1 + r() * .2})`; x.fillRect(r() * W, 0, 1 + r() * 2, H * (0.4 + r() * .6)); }
  return tex(c, { clamp: true });
}

// ── Vehicle liveries & panels ────────────────────────────────────────────────
function makeContainerSide(seed) {
  const W = 1024, H = 256;
  const [c, x] = canvas2d(W, H);
  const r = mulberry32(seed);
  x.fillStyle = '#4d5a66'; x.fillRect(0, 0, W, H);
  // corrugated ribs
  for (let px = 0; px < W; px += 22) {
    const g = x.createLinearGradient(px, 0, px + 22, 0);
    g.addColorStop(0, 'rgba(0,0,0,.36)'); g.addColorStop(0.3, 'rgba(255,255,255,.15)'); g.addColorStop(0.55, 'rgba(255,255,255,.03)'); g.addColorStop(0.8, 'rgba(0,0,0,.3)'); g.addColorStop(1, 'rgba(0,0,0,.36)');
    x.fillStyle = g; x.fillRect(px, 0, 22, H);
  }
  // framing rails
  x.fillStyle = '#1a2029'; x.fillRect(0, 0, W, 16); x.fillRect(0, H - 16, W, 16); x.fillRect(0, 0, 14, H); x.fillRect(W - 14, 0, 14, H);
  x.fillStyle = 'rgba(255,255,255,.12)'; x.fillRect(0, 16, W, 2); x.fillRect(0, H - 18, W, 2);
  // grime & rust
  for (let i = 0; i < 55; i++) { x.fillStyle = `rgba(8,10,14,${0.08 + r() * .22})`; x.fillRect(r() * W, r() * H, 10 + r() * 90, 8 + r() * 60); }
  for (let i = 0; i < 25; i++) { x.fillStyle = `rgba(255,160,80,${0.05 + r() * .12})`; x.beginPath(); x.ellipse(r() * W, H - 20 - r() * 35, 8 + r() * 20, 3 + r() * 6, 0, 0, 7); x.fill(); }
  // painted branding, kept semi-faded
  x.font = `800 92px ${SANS_FONT}`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(232,242,252,.82)';
  x.fillText('NIGHTLINE', W * 0.43, H * 0.43);
  x.font = `700 48px ${CJK_FONT}`; x.fillStyle = 'rgba(255,168,34,.86)'; x.fillText('九龍貨運', W * 0.43, H * 0.7);
  x.strokeStyle = 'rgba(0,229,255,.55)'; x.lineWidth = 3; x.strokeRect(W * 0.86, H * 0.25, 78, 110);
  x.font = `700 24px ${MONO_FONT}`; x.fillStyle = 'rgba(0,229,255,.8)'; x.fillText('NL-09', W * 0.86 + 39, H * 0.25 + 34); x.fillText('44G', W * 0.86 + 39, H * 0.25 + 68);
  // hazard corner stripes
  x.save(); x.beginPath(); x.rect(18, H - 48, 130, 28); x.clip(); x.fillStyle = '#f1b21e'; x.fillRect(18, H - 48, 130, 28); x.fillStyle = '#0a0c10'; for (let i = -2; i < 12; i++) { x.beginPath(); x.moveTo(18 + i * 18, H - 20); x.lineTo(32 + i * 18, H - 48); x.lineTo(44 + i * 18, H - 48); x.lineTo(30 + i * 18, H - 20); x.fill(); } x.restore();
  return tex(c, { clamp: true });
}

function makeCargoPanel() {
  const W = 512, H = 512;
  const [c, x] = canvas2d(W, H);
  x.fillStyle = '#050a10'; x.fillRect(0, 0, W, H);
  x.strokeStyle = '#ffa822'; x.lineWidth = 5; x.shadowColor = '#ffa822'; x.shadowBlur = 15; rr(x, 18, 18, W - 36, H - 36, 12); x.stroke(); x.shadowBlur = 0;
  // top rail lights
  x.fillStyle = '#ff1c3a'; x.shadowColor = '#ff1c3a'; x.shadowBlur = 20;
  for (let i = 0; i < 8; i++) { rr(x, 44 + i * 54, 42, 38, 10, 4); x.fill(); }
  x.shadowBlur = 0;
  x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `700 26px ${MONO_FONT}`; x.fillStyle = '#00e5ff'; x.shadowColor = '#00e5ff'; x.shadowBlur = 12; x.letterSpacing = '8px';
  x.fillText('AUTONOMOUS FREIGHT', W / 2, 100); x.shadowBlur = 0;
  x.font = `800 78px ${SANS_FONT}`; x.fillStyle = '#ffa822'; x.shadowColor = '#ffa822'; x.shadowBlur = 22; x.letterSpacing = '2px';
  x.fillText('NIGHTLINE', W / 2, 182); x.shadowBlur = 0; x.letterSpacing = '0px';
  x.font = `700 74px ${CJK_FONT}`; x.fillStyle = '#ffe6bf'; x.fillText('九龍物流', W / 2, 274);
  x.font = `600 25px ${MONO_FONT}`; x.fillStyle = '#00e5ff'; x.letterSpacing = '5px'; x.fillText('KOWLOON · UNIT 09 · 44G', W / 2, 338); x.letterSpacing = '0px';
  // data bars
  for (let i = 0; i < 9; i++) { const w = 40 + ((i * 73) % 190); x.fillStyle = i % 3 === 0 ? '#ffa822' : '#1d93a8'; x.globalAlpha = 0.85; x.fillRect(150, 366 + i * 8, w, 3); x.globalAlpha = 1; }
  // hazard strip
  x.save(); x.beginPath(); x.rect(18, H - 62, W - 36, 44); x.clip(); x.fillStyle = '#1a1508'; x.fillRect(18, H - 62, W - 36, 44);
  for (let i = -2; i < 24; i++) { x.fillStyle = (i & 1) ? '#ffa822' : '#171307'; x.beginPath(); x.moveTo(18 + i * 26, H - 18); x.lineTo(40 + i * 26, H - 62); x.lineTo(58 + i * 26, H - 62); x.lineTo(36 + i * 26, H - 18); x.fill(); }
  x.restore();
  // scanlines
  for (let y = 0; y < H; y += 4) { x.fillStyle = 'rgba(0,0,0,.18)'; x.fillRect(0, y, W, 1.5); }
  return tex(c, { clamp: true });
}

function makeTaxiSign() {
  const [c, x] = canvas2d(256, 64);
  x.fillStyle = '#0a0c10'; x.fillRect(0, 0, 256, 64);
  const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, '#ffdf9c'); g.addColorStop(.5, '#fff3d6'); g.addColorStop(1, '#ffc66a');
  x.fillStyle = g; rr(x, 5, 6, 246, 52, 8); x.fill();
  x.fillStyle = '#1b0d04'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `800 34px ${SANS_FONT}`; x.fillText('TAXI', 80, 34);
  x.font = `800 36px ${CJK_FONT}`; x.fillText('的士', 183, 33);
  return tex(c, { clamp: true });
}
function makeTaxiSignCyan() {
  const [c, x] = canvas2d(256, 64);
  x.fillStyle = '#040d12'; x.fillRect(0, 0, 256, 64);
  const g = x.createLinearGradient(0, 0, 256, 0); g.addColorStop(0, '#06343f'); g.addColorStop(.5, '#0b5262'); g.addColorStop(1, '#06343f');
  x.fillStyle = g; rr(x, 5, 6, 246, 52, 8); x.fill();
  x.strokeStyle = '#5ff1ff'; x.lineWidth = 2; rr(x, 5, 6, 246, 52, 8); x.stroke();
  x.fillStyle = '#c9f8ff'; x.shadowColor = '#00e5ff'; x.shadowBlur = 10; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.font = `800 32px ${SANS_FONT}`; x.fillText('CAB', 72, 34); x.font = `800 34px ${CJK_FONT}`; x.fillText('夜行的', 166, 33);
  return tex(c, { clamp: true });
}

function makeBusSide() {
  const W = 1024, H = 256;
  const [c, x] = canvas2d(W, H);
  const r = mulberry32(772);
  x.fillStyle = '#0b1d26'; x.fillRect(0, 0, W, H);
  // body lower stripe
  x.fillStyle = '#0f3440'; x.fillRect(0, 172, W, 60);
  x.fillStyle = '#00e5ff'; x.globalAlpha = .8; x.fillRect(0, 168, W, 4); x.globalAlpha = 1;
  // lit window band
  const winY = 40, winH = 116;
  // window background gradient
  const g = x.createLinearGradient(0, winY, 0, winY + winH);
  g.addColorStop(0, '#ffe7ae'); g.addColorStop(0.35, '#c4ecff'); g.addColorStop(1, '#3c6f86');
  x.fillStyle = g; x.fillRect(16, winY, W - 32, winH);
  // bays / mullions
  const bays = 10, bw = (W - 32) / bays;
  for (let b = 0; b < bays; b++) {
    const bx = 16 + b * bw;
    // interior variations
    x.fillStyle = b % 3 === 0 ? 'rgba(255,170,70,.36)' : 'rgba(30,90,120,.3)'; x.fillRect(bx + 3, winY, bw - 6, winH);
    // seated silhouettes
    for (let k = 0; k < 2; k++) {
      if (r() < 0.55) continue;
      const hx = bx + 18 + r() * (bw - 36), base = winY + winH;
      x.fillStyle = 'rgba(7,14,20,.8)';
      x.beginPath(); x.arc(hx, base - 62, 12, 0, 7); x.fill();
      rr(x, hx - 17, base - 52, 34, 52, 10); x.fill();
    }
    // hanging straps
    x.strokeStyle = 'rgba(10,20,28,.55)'; x.lineWidth = 2;
    for (let s = 0; s < 3; s++) { const sx = bx + 16 + s * (bw / 3); x.beginPath(); x.moveTo(sx, winY); x.lineTo(sx, winY + 18); x.stroke(); x.beginPath(); x.arc(sx, winY + 24, 5, 0, 7); x.stroke(); }
    // glass reflection
    x.fillStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.moveTo(bx + 10, winY + 4); x.lineTo(bx + 38, winY + 4); x.lineTo(bx + 18, winY + winH - 6); x.lineTo(bx + 2, winY + winH - 6); x.fill();
    // pillars
    x.fillStyle = '#07131a'; x.fillRect(bx - 3, winY - 4, 6, winH + 8);
  }
  x.fillStyle = '#07131a'; x.fillRect(0, winY - 8, W, 10); x.fillRect(0, winY + winH, W, 8);
  // roof route strip
  x.fillStyle = '#070c11'; x.fillRect(0, 8, W, 26);
  x.font = `700 19px ${CJK_FONT}`; x.fillStyle = '#ffa822'; x.shadowColor = '#ffa822'; x.shadowBlur = 9; x.textBaseline = 'middle';
  x.fillText('N216  九龍城 KOWLOON CITY  ·  CROSS HARBOUR NIGHT SERVICE', 26, 22); x.shadowBlur = 0;
  // lower ad panel
  x.fillStyle = 'rgba(5,12,18,.6)'; x.fillRect(26, 184, 360, 44);
  x.font = `700 24px ${SANS_FONT}`; x.fillStyle = 'rgba(210,240,255,.84)'; x.letterSpacing = '4px'; x.fillText('NIGHTLINE · 24H', 42, 207); x.letterSpacing = '0px';
  x.fillStyle = '#ff1c3a'; x.fillRect(410, 188, 70, 34); x.fillStyle = '#ffd6aa'; x.font = `700 18px ${CJK_FONT}`; x.fillText('夜巴', 422, 206);
  // wheel arches (dark cutouts)
  for (const wx of [150, 760]) { x.fillStyle = '#03060a'; x.beginPath(); x.arc(wx, 236, 46, Math.PI, 0); x.fill(); }
  // grime
  for (let i = 0; i < 40; i++) { x.fillStyle = `rgba(0,0,0,${.1 + r() * .22})`; x.fillRect(r() * W, 150 + r() * 100, 10 + r() * 80, 2 + r() * 16); }
  for (let y = 0; y < H; y += 4) { x.fillStyle = 'rgba(0,0,0,.1)'; x.fillRect(0, y, W, 1); }
  return tex(c, { clamp: true });
}

function makeBusRear() {
  const W = 512, H = 512;
  const [c, x] = canvas2d(W, H);
  x.fillStyle = '#08161d'; x.fillRect(0, 0, W, H);
  // roof & route LED
  x.fillStyle = '#05090d'; x.fillRect(36, 26, W - 72, 74); x.strokeStyle = 'rgba(0,229,255,.4)'; x.lineWidth = 2; x.strokeRect(36, 26, W - 72, 74);
  x.font = `700 42px ${MONO_FONT}`; x.fillStyle = '#ffb648'; x.shadowColor = '#ffa822'; x.shadowBlur = 14; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('N216  九龍城', W / 2, 64); x.shadowBlur = 0;
  // rear window
  const g = x.createLinearGradient(0, 118, 0, 300); g.addColorStop(0, '#1b5269'); g.addColorStop(0.5, '#0e2c3e'); g.addColorStop(1, '#07121b');
  x.fillStyle = '#04090d'; rr(x, 34, 112, W - 68, 196, 20); x.fill(); x.fillStyle = g; rr(x, 42, 120, W - 84, 180, 14); x.fill();
  // interior glow + silhouettes
  x.fillStyle = 'rgba(255,200,120,.18)'; x.fillRect(46, 126, W - 92, 40);
  x.fillStyle = 'rgba(3,7,10,.8)'; for (const hx of [140, 260, 366]) { x.beginPath(); x.arc(hx, 248, 22, 0, 7); x.fill(); x.fillRect(hx - 30, 268, 60, 44); }
  x.fillStyle = 'rgba(200,235,255,.1)'; x.beginPath(); x.moveTo(90, 124); x.lineTo(170, 124); x.lineTo(100, 296); x.lineTo(50, 296); x.fill();
  // lower panel
  x.fillStyle = '#0a222c'; x.fillRect(0, 318, W, H - 318);
  x.fillStyle = '#00e5ff'; x.globalAlpha = .85; x.fillRect(0, 322, W, 4); x.globalAlpha = 1;
  x.font = `700 30px ${SANS_FONT}`; x.fillStyle = 'rgba(205,236,250,.75)'; x.textAlign = 'center'; x.letterSpacing = '10px'; x.fillText('NIGHTLINE', W / 2, 368); x.letterSpacing = '0px';
  x.font = `600 20px ${CJK_FONT}`; x.fillStyle = 'rgba(255,168,34,.85)'; x.fillText('九龍巴士 · 通宵服務', W / 2, 404);
  // hazard bumper
  x.save(); x.beginPath(); x.rect(0, 444, W, 36); x.clip(); x.fillStyle = '#ffa822';
  for (let i = -1; i < 18; i++) { x.fillStyle = i & 1 ? '#ffa822' : '#151107'; x.beginPath(); x.moveTo(i * 34, 480); x.lineTo(i * 34 + 30, 444); x.lineTo(i * 34 + 50, 444); x.lineTo(i * 34 + 20, 480); x.fill(); }
  x.restore();
  // weather
  const r = mulberry32(9); for (let i = 0; i < 30; i++) { x.fillStyle = `rgba(0,0,0,${.1 + r() * .25})`; x.fillRect(r() * W, 300 + r() * 190, 10 + r() * 70, 2 + r() * 10); }
  return tex(c, { clamp: true });
}

function makeGantry(seed, variant) {
  const W = 1024, H = 256;
  const [c, x] = canvas2d(W, H);
  const r = mulberry32(seed);
  x.fillStyle = variant === 2 ? '#101820' : '#0a3b31'; x.fillRect(0, 0, W, H);
  // retro-reflective sheeting
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, 'rgba(255,255,255,.1)'); g.addColorStop(.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.28)');
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  x.strokeStyle = variant === 2 ? '#ffb23e' : '#e8f4ef'; x.lineWidth = 7; rr(x, 12, 12, W - 24, H - 24, 16); x.stroke();
  x.fillStyle = '#eef8f4'; x.textBaseline = 'middle'; x.textAlign = 'left';
  if (variant === 0) {
    x.font = `700 76px ${CJK_FONT}`; x.fillText('九龍灣', 56, 78); x.font = `600 64px ${CJK_FONT}`; x.fillText('紅磡海底隧道', 56, 170);
    x.font = `600 31px ${SANS_FONT}`; x.fillStyle = '#bfe9df'; x.fillText('KOWLOON BAY', 392, 76); x.fillText('HUNG HOM HARBOUR TUNNEL', 392, 178);
    // big up arrow
    x.fillStyle = '#eef8f4'; x.beginPath(); x.moveTo(930, 40); x.lineTo(982, 112); x.lineTo(952, 112); x.lineTo(952, 222); x.lineTo(908, 222); x.lineTo(908, 112); x.lineTo(878, 112); x.closePath(); x.fill();
  } else if (variant === 1) {
    x.font = `700 70px ${CJK_FONT}`; x.fillText('尖沙咀', 50, 78); x.fillText('中環', 540, 78);
    x.font = `600 66px ${CJK_FONT}`; x.fillText('維多利亞港', 50, 172); x.fillText('機場快線', 540, 172);
    x.font = `600 30px ${SANS_FONT}`; x.fillStyle = '#bfe9df'; x.fillText('TSIM SHA TSUI', 280, 82); x.fillText('CENTRAL', 730, 82); x.fillText('VICTORIA HARBOUR', 340, 178); x.fillText('AIRPORT EXPWY', 730, 178);
    // lane arrows
    x.strokeStyle = '#eef8f4'; x.lineWidth = 10; x.lineCap = 'round'; x.lineJoin = 'round';
    x.beginPath(); x.moveTo(470, 220); x.lineTo(470, 190); x.stroke();
  } else {
    // amber LED variable message sign
    x.fillStyle = '#060b0f'; x.fillRect(26, 26, W - 52, H - 52);
    x.font = `700 58px ${MONO_FONT}`; x.fillStyle = '#ffb23e'; x.shadowColor = '#ffa822'; x.shadowBlur = 16; x.textAlign = 'center'; x.fillText('KOWLOON TUNNEL ↑', W / 2, 78); x.shadowBlur = 8;
    x.font = `700 60px ${CJK_FONT}`; x.fillStyle = '#ffcf7a'; x.fillText('前路濕滑  請減速慢行', W / 2, 164); x.shadowBlur = 0;
  }
  // wear + rain streaks
  for (let i = 0; i < 26; i++) { x.fillStyle = `rgba(0,0,0,${.06 + r() * .13})`; x.fillRect(r() * W, 0, 1 + r() * 3, H * (.2 + r() * .8)); }
  for (let i = 0; i < 18; i++) { x.fillStyle = `rgba(0,0,0,${.1 + r() * .18})`; x.fillRect(r() * W, r() * H, 20 + r() * 80, 2 + r() * 8); }
  for (let y = 0; y < H; y += 4) { x.fillStyle = 'rgba(0,0,0,.12)'; x.fillRect(0, y, W, 1.2); }
  return tex(c, { clamp: true });
}

// ── Tunnel concrete ──────────────────────────────────────────────────────────
function makeConcrete(seed) {
  const S = 512;
  const [c, x] = canvas2d(S, S);
  const r = mulberry32(seed);
  x.fillStyle = '#262e38'; x.fillRect(0, 0, S, S);
  for (let i = 0; i < 1600; i++) { const v = r(); x.fillStyle = `rgba(${v > .5 ? '150,170,190' : '0,0,0'},${r() * .1})`; x.fillRect(r() * S, r() * S, 2 + r() * 26, 2 + r() * 16); }
  // formwork seams
  x.fillStyle = 'rgba(3,5,8,.8)'; x.fillRect(0, 0, S, 5); x.fillRect(0, 254, S, 5); x.fillRect(0, 0, 5, S); x.fillRect(254, 0, 5, S);
  x.fillStyle = 'rgba(180,200,220,.1)'; x.fillRect(0, 5, S, 2); x.fillRect(5, 0, 2, S);
  // tie holes
  for (let gy = 0; gy < 4; gy++) for (let gx = 0; gx < 4; gx++) { const px = 64 + gx * 128, py = 64 + gy * 128; x.fillStyle = 'rgba(2,4,7,.75)'; x.beginPath(); x.arc(px, py, 5, 0, 7); x.fill(); x.strokeStyle = 'rgba(160,180,200,.14)'; x.lineWidth = 2; x.beginPath(); x.arc(px, py, 8, 0, 7); x.stroke(); }
  // water streaks
  for (let i = 0; i < 40; i++) { const px = r() * S, py = r() * S, len = 30 + r() * 120; const g = x.createLinearGradient(0, py, 0, py + len); g.addColorStop(0, 'rgba(2,4,8,.45)'); g.addColorStop(1, 'rgba(2,4,8,0)'); x.fillStyle = g; x.fillRect(px, py, 2 + r() * 7, len); }
  // damp patches
  for (let i = 0; i < 16; i++) { const px = r() * S, py = r() * S, rad = 20 + r() * 70; const g = x.createRadialGradient(px, py, 0, px, py, rad); g.addColorStop(0, 'rgba(10,20,28,.42)'); g.addColorStop(1, 'rgba(10,20,28,0)'); x.fillStyle = g; x.fillRect(px - rad, py - rad, rad * 2, rad * 2); }
  return tex(c);
}

function makePylonStrip() {
  const [c, x] = canvas2d(64, 512);
  x.fillStyle = '#0b1119'; x.fillRect(0, 0, 64, 512);
  for (let y = 0; y < 512; y += 8) {
    x.fillStyle = 'rgba(0,229,255,.14)'; x.fillRect(0, y, 64, 2);
    x.fillStyle = 'rgba(0,0,0,.45)'; x.fillRect(0, y + 4, 64, 3);
  }
  x.fillStyle = 'rgba(255,168,34,.85)'; x.fillRect(28, 0, 8, 512);
  x.fillStyle = 'rgba(255,235,190,.55)'; x.fillRect(30, 0, 3, 512);
  return tex(c, { repeat: [1, 8] });
}

// ── Abyss city & far ribbons ─────────────────────────────────────────────────
function makeAbyssGrid() {
  const S = 512;
  const [c, x] = canvas2d(S, S);
  const r = mulberry32(606);
  x.fillStyle = '#050a12'; x.fillRect(0, 0, S, S);
  // street grid
  x.fillStyle = 'rgba(255,170,70,.34)';
  for (let k = 0; k < 4; k++) {
    x.fillRect(k * 128 + 20, 0, 2 + (k % 2), S); x.fillRect(0, k * 128 + 46, S, 2);
  }
  // blocks of tiny lit windows
  for (let gy = 0; gy < 16; gy++) for (let gx = 0; gx < 16; gx++) {
    const bx = gx * 32 + 8, by = gy * 32 + 8;
    if (r() < 0.3) continue;
    const warm = r() < 0.55;
    x.fillStyle = warm ? `rgba(255,${140 + Math.floor(r() * 70)},${40 + Math.floor(r() * 60)},${.3 + r() * .6})` : `rgba(${110 + Math.floor(r() * 80)},${190 + Math.floor(r() * 50)},255,${.25 + r() * .55})`;
    for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (r() < 0.45) x.fillRect(bx + a * 5, by + b * 5, 3, 2.5);
  }
  // arterial glowing roads
  for (let k = 0; k < 3; k++) {
    const px = 70 + k * 170; const g = x.createLinearGradient(px - 10, 0, px + 10, 0);
    g.addColorStop(0, 'rgba(255,150,60,0)'); g.addColorStop(0.5, 'rgba(255,220,170,.72)'); g.addColorStop(1, 'rgba(255,150,60,0)');
    x.fillStyle = g; x.save(); x.translate(px, S / 2); x.rotate(-0.2 + k * 0.2); x.fillRect(-10, -S, 20, S * 2); x.restore();
  }
  // long cyan river of light
  const cg = x.createLinearGradient(0, 0, S, 0); cg.addColorStop(0, 'rgba(0,229,255,0)'); cg.addColorStop(.5, 'rgba(0,229,255,.5)'); cg.addColorStop(1, 'rgba(0,229,255,0)');
  x.fillStyle = cg; x.fillRect(0, 388, S, 14);
  return tex(c, { repeat: [1, 1] });
}

function makeLightRibbon() {
  const [c, x] = canvas2d(64, 512);
  x.fillStyle = 'rgba(0,0,0,0)'; x.fillRect(0, 0, 64, 512);
  const r = mulberry32(9001);
  for (let i = 0; i < 42; i++) {
    const y = r() * 512, cx = 16 + r() * 32, col = r() > .45 ? '255,55,55' : '255,230,190';
    const g = x.createRadialGradient(cx, y, 0, cx, y, 6 + r() * 8);
    g.addColorStop(0, `rgba(${col},.95)`); g.addColorStop(.35, `rgba(${col},.35)`); g.addColorStop(1, `rgba(${col},0)`);
    x.fillStyle = g; x.fillRect(cx - 16, y - 16, 32, 40);
  }
  const g = x.createLinearGradient(0, 0, 64, 0); g.addColorStop(0, 'rgba(255,150,50,0)'); g.addColorStop(.5, 'rgba(255,160,70,.12)'); g.addColorStop(1, 'rgba(255,150,50,0)');
  x.fillStyle = g; x.fillRect(0, 0, 64, 512);
  return tex(c, { repeat: [1, 1] });
}

function makeMonorail() {
  const [c, x] = canvas2d(512, 64);
  x.fillStyle = '#0b131c'; x.fillRect(0, 0, 512, 64);
  for (let i = 0; i < 8; i++) {
    const px = 8 + i * 64; x.fillStyle = 'rgba(214,236,255,.88)'; rr(x, px, 16, 48, 24, 6); x.fill();
    x.fillStyle = 'rgba(10,20,28,.55)'; x.fillRect(px + 18, 16, 3, 24);
  }
  x.fillStyle = '#00e5ff'; x.fillRect(0, 48, 512, 4); x.fillStyle = '#ffa822'; x.fillRect(0, 56, 512, 3);
  return tex(c, { clamp: true });
}

function makeCarbon() {
  const S = 128;
  const [c, x] = canvas2d(S, S);
  x.fillStyle = '#1a1e25'; x.fillRect(0, 0, S, S);
  for (let gy = 0; gy < 16; gy++) for (let gx = 0; gx < 16; gx++) {
    const even = (gx + gy) % 2 === 0;
    const g = x.createLinearGradient(gx * 8, gy * 8, gx * 8 + 8, gy * 8 + 8);
    if (even) { g.addColorStop(0, '#3a404a'); g.addColorStop(.5, '#1a1e25'); g.addColorStop(1, '#0e1116'); } else { g.addColorStop(0, '#14181e'); g.addColorStop(.5, '#2a3039'); g.addColorStop(1, '#0d1015'); }
    x.fillStyle = g; x.fillRect(gx * 8, gy * 8, 8, 8);
  }
  return tex(c, { repeat: [3, 3] });
}

export function buildTextures() {
  const T = {};
  T.glow = makeGlow();
  T.mist = makeMistTex();
  T.streak = makeStreak();
  T.rearReflect = makeRearReflect();
  T.headWash = makeHeadWash();
  T.beam = makeBeam();
  T.asphalt = makeAsphalt();
  T.barrier = makeBarrier();
  T.facades = [
    makeFacade(101, { base: '#161d27', column: '#0d1219' }),
    makeFacade(202, { base: '#1c1f25', column: '#101217' }),
    makeFacade(303, { base: '#141c22', column: '#0a1015' }),
    makeFacade(404, { base: '#201d1d', column: '#120f10' }),
    makeFacade(505, { base: '#16202a', column: '#0c131a' }),
  ];
  T.signs = SIGN_DEFS.map((d, i) => ({ tex: makeSign(d, 50 + i * 13), color: d.color }));
  T.hsigns = H_SIGNS.map((d, i) => ({ tex: makeHSign(d, 80 + i * 9), color: d.color }));
  T.storefronts = [0, 1, 2].map((m, i) => makeStorefront(600 + i * 7, m));
  T.container = [makeContainerSide(11), makeContainerSide(22), makeContainerSide(33)];
  T.cargoPanel = makeCargoPanel();
  T.taxiSign = [makeTaxiSign(), makeTaxiSignCyan()];
  T.busSide = makeBusSide();
  T.busRear = makeBusRear();
  T.gantry = [makeGantry(1, 0), makeGantry(2, 1), makeGantry(3, 2)];
  T.concrete = makeConcrete(77);
  T.concreteDark = makeConcrete(177);
  T.pylonStrip = makePylonStrip();
  T.abyssGrid = makeAbyssGrid();
  T.lightRibbon = makeLightRibbon();
  T.monorail = makeMonorail();
  T.carbon = makeCarbon();
  return T;
}
