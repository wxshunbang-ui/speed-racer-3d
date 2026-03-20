// ============================================================
// AUDIO MANAGER - Procedural sound using Web Audio API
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
    this.bgmNodes = [];
  }

  init() {
    if (this.initialized) return;
    try {
      this.ctx = new (window.AudioContext || window.webkitAudioContext)();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = 0.6;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = 0.3;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.5;
      this.sfxGain.connect(this.masterGain);

      this.initialized = true;
    } catch (e) {
      console.warn('Audio not available:', e);
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume();
    }
  }

  // Engine sound - continuous oscillator modulated by speed
  startEngine() {
    if (!this.initialized) return;
    this.stopEngine();

    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineGain.connect(this.sfxGain);

    // Main engine tone
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 80;

    // Filter for engine character
    this.engineFilter = this.ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass';
    this.engineFilter.frequency.value = 300;
    this.engineFilter.Q.value = 5;

    this.engineOsc.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain);
    this.engineOsc.start();

    // Second harmonic
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 40;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.15;
    this.engineOsc2.connect(g2);
    g2.connect(this.engineGain);
    this.engineOsc2.start();
    this._engineGain2 = g2;
  }

  updateEngine(speed, maxSpeed) {
    if (!this.engineOsc || !this.initialized) return;
    const ratio = Math.min(speed / maxSpeed, 1);
    const freq = 60 + ratio * 300;
    const vol = 0.05 + ratio * 0.25;
    const filterFreq = 200 + ratio * 2000;

    const t = this.ctx.currentTime;
    this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
    this.engineOsc2.frequency.setTargetAtTime(freq * 0.5, t, 0.05);
    this.engineGain.gain.setTargetAtTime(vol, t, 0.05);
    this.engineFilter.frequency.setTargetAtTime(filterFreq, t, 0.05);
  }

  stopEngine() {
    if (this.engineOsc) {
      try { this.engineOsc.stop(); } catch (e) {}
      this.engineOsc = null;
    }
    if (this.engineOsc2) {
      try { this.engineOsc2.stop(); } catch (e) {}
      this.engineOsc2 = null;
    }
    this.engineGain = null;
  }

  // Drift sound - filtered noise
  playDrift() {
    if (!this.initialized) return;
    if (this._driftActive) return;
    this._driftActive = true;

    const bufferSize = this.ctx.sampleRate * 2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    this._driftSource = this.ctx.createBufferSource();
    this._driftSource.buffer = buffer;
    this._driftSource.loop = true;

    this._driftFilter = this.ctx.createBiquadFilter();
    this._driftFilter.type = 'bandpass';
    this._driftFilter.frequency.value = 2000;
    this._driftFilter.Q.value = 2;

    this._driftGain = this.ctx.createGain();
    this._driftGain.gain.value = 0.08;

    this._driftSource.connect(this._driftFilter);
    this._driftFilter.connect(this._driftGain);
    this._driftGain.connect(this.sfxGain);
    this._driftSource.start();
  }

  stopDrift() {
    if (!this._driftActive) return;
    this._driftActive = false;
    if (this._driftSource) {
      try { this._driftSource.stop(); } catch (e) {}
      this._driftSource = null;
    }
  }

  // Nitro boost sound
  playBoost() {
    if (!this.initialized) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 150;
    osc.frequency.linearRampToValueAtTime(800, this.ctx.currentTime + 0.3);

    const gain = this.ctx.createGain();
    gain.gain.value = 0.15;
    gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.8);

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 3000;

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.8);
  }

  // Countdown beep
  playBeep(high) {
    if (!this.initialized) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = high ? 880 : 440;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.2;
    gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + 0.3);

    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start();
    osc.stop(this.ctx.currentTime + 0.3);
  }

  // Collision sound
  playCollision() {
    if (!this.initialized) return;
    const bufferSize = this.ctx.sampleRate * 0.2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.1));
    }

    const source = this.ctx.createBufferSource();
    source.buffer = buffer;

    const gain = this.ctx.createGain();
    gain.gain.value = 0.3;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 500;

    source.connect(filter);
    filter.connect(gain);
    gain.connect(this.sfxGain);
    source.start();
  }

  // Lap complete
  playLapComplete() {
    if (!this.initialized) return;
    const notes = [523, 659, 784];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = freq;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.gain.linearRampToValueAtTime(0.15, this.ctx.currentTime + i * 0.15 + 0.05);
      gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + i * 0.15 + 0.3);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(this.ctx.currentTime + i * 0.15);
      osc.stop(this.ctx.currentTime + i * 0.15 + 0.3);
    });
  }

  // Victory fanfare
  playVictory() {
    if (!this.initialized) return;
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.value = freq;

      const gain = this.ctx.createGain();
      gain.gain.value = 0;
      gain.gain.linearRampToValueAtTime(0.2, this.ctx.currentTime + i * 0.2 + 0.05);
      gain.gain.linearRampToValueAtTime(0, this.ctx.currentTime + i * 0.2 + 0.5);

      osc.connect(gain);
      gain.connect(this.sfxGain);
      osc.start(this.ctx.currentTime + i * 0.2);
      osc.stop(this.ctx.currentTime + i * 0.2 + 0.5);
    });
  }

  // BGM - procedural electronic music
  startBGM(tempo) {
    if (!this.initialized) return;
    this.stopBGM();
    this.bgmPlaying = true;
    tempo = tempo || 140;

    const beatDuration = 60 / tempo;

    // Bass line pattern
    const bassNotes = [65, 65, 82, 82, 73, 73, 87, 87]; // C2, E2, D2, F2 variants
    let bassIndex = 0;

    // Hi-hat pattern
    const createHiHat = () => {
      if (!this.bgmPlaying) return;
      const bufferSize = this.ctx.sampleRate * 0.05;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) {
        data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.2));
      }
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      const gain = this.ctx.createGain();
      gain.gain.value = 0.05;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 8000;
      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      source.start();
    };

    // Bass synth
    const createBass = () => {
      if (!this.bgmPlaying) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = bassNotes[bassIndex % bassNotes.length];
      bassIndex++;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.12;
      gain.gain.linearRampToValueAtTime(0.05, this.ctx.currentTime + beatDuration * 0.8);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 300;

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start();
      osc.stop(this.ctx.currentTime + beatDuration);
    };

    // Kick drum
    const createKick = () => {
      if (!this.bgmPlaying) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = 150;
      osc.frequency.exponentialRampToValueAtTime(30, this.ctx.currentTime + 0.15);

      const gain = this.ctx.createGain();
      gain.gain.value = 0.3;
      gain.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.3);

      osc.connect(gain);
      gain.connect(this.musicGain);
      osc.start();
      osc.stop(this.ctx.currentTime + 0.3);
    };

    // Arpeggiated synth
    const arpNotes = [262, 330, 392, 523, 392, 330];
    let arpIndex = 0;
    const createArp = () => {
      if (!this.bgmPlaying) return;
      const osc = this.ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.value = arpNotes[arpIndex % arpNotes.length];
      arpIndex++;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.04;
      gain.gain.linearRampToValueAtTime(0.01, this.ctx.currentTime + beatDuration * 0.4);

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 2000;

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start();
      osc.stop(this.ctx.currentTime + beatDuration * 0.5);
    };

    let beat = 0;
    const scheduleBeat = () => {
      if (!this.bgmPlaying) return;

      // Kick on 1, 3
      if (beat % 4 === 0 || beat % 4 === 2) createKick();

      // Hi-hat on every 8th
      createHiHat();

      // Bass on 1, 3
      if (beat % 2 === 0) createBass();

      // Arp on every beat
      createArp();

      beat++;
      this._bgmTimer = setTimeout(scheduleBeat, beatDuration * 500);
    };

    scheduleBeat();
  }

  stopBGM() {
    this.bgmPlaying = false;
    if (this._bgmTimer) {
      clearTimeout(this._bgmTimer);
      this._bgmTimer = null;
    }
  }

  stopAll() {
    this.stopEngine();
    this.stopDrift();
    this.stopBGM();
  }
}

const audioManager = new AudioManager();
