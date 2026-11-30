// All sound is synthesised with WebAudio — no audio files, no network.
// Everything is a no-op until unlock() runs from a real user gesture.
function makeNoiseBuffer(ctx, seconds) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buf;
}

export const audio = {
  ctx: null,
  muted: false,
  _noise: null,
  _windGain: null,
  _crackleGain: null,

  unlock() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this._noise = makeNoiseBuffer(this.ctx, 2);
      // Quiet looping wind: filtered noise, always on once unlocked.
      const wind = this.ctx.createBufferSource();
      wind.buffer = this._noise;
      wind.loop = true;
      const windFilter = this.ctx.createBiquadFilter();
      windFilter.type = 'lowpass';
      windFilter.frequency.value = 320;
      this._windGain = this.ctx.createGain();
      this._windGain.gain.value = 0.035;
      wind.connect(windFilter).connect(this._windGain).connect(this.ctx.destination);
      wind.start();
      // Fire crackle: band-passed noise whose gain follows fire proximity.
      const crackle = this.ctx.createBufferSource();
      crackle.buffer = this._noise;
      crackle.loop = true;
      crackle.playbackRate.value = 0.7;
      const crackleFilter = this.ctx.createBiquadFilter();
      crackleFilter.type = 'bandpass';
      crackleFilter.frequency.value = 1800;
      crackleFilter.Q.value = 0.8;
      this._crackleGain = this.ctx.createGain();
      this._crackleGain.gain.value = 0;
      crackle.connect(crackleFilter).connect(this._crackleGain).connect(this.ctx.destination);
      crackle.start();
    } catch {
      this.ctx = null;
    }
  },

  toggleMute() {
    this.muted = !this.muted;
    if (this._windGain) this._windGain.gain.value = this.muted ? 0 : 0.035;
    if (this._crackleGain && this.muted) this._crackleGain.gain.value = 0;
    return this.muted;
  },

  setNearFire(near) {
    if (this._crackleGain && !this.muted) {
      this._crackleGain.gain.setTargetAtTime(near ? 0.05 : 0, this.ctx.currentTime, 0.2);
    }
  },

  _tone(freq, dur, type, vol, slideTo) {
    if (!this.ctx || this.muted) return;
    const t0 = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  },

  _burst(dur, vol, filterFreq) {
    if (!this.ctx || this.muted || !this._noise) return;
    const t0 = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noise;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = filterFreq;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(vol, t0);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(filter).connect(gain).connect(this.ctx.destination);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  },

  playChop() {
    this._burst(0.09, 0.5, 900);
    this._tone(140, 0.08, 'square', 0.12, 70);
  },
  playPickup() {
    this._tone(660, 0.09, 'sine', 0.18, 990);
  },
  playEat() {
    this._burst(0.12, 0.3, 500);
    this._tone(220, 0.1, 'triangle', 0.15, 160);
  },
  playHurt() {
    this._tone(110, 0.25, 'sawtooth', 0.25, 55);
    this._burst(0.15, 0.3, 300);
  },
  playGrowl() {
    this._tone(70, 0.7, 'sawtooth', 0.16, 48);
    this._tone(93, 0.7, 'sawtooth', 0.1, 60);
  },
  playBuild() {
    this._tone(330, 0.08, 'triangle', 0.2);
    setTimeout(() => this._tone(440, 0.1, 'triangle', 0.2), 90);
  },
  playWin() {
    [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => this._tone(f, 0.35, 'triangle', 0.2), i * 140));
  },
  playLose() {
    [392, 330, 262, 196].forEach((f, i) => setTimeout(() => this._tone(f, 0.4, 'sine', 0.2), i * 170));
  },
};
