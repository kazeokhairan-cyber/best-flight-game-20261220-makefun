// WebAudio sound for Dawnwing: a puttering propeller engine, wind that
// rises with airspeed, and small musical chimes for rings, stars and
// deliveries. Everything is synthesised; the game ships no audio files.
// The context is created on the first user gesture, as browsers require.

export class DawnwingAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engineOsc = null;
    this.engineGain = null;
    this.windGain = null;
    this.windFilter = null;
    this.lastWarningAt = 0;
  }

  ensureStarted() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AudioCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtor) return;
    const ctx = new AudioCtor();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(ctx.destination);

    // Engine: a sawtooth growl through a low-pass, plus a softer octave.
    this.engineOsc = ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineSub = ctx.createOscillator();
    this.engineSub.type = 'triangle';
    const engineFilter = ctx.createBiquadFilter();
    engineFilter.type = 'lowpass';
    engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain();
    this.engineGain.gain.value = 0;
    this.engineOsc.connect(engineFilter);
    this.engineSub.connect(engineFilter);
    engineFilter.connect(this.engineGain);
    this.engineGain.connect(this.master);
    this.engineOsc.start();
    this.engineSub.start();

    // Wind: looped filtered noise from a generated buffer.
    const length = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seed = 987654321;
    for (let i = 0; i < length; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      data[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    const windSource = ctx.createBufferSource();
    windSource.buffer = buffer;
    windSource.loop = true;
    this.windFilter = ctx.createBiquadFilter();
    this.windFilter.type = 'bandpass';
    this.windFilter.frequency.value = 700;
    this.windFilter.Q.value = 0.6;
    this.windGain = ctx.createGain();
    this.windGain.gain.value = 0;
    windSource.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.master);
    windSource.start();
  }

  // Called every frame while flying; cheap parameter ramps only.
  updateFlightSound(throttle, speed, boosting, stalling) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = 46 + throttle * 74 + (boosting ? 16 : 0);
    this.engineOsc.frequency.setTargetAtTime(rpm, t, 0.08);
    this.engineSub.frequency.setTargetAtTime(rpm / 2, t, 0.08);
    this.engineGain.gain.setTargetAtTime(0.028 + throttle * 0.05, t, 0.1);
    this.windGain.gain.setTargetAtTime(Math.min(0.11, speed / 900), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(420 + speed * 9, t, 0.15);
    if (stalling && t - this.lastWarningAt > 0.55) {
      this.lastWarningAt = t;
      this.tone(880, 0.09, 'square', 0.035);
      this.tone(880, 0.09, 'square', 0.035, 0.14);
    }
  }

  silenceEngine() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engineGain.gain.setTargetAtTime(0, t, 0.2);
    this.windGain.gain.setTargetAtTime(0, t, 0.2);
  }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
    return this.muted;
  }

  tone(freq, seconds, type = 'sine', volume = 0.08, delay = 0) {
    if (!this.ctx) return;
    const start = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + seconds);
    osc.connect(gain);
    gain.connect(this.master);
    osc.start(start);
    osc.stop(start + seconds + 0.05);
  }

  ringChime(centre) {
    this.tone(centre ? 1046 : 784, 0.35, 'sine', 0.09);
    this.tone(centre ? 1568 : 1046, 0.45, 'sine', 0.07, 0.07);
    if (centre) this.tone(2093, 0.55, 'triangle', 0.06, 0.15);
  }

  starChime() {
    this.tone(1318, 0.25, 'triangle', 0.07);
    this.tone(1760, 0.35, 'triangle', 0.06, 0.06);
  }

  deliveryChime(bullseye) {
    const notes = bullseye ? [659, 880, 1108, 1318] : [659, 880, 1108];
    notes.forEach((freq, i) => this.tone(freq, 0.4, 'triangle', 0.08, i * 0.09));
  }

  thud() {
    this.tone(72, 0.5, 'sine', 0.22);
    this.tone(48, 0.7, 'triangle', 0.18, 0.03);
  }

  fanfare() {
    [523, 659, 784, 1046, 784, 1046].forEach((freq, i) =>
      this.tone(freq, 0.55, 'triangle', 0.09, i * 0.13));
  }
}
