// Tiny WebAudio synth — no audio files. Engine hum follows speed, a noise
// loop hisses while drifting, and beeps mark the countdown. Created lazily on
// the first user gesture; every call is guarded so silence never throws.

export function createAudio() {
  const audio = {
    ctx: null,
    master: null,
    engineOsc: null,
    engineGain: null,
    skidSrc: null,
    skidGain: null,
    muted: false,
    ensure() {
      if (audio.ctx) return true;
      try {
        const Ctx = window.AudioContext ?? window.webkitAudioContext;
        if (!Ctx) return false;
        audio.ctx = new Ctx();
        audio.master = audio.ctx.createGain();
        audio.master.gain.value = 0.5;
        audio.master.connect(audio.ctx.destination);
        // Engine: a sawtooth through a low-pass, pitch follows speed.
        audio.engineOsc = audio.ctx.createOscillator();
        audio.engineOsc.type = 'sawtooth';
        audio.engineOsc.frequency.value = 55;
        const filter = audio.ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.value = 900;
        audio.engineGain = audio.ctx.createGain();
        audio.engineGain.gain.value = 0;
        audio.engineOsc.connect(filter);
        filter.connect(audio.engineGain);
        audio.engineGain.connect(audio.master);
        audio.engineOsc.start();
        // Skid: looped white noise, gain follows drift.
        const len = audio.ctx.sampleRate;
        const buf = audio.ctx.createBuffer(1, len, audio.ctx.sampleRate);
        const data = buf.getChannelData(0);
        for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
        audio.skidSrc = audio.ctx.createBufferSource();
        audio.skidSrc.buffer = buf;
        audio.skidSrc.loop = true;
        const skidFilter = audio.ctx.createBiquadFilter();
        skidFilter.type = 'bandpass';
        skidFilter.frequency.value = 1400;
        audio.skidGain = audio.ctx.createGain();
        audio.skidGain.gain.value = 0;
        audio.skidSrc.connect(skidFilter);
        skidFilter.connect(audio.skidGain);
        audio.skidGain.connect(audio.master);
        audio.skidSrc.start();
        return true;
      } catch {
        return false;
      }
    },
    resume() {
      try {
        if (audio.ctx && audio.ctx.state === 'suspended') void audio.ctx.resume();
      } catch {
        // Silence never throws.
      }
    },
    // Called every frame while racing: speedRatio 0..1, drifting bool.
    update(speedRatio, drifting) {
      if (!audio.ctx || audio.muted) return;
      try {
        const t = audio.ctx.currentTime;
        audio.engineOsc.frequency.setTargetAtTime(55 + speedRatio * 165, t, 0.08);
        audio.engineGain.gain.setTargetAtTime(0.05 + speedRatio * 0.075, t, 0.1);
        audio.skidGain.gain.setTargetAtTime(drifting ? 0.09 : 0, t, 0.06);
      } catch {
        // Ignore.
      }
    },
    beep(freq, seconds, when = 0) {
      if (!audio.ctx || audio.muted) return;
      try {
        const t = audio.ctx.currentTime + when;
        const osc = audio.ctx.createOscillator();
        const gain = audio.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = freq;
        gain.gain.setValueAtTime(0.22, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
        osc.connect(gain);
        gain.connect(audio.master);
        osc.start(t);
        osc.stop(t + seconds + 0.02);
      } catch {
        // Ignore.
      }
    },
    countdown(final) {
      audio.beep(final ? 880 : 440, final ? 0.5 : 0.16);
    },
    thud() {
      if (!audio.ctx || audio.muted) return;
      try {
        const t = audio.ctx.currentTime;
        const osc = audio.ctx.createOscillator();
        const gain = audio.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(120, t);
        osc.frequency.exponentialRampToValueAtTime(45, t + 0.14);
        gain.gain.setValueAtTime(0.3, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
        osc.connect(gain);
        gain.connect(audio.master);
        osc.start(t);
        osc.stop(t + 0.18);
      } catch {
        // Ignore.
      }
    },
    fanfare() {
      // A short rising arpeggio for the finish.
      [523, 659, 784, 1047].forEach((f, i) => audio.beep(f, 0.35, i * 0.11));
    },
    toggleMute() {
      audio.muted = !audio.muted;
      if (audio.ctx && audio.master) {
        try {
          audio.master.gain.value = audio.muted ? 0 : 0.5;
        } catch {
          // Ignore.
        }
      }
      return audio.muted;
    },
  };
  return audio;
}
