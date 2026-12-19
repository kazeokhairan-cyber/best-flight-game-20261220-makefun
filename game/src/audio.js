// Procedural WebAudio: propeller engine, slipstream wind and event chimes.
// Everything is synthesised; the game ships no audio files.

export class FlightAudio {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.engine = null;
    this.windGain = null;
  }

  // Browsers only allow audio after a gesture, so this runs on first input.
  wake() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    const ctx = this.ctx;
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.55;
    this.master.connect(ctx.destination);

    // Engine: two detuned saws through a lowpass, pitch follows throttle.
    this.oscA = ctx.createOscillator(); this.oscA.type = 'sawtooth';
    this.oscB = ctx.createOscillator(); this.oscB.type = 'square';
    this.engineFilter = ctx.createBiquadFilter();
    this.engineFilter.type = 'lowpass'; this.engineFilter.frequency.value = 420;
    this.engineGain = ctx.createGain(); this.engineGain.gain.value = 0;
    this.oscA.connect(this.engineFilter); this.oscB.connect(this.engineFilter);
    this.engineFilter.connect(this.engineGain); this.engineGain.connect(this.master);
    this.oscA.start(); this.oscB.start();

    // Wind: looping filtered noise whose gain follows airspeed.
    const len = ctx.sampleRate * 2;
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.04 * w) / 1.04; data[i] = last * 3.2; }
    const noise = ctx.createBufferSource(); noise.buffer = buffer; noise.loop = true;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 780; bp.Q.value = 0.55;
    this.windGain = ctx.createGain(); this.windGain.gain.value = 0;
    noise.connect(bp); bp.connect(this.windGain); this.windGain.connect(this.master);
    noise.start();
  }

  update(throttle, speedKmh, running) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const rpm = running ? 52 + throttle * 88 : 0;
    this.oscA.frequency.setTargetAtTime(rpm, t, 0.08);
    this.oscB.frequency.setTargetAtTime(rpm * 0.5 + 1.5, t, 0.08);
    this.engineFilter.frequency.setTargetAtTime(300 + throttle * 900, t, 0.1);
    this.engineGain.gain.setTargetAtTime(running ? 0.05 + throttle * 0.075 : 0, t, 0.12);
    this.windGain.gain.setTargetAtTime(running ? Math.min(0.16, speedKmh / 2400) : 0, t, 0.15);
  }

  tone(freq, dur, type = 'sine', gain = 0.16, delay = 0, slideTo = null) {
    if (!this.ctx) return;
    const ctx = this.ctx, t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), g = ctx.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(this.master);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  }

  ringChime(centred) {
    this.tone(880, 0.35, 'sine', 0.18);
    this.tone(1318, 0.45, 'sine', 0.15, 0.07);
    if (centred) this.tone(1760, 0.6, 'triangle', 0.16, 0.14);
  }

  stallBuzz() { this.tone(196, 0.16, 'square', 0.05); }
  thud() { this.tone(72, 0.5, 'sine', 0.3, 0, 38); }
  splash() { this.tone(320, 0.7, 'triangle', 0.14, 0, 70); }
  fanfare() { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, 0.55, 'triangle', 0.17, i * 0.13)); }
  click() { this.tone(660, 0.07, 'triangle', 0.08); }

  toggleMute() {
    this.muted = !this.muted;
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.55;
    return this.muted;
  }
}
