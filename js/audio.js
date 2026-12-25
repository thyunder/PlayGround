// Fully procedural Web Audio soundscape: nocturnal analog pads, rain, tunnel acoustics, turbines, doppler & thunder.
import { clamp, lerp } from './utils.js';

const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

export class NightAudio {
  constructor() {
    this.ctx = null; this.ready = false; this.muted = false;
    this.thunderFlash = 0;
    this.nextChordAt = 0; this.chordIdx = 0; this.nextBellAt = 0; this.nextThunderAt = 0;
    this.lastUpdate = 0; this.t0 = 0;
  }

  init() {
    if (this.ready) { this.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try { this.ctx = new AC({ latencyHint: 'interactive' }); } catch { try { this.ctx = new AC(); } catch { return; } }
    const c = this.ctx;
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.9;
    const comp = c.createDynamicsCompressor(); comp.threshold.value = -16; comp.knee.value = 22; comp.ratio.value = 4; comp.attack.value = 0.02; comp.release.value = 0.3;
    this.master.connect(comp); comp.connect(c.destination);

    // noise + reverb beds
    const sr = c.sampleRate, nb = c.createBuffer(1, sr * 3, sr), nd = nb.getChannelData(0);
    for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
    this.noiseBuf = nb;
    const len = Math.floor(sr * 3.4), ib = c.createBuffer(2, len, sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = ib.getChannelData(ch); let last = 0;
      for (let i = 0; i < len; i++) { const env = Math.pow(1 - i / len, 2.6); last = last * 0.72 + (Math.random() * 2 - 1) * 0.28; d[i] = last * env; }
    }
    this.reverb = c.createConvolver(); this.reverb.buffer = ib;
    const revGain = c.createGain(); revGain.gain.value = 0.55; this.reverb.connect(revGain); revGain.connect(this.master);

    // music bus & reverb send
    this.musicBus = c.createGain(); this.musicBus.gain.value = 0.7; this.musicBus.connect(this.master);
    const musicSend = c.createGain(); musicSend.gain.value = 0.5; this.musicBus.connect(musicSend); musicSend.connect(this.reverb);
    this.padFilter = c.createBiquadFilter(); this.padFilter.type = 'lowpass'; this.padFilter.frequency.value = 880; this.padFilter.Q.value = 0.7;
    this.padGain = c.createGain(); this.padGain.gain.value = 0.62; this.padFilter.connect(this.padGain); this.padGain.connect(this.musicBus);
    // bell delay
    this.bellDelay = c.createDelay(1.0); this.bellDelay.delayTime.value = 0.46;
    const fb = c.createGain(); fb.gain.value = 0.36; this.bellDelay.connect(fb); fb.connect(this.bellDelay);
    const bellOut = c.createGain(); bellOut.gain.value = 0.55; this.bellDelay.connect(bellOut); bellOut.connect(this.musicBus); bellOut.connect(this.reverb);

    // rain open + tunnel
    const mkNoise = () => { const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.start(c.currentTime + Math.random() * 0.2); return s; };
    this.rainOpenSrc = mkNoise();
    this.rainOpenHP = c.createBiquadFilter(); this.rainOpenHP.type = 'highpass'; this.rainOpenHP.frequency.value = 520;
    this.rainOpenBP = c.createBiquadFilter(); this.rainOpenBP.type = 'bandpass'; this.rainOpenBP.frequency.value = 3100; this.rainOpenBP.Q.value = 0.42;
    this.rainOpenGain = c.createGain(); this.rainOpenGain.gain.value = 0.0;
    this.rainOpenSrc.connect(this.rainOpenHP); this.rainOpenHP.connect(this.rainOpenBP); this.rainOpenBP.connect(this.rainOpenGain); this.rainOpenGain.connect(this.master);
    // low patter layer for close droplets
    this.patterSrc = mkNoise(); const pBP = c.createBiquadFilter(); pBP.type = 'bandpass'; pBP.frequency.value = 1400; pBP.Q.value = 0.9;
    const pG = c.createGain(); pG.gain.value = 0.028; this.patterSrc.connect(pBP); pBP.connect(pG); pG.connect(this.master);
    // tunnel hollow resonance
    this.tunnelSrc = mkNoise();
    this.tunnelLP = c.createBiquadFilter(); this.tunnelLP.type = 'lowpass'; this.tunnelLP.frequency.value = 430; this.tunnelLP.Q.value = 1.4;
    this.tunnelPeak = c.createBiquadFilter(); this.tunnelPeak.type = 'peaking'; this.tunnelPeak.frequency.value = 190; this.tunnelPeak.Q.value = 2.2; this.tunnelPeak.gain.value = 8;
    this.tunnelGain = c.createGain(); this.tunnelGain.gain.value = 0.0;
    const tDel = c.createDelay(0.4); tDel.delayTime.value = 0.085; const tFb = c.createGain(); tFb.gain.value = 0.3; tDel.connect(tFb); tFb.connect(tDel);
    const tWet = c.createGain(); tWet.gain.value = 0.35; this.tunnelLP.connect(this.tunnelPeak); this.tunnelPeak.connect(this.tunnelGain); this.tunnelPeak.connect(tDel); tDel.connect(tWet); tWet.connect(this.master); this.tunnelGain.connect(this.master);
    this.tunnelSrc.connect(this.tunnelLP);

    // wind
    this.windSrc = mkNoise(); this.windBP = c.createBiquadFilter(); this.windBP.type = 'bandpass'; this.windBP.frequency.value = 440; this.windBP.Q.value = 0.7;
    this.windGain = c.createGain(); this.windGain.gain.value = 0.0; this.windSrc.connect(this.windBP); this.windBP.connect(this.windGain); this.windGain.connect(this.master);
    this.slipSrc = mkNoise(); this.slipLP = c.createBiquadFilter(); this.slipLP.type = 'lowpass'; this.slipLP.frequency.value = 240; this.slipLP.Q.value = 3.2;
    this.slipGain = c.createGain(); this.slipGain.gain.value = 0.0; this.slipSrc.connect(this.slipLP); this.slipLP.connect(this.slipGain); this.slipGain.connect(this.master);

    // turbine / engine core
    this.turbineGain = c.createGain(); this.turbineGain.gain.value = 0.0; this.turbineGain.connect(this.master);
    this.turbineLP = c.createBiquadFilter(); this.turbineLP.type = 'lowpass'; this.turbineLP.frequency.value = 520; this.turbineLP.Q.value = 2.4; this.turbineLP.connect(this.turbineGain);
    const mkOsc = (type, freq, gain) => { const o = c.createOscillator(); o.type = type; o.frequency.value = freq; const g = c.createGain(); g.gain.value = gain; o.connect(g); g.connect(this.turbineLP); o.start(); return { o, g }; };
    this.oscSaw = mkOsc('sawtooth', 82, 0.35);
    this.oscSaw2 = mkOsc('sawtooth', 82.6, 0.22);
    this.oscTri = mkOsc('triangle', 164, 0.34);
    this.oscSub = c.createOscillator(); this.oscSub.type = 'sine'; this.oscSub.frequency.value = 44; this.subGain = c.createGain(); this.subGain.gain.value = 0.2; this.oscSub.connect(this.subGain); this.subGain.connect(this.master); this.oscSub.start();
    this.whineGain = c.createGain(); this.whineGain.gain.value = 0.0; const whine = c.createOscillator(); whine.type = 'sine'; whine.frequency.value = 520; whine.connect(this.whineGain); this.whineOsc = whine; this.whineGain.connect(this.master); whine.start();
    // turbine exhaust hiss
    const tHiss = mkNoise(); const thBP = c.createBiquadFilter(); thBP.type = 'bandpass'; thBP.frequency.value = 2400; thBP.Q.value = 1.2; const thG = c.createGain(); thG.gain.value = 0.032; tHiss.connect(thBP); thBP.connect(thG); thG.connect(this.master);

    this.ready = true; this.t0 = c.currentTime;
    this.nextChordAt = c.currentTime + 0.15;
    this.nextBellAt = c.currentTime + 5.0;
    this.nextThunderAt = c.currentTime + 12 + Math.random() * 14;
    this.resume();
  }
  resume() { if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {}); }
  setMuted(m) { this.muted = m; if (this.ready) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.08); }

  // ── pads ───────────────────────────────────────────────────────────────────
  scheduleChord(when, dur) {
    const c = this.ctx;
    const chords = [
      [38, 45, 53, 60, 64],           // Dm(add9)
      [34, 41, 50, 57, 60, 65],       // Bbmaj7
      [31, 38, 46, 53, 57, 64],       // Gm9
      [36, 43, 52, 55, 62, 64],       // C(add9)
    ];
    const notes = chords[this.chordIdx % chords.length]; this.chordIdx++;
    const env = c.createGain(); env.gain.setValueAtTime(0, when);
    env.gain.linearRampToValueAtTime(0.19, when + 3.2);
    env.gain.setValueAtTime(0.19, when + dur - 0.4);
    env.gain.linearRampToValueAtTime(0, when + dur + 4.8);
    env.connect(this.padFilter);
    notes.forEach((n, i) => {
      const f = mtof(n);
      const g = c.createGain(); g.gain.value = i === 0 ? 0.62 : 0.3 / Math.sqrt(notes.length - 1) * 1.6;
      g.connect(env);
      for (const [type, det, mul, gg] of [['sawtooth', -5, 1, 0.5], ['sawtooth', +6, 1, 0.5], ['triangle', 0, 2, 0.32], ['sine', 0, 1, 0.45]]) {
        const o = c.createOscillator(); o.type = type; o.frequency.value = f * mul; o.detune.value = det;
        const og = c.createGain(); og.gain.value = gg; o.connect(og); og.connect(g);
        o.start(when); o.stop(when + dur + 5.2);
      }
    });
    // slow filter breathing
    const f0 = this.padFilter.frequency;
    const breath = 0.72 + 0.18 * Math.sin(this.chordIdx * 1.7) + 0.1 * Math.sin(when);
    f0.setTargetAtTime(780 * breath + 120, when, 3.0);
  }
  scheduleBell(when) {
    const c = this.ctx;
    const scale = [74, 77, 81, 84, 86, 89, 93, 96]; // D minor pentatonic upper
    const n = scale[Math.floor(Math.random() * scale.length)];
    const f = mtof(n);
    for (const [type, mul, gain, pan] of [['sine', 1, 0.05, (Math.random() - .5) * .8], ['triangle', 2.0, 0.015, (Math.random() - .5) * .5], ['sine', 3.01, 0.006, (Math.random() - .5) * .6]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = f * mul;
      const g = c.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, when + 3.2);
      const p = c.createStereoPanner(); p.pan.value = pan;
      o.connect(g); g.connect(p); p.connect(this.bellDelay); p.connect(this.musicBus);
      o.start(when); o.stop(when + 3.4);
    }
  }

  // ── one-shot events ────────────────────────────────────────────────────────
  noiseBurst(dur, { type = 'bandpass', f0 = 1200, f1 = 1200, q = 1, gain = 0.2, pan = 0, panEnd = null, attack = 0.01, send = 0.2, playbackRate = 1 } = {}) {
    if (!this.ready || this.muted) return;
    const c = this.ctx, t = c.currentTime + 0.005;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.playbackRate.value = playbackRate;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const p = c.createStereoPanner(); p.pan.setValueAtTime(pan, t);
    if (panEnd !== null) { p.pan.linearRampToValueAtTime(panEnd, t + dur * 0.55); p.pan.linearRampToValueAtTime(pan * 0.6, t + dur); }
    s.connect(f); f.connect(g); g.connect(p); p.connect(this.master);
    if (send > 0) { const sg = c.createGain(); sg.gain.value = send; p.connect(sg); sg.connect(this.reverb); }
    s.start(t); s.stop(t + dur + 0.05);
  }
  whoosh(side = 1, strength = 1) {
    const pan = side >= 0 ? 0.72 : -0.72;
    this.noiseBurst(0.95, { type: 'bandpass', f0: 460, f1: 1500, q: 0.8, gain: 0.24 * strength, pan: pan * 0.35, panEnd: pan, attack: 0.16, send: 0.35 });
    // fall-away tail (doppler after pass)
    setTimeout(() => this.noiseBurst(0.55, { type: 'lowpass', f0: 1100, f1: 260, q: 1.4, gain: 0.14 * strength, pan: pan, panEnd: pan * 0.2, attack: 0.02, send: 0.2 }), 190);
    if (this.ready) {
      const c = this.ctx, t = c.currentTime + 0.01, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
      o.type = 'sine'; o.frequency.setValueAtTime(92, t); o.frequency.exponentialRampToValueAtTime(48, t + 0.8);
      g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.16 * strength, t + 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.85);
      p.pan.setValueAtTime(pan * 0.4, t); p.pan.linearRampToValueAtTime(pan, t + 0.4);
      o.connect(g); g.connect(p); p.connect(this.master); o.start(t); o.stop(t + 0.9);
    }
  }
  sparks(strength = 1, side = 0) {
    if (!this.ready || this.muted) return;
    const c = this.ctx, now = c.currentTime;
    const n = Math.min(7, 2 + Math.floor(strength * 3));
    for (let i = 0; i < n; i++) {
      const t = now + Math.random() * 0.12 * (1 + strength * 0.4), dur = 0.035 + Math.random() * 0.12;
      const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.playbackRate.value = 0.8 + Math.random() * 0.8;
      const hp = c.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200 + Math.random() * 1500;
      const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 4200 + Math.random() * 3000; bp.Q.value = 2.5;
      const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime((0.12 + Math.random() * 0.16) * strength, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      const p = c.createStereoPanner(); p.pan.value = clamp(side + (Math.random() - .5) * .6, -1, 1);
      s.connect(hp); hp.connect(bp); bp.connect(g); g.connect(p); p.connect(this.master); s.start(t, Math.random() * 2); s.stop(t + dur + 0.02);
    }
    // metallic ping
    const t = now + 0.005, o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner();
    o.type = 'triangle'; o.frequency.setValueAtTime(1400 + Math.random() * 500, t); o.frequency.exponentialRampToValueAtTime(520, t + 0.18);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.045 * strength, t + 0.005); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
    p.pan.value = clamp(side, -1, 1); o.connect(g); g.connect(p); p.connect(this.master); p.connect(this.reverb); o.start(t); o.stop(t + 0.3);
  }
  crash(intensity = 1) {
    if (!this.ready) return;
    this.sparks(2.0 * intensity, 0); setTimeout(() => this.sparks(1.3 * intensity, -0.4), 110); setTimeout(() => this.sparks(1.5 * intensity, 0.4), 240);
    this.noiseBurst(1.5, { type: 'lowpass', f0: 900, f1: 120, q: 1.2, gain: 0.3 * intensity, attack: 0.015, send: 0.5 });
    const c = this.ctx, t = c.currentTime + 0.01, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(85, t); o.frequency.exponentialRampToValueAtTime(30, t + 0.9);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.38 * intensity, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 1.1);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 1.2);
  }
  thunder() {
    this.thunderFlash = 1;
    if (!this.ready || this.muted) return;
    const c = this.ctx, t = c.currentTime + 0.05;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.playbackRate.value = 0.55;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(140, t); lp.frequency.exponentialRampToValueAtTime(50, t + 4.5); lp.Q.value = 1.1;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(0.42, t + 0.22); g.gain.linearRampToValueAtTime(0.26, t + 0.8); g.gain.linearRampToValueAtTime(0.12, t + 1.8); g.gain.exponentialRampToValueAtTime(0.0001, t + 4.8);
    const pan = c.createStereoPanner(); pan.pan.setValueAtTime(-0.5 + Math.random() * 0.3, t); pan.pan.linearRampToValueAtTime(0.4 + Math.random() * 0.4, t + 2.8);
    s.connect(lp); lp.connect(g); g.connect(pan); pan.connect(this.master); const sg = c.createGain(); sg.gain.value = 0.4; pan.connect(sg); sg.connect(this.reverb); s.start(t); s.stop(t + 5.2);
    // rolling sub
    const o = c.createOscillator(), og = c.createGain(); o.type = 'sine'; o.frequency.setValueAtTime(44, t); o.frequency.exponentialRampToValueAtTime(30, t + 3.0);
    og.gain.setValueAtTime(0.0001, t + 0.35); og.gain.linearRampToValueAtTime(0.2, t + 0.5); og.gain.exponentialRampToValueAtTime(0.0001, t + 3.8);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + 4.0);
    // distant crackle
    const s2 = c.createBufferSource(); s2.buffer = this.noiseBuf; s2.loop = true; s2.playbackRate.value = 1.2;
    const bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.7; const g2 = c.createGain();
    g2.gain.setValueAtTime(0.0001, t); g2.gain.linearRampToValueAtTime(0.09, t + 0.06); g2.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
    s2.connect(bp); bp.connect(g2); g2.connect(pan); s2.start(t); s2.stop(t + 1.5);
  }

  // ── per-frame update ───────────────────────────────────────────────────────
  update(dt, st) {
    if (!this.ready) return;
    const c = this.ctx, now = c.currentTime;
    this.thunderFlash = Math.max(0, this.thunderFlash - dt * 1.4);
    // schedule music
    if (now > this.nextChordAt - 0.25) {
      this.scheduleChord(this.nextChordAt, 9.6);
      this.nextChordAt += 9.6;
    }
    if (now > this.nextBellAt) {
      this.scheduleBell(now + 0.05 + Math.random() * 0.2);
      this.nextBellAt = now + 5.5 + Math.random() * 7.5;
    }
    if (now > this.nextThunderAt) { this.thunder(); this.nextThunderAt = now + 22 + Math.random() * 26; }
    // throttle expensive param writes to ~20 Hz
    if (now - this.lastUpdate < 0.05) return;
    this.lastUpdate = now;
    const speed = st.speed || 0, sn = clamp((speed - 22) / 42, 0, 1);
    const surge = st.surge || 0, slip = st.slip || 0, tunnel = st.tunnel || 0;
    const P = (param, v, tc = 0.22) => { if (Math.abs(param.value - v) > Math.max(0.0008, Math.abs(v) * 0.012)) param.setTargetAtTime(v, now, tc); };
    // rain open <-> hollow tunnel
    P(this.rainOpenGain.gain, 0.115 * (1 - tunnel * 0.82) * (1 + sn * 0.15), 0.3);
    P(this.rainOpenBP.frequency, lerp(3100, 1400, tunnel), 0.4);
    P(this.tunnelGain.gain, 0.21 * tunnel, 0.28);
    P(this.padFilter.frequency, lerp(860, 540, tunnel) + surge * 180, 0.6);
    // wind & slipstream bass
    P(this.windGain.gain, (0.028 + sn * 0.125 + surge * 0.07) * (1 - tunnel * 0.35), 0.25);
    P(this.windBP.frequency, 340 + sn * 880 + surge * 380 - slip * 220, 0.3);
    P(this.windBP.Q, 0.7 + slip * 3.0, 0.3);
    P(this.slipGain.gain, slip * 0.24, 0.25);
    P(this.slipLP.frequency, 170 + speed * 2.2 + slip * 120, 0.25);
    // turbine
    const base = 44 + speed * 0.66 + surge * 16;
    P(this.oscSaw.o.frequency, base, 0.18); P(this.oscSaw2.o.frequency, base * 1.008, 0.18); P(this.oscTri.o.frequency, base * 2.01, 0.18);
    P(this.oscSub.frequency, base * 0.5, 0.18); P(this.whineOsc.frequency, 360 + speed * 8.5 + surge * 160, 0.18);
    P(this.turbineGain.gain, 0.06 + sn * 0.07 + surge * 0.05, 0.2);
    P(this.turbineLP.frequency, 420 + speed * 21 + surge * 950 - tunnel * 120, 0.22);
    P(this.whineGain.gain, 0.005 + surge * 0.011 + sn * 0.004, 0.25);
    P(this.subGain.gain, 0.1 + sn * 0.1 + slip * 0.12, 0.25);
  }
}
