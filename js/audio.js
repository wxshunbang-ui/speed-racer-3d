// ============================================================
// AUDIO MANAGER - Procedural sound (ES Module)
// ============================================================

class AudioManager {
  constructor() {
    this.ctx = null;
    this.initialized = false;
    this.masterGain = null;
    this.musicGain = null;
    this.sfxGain = null;
    this.engineOsc = null;
    this.engineGain = null;
    this.bgmPlaying = false;
  }

  init() {
    if (this.initialized) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.5;
      this.masterGain.connect(this.ctx.destination);
      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.25;
      this.musicGain.connect(this.masterGain);
      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.4;
      this.sfxGain.connect(this.masterGain);
      this.initialized = true;
    } catch (e) { console.warn('Audio unavailable', e); }
  }

  resume() { if (this.ctx?.state === 'suspended') this.ctx.resume(); }

  startEngine() {
    if (!this.initialized) return;
    this.stopEngine();
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineGain.connect(this.sfxGain);
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 80;
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 300;
    this.engineFilter.Q.value = 5;
    this.engineOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineOsc.start();
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 40;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.12;
    this.engineOsc2.connect(g2);
    g2.connect(this.engineGain);
    this.engineOsc2.start();
  }

  updateEngine(speed, maxSpeed) {
    if (!this.engineOsc || !this.initialized) return;
    const r = Math.min(speed / maxSpeed, 1);
    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(60 + r * 300, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(30 + r * 150, t, 0.05);
    this.engineGain.gain.setTargetAtTime(0.04 + r * 0.2, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(200 + r * 2000, t, 0.05);
  }

  stopEngine() {
    try { this.engineOsc?.stop(); } catch {}
    try { this.engineOsc2?.stop(); } catch {}
    this.engineOsc = null; this.engineOsc2 = null; this.engineGain = null;
  }

  playDrift() {
    if (!this.initialized || this._driftActive) return;
    this._driftActive = true;
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this._driftSrc = this.ctx.createBufferSource();
    this._driftSrc.buffer = buf; this._driftSrc.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = 'bandpass'; f.frequency.value = 2000; f.Q.value = 2;
    this._driftGain = this.ctx.createGain();
    this._driftGain.gain.value = 0.06;
    this._driftSrc.connect(f); f.connect(this._driftGain); this._driftGain.connect(this.sfxGain);
    this._driftSrc.start();
  }

  stopDrift() {
    if (!this._driftActive) return;
    this._driftActive = false;
    try { this._driftSrc?.stop(); } catch {}
    this._driftSrc = null;
  }

  playBoost() {
    if (!this.initialized) return;
    const o = this.ctx.createOscillator();
    o.type = 'sawtooth'; o.frequency.value = 150;
    o.frequency.linearRampToValueAtTime(800, this.ctx.currentTime + 0.3);
    const g = this.ctx.createGain();
    g.gain.value = 0.12;
    g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.8);
    const f = this.ctx.createBiquadFilter();
    f.type = 'lowpass'; f.frequency.value = 3000;
    o.connect(f); f.connect(g); g.connect(this.sfxGain);
    o.start(); o.stop(this.ctx.currentTime + 0.8);
  }

  playBeep(high) {
    if (!this.initialized) return;
    const o = this.ctx.createOscillator();
    o.type = 'sine'; o.frequency.value = high ? 880 : 440;
    const g = this.ctx.createGain();
    g.gain.value = 0.15;
    g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.3);
    o.connect(g); g.connect(this.sfxGain);
    o.start(); o.stop(this.ctx.currentTime + 0.3);
  }

  playCollision() {
    if (!this.initialized) return;
    const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.15, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.08));
    const s = this.ctx.createBufferSource(); s.buffer = buf;
    const g = this.ctx.createGain(); g.gain.value = 0.25;
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
    s.connect(f); f.connect(g); g.connect(this.sfxGain); s.start();
  }

  playLapComplete() {
    if (!this.initialized) return;
    [523, 659, 784].forEach((freq, i) => {
      const o = this.ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
      const g = this.ctx.createGain(); g.gain.value = 0;
      g.gain.linearRampToValueAtTime(0.12, this.ctx.currentTime + i * 0.15 + 0.05);
      g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + i * 0.15 + 0.3);
      o.connect(g); g.connect(this.sfxGain);
      o.start(this.ctx.currentTime + i * 0.15);
      o.stop(this.ctx.currentTime + i * 0.15 + 0.3);
    });
  }

  playVictory() {
    if (!this.initialized) return;
    [523, 659, 784, 1047].forEach((freq, i) => {
      const o = this.ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = freq;
      const g = this.ctx.createGain(); g.gain.value = 0;
      g.gain.linearRampToValueAtTime(0.15, this.ctx.currentTime + i * 0.2 + 0.05);
      g.gain.linearRampToValueAtTime(0, this.ctx.currentTime + i * 0.2 + 0.5);
      o.connect(g); g.connect(this.sfxGain);
      o.start(this.ctx.currentTime + i * 0.2);
      o.stop(this.ctx.currentTime + i * 0.2 + 0.5);
    });
  }

  startBGM(tempo = 140) {
    if (!this.initialized) return;
    this.stopBGM();
    this.bgmPlaying = true;
    const bd = 60 / tempo;
    const bassNotes = [65, 65, 82, 82, 73, 73, 87, 87];
    const arpNotes = [262, 330, 392, 523, 392, 330];
    let bi = 0, ai = 0, beat = 0;
    const tick = () => {
      if (!this.bgmPlaying) return;
      // Kick
      if (beat % 4 === 0 || beat % 4 === 2) {
        const o = this.ctx.createOscillator(); o.type = 'sine';
        o.frequency.value = 150;
        o.frequency.exponentialRampToValueAtTime(30, this.ctx.currentTime + 0.12);
        const g = this.ctx.createGain(); g.gain.value = 0.25;
        g.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.25);
        o.connect(g); g.connect(this.musicGain); o.start(); o.stop(this.ctx.currentTime + 0.25);
      }
      // Hi-hat
      {
        const buf = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.04, this.ctx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (d.length * 0.15));
        const s = this.ctx.createBufferSource(); s.buffer = buf;
        const g = this.ctx.createGain(); g.gain.value = 0.04;
        const f = this.ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 8000;
        s.connect(f); f.connect(g); g.connect(this.musicGain); s.start();
      }
      // Bass
      if (beat % 2 === 0) {
        const o = this.ctx.createOscillator(); o.type = 'sawtooth';
        o.frequency.value = bassNotes[bi++ % bassNotes.length];
        const g = this.ctx.createGain(); g.gain.value = 0.1;
        g.gain.linearRampToValueAtTime(0.04, this.ctx.currentTime + bd * 0.8);
        const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300;
        o.connect(f); f.connect(g); g.connect(this.musicGain); o.start(); o.stop(this.ctx.currentTime + bd);
      }
      // Arp
      {
        const o = this.ctx.createOscillator(); o.type = 'square';
        o.frequency.value = arpNotes[ai++ % arpNotes.length];
        const g = this.ctx.createGain(); g.gain.value = 0.03;
        g.gain.linearRampToValueAtTime(0.008, this.ctx.currentTime + bd * 0.4);
        const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2000;
        o.connect(f); f.connect(g); g.connect(this.musicGain); o.start(); o.stop(this.ctx.currentTime + bd * 0.5);
      }
      beat++;
      this._bgmTimer = setTimeout(tick, bd * 500);
    };
    tick();
  }

  stopBGM() {
    this.bgmPlaying = false;
    if (this._bgmTimer) { clearTimeout(this._bgmTimer); this._bgmTimer = null; }
  }

  stopAll() { this.stopEngine(); this.stopDrift(); this.stopBGM(); }
}

export const audioManager = new AudioManager();
