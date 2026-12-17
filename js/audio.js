class SynthAudio {
  constructor() {
    this.enabled = true;
    this.ctx = null;
  }

  ensureContext() {
    if (!this.enabled) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === "suspended") this.ctx.resume().catch(() => {});
    return this.ctx;
  }

  tone({ freq = 440, endFreq = null, type = "sine", duration = 0.12, gain = 0.08, delay = 0 }) {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== null) osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);

    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  step() {
    this.tone({ freq: 240, endFreq: 140, type: "triangle", duration: 0.06, gain: 0.045 });
  }

  wait() {
    this.tone({ freq: 330, endFreq: 310, type: "sine", duration: 0.08, gain: 0.03 });
  }

  core() {
    this.tone({ freq: 523.25, type: "sine", duration: 0.14, gain: 0.08 });
    this.tone({ freq: 659.25, type: "sine", duration: 0.16, gain: 0.08, delay: 0.06 });
    this.tone({ freq: 1046.5, type: "triangle", duration: 0.24, gain: 0.07, delay: 0.12 });
  }

  rewind() {
    this.tone({ freq: 220, endFreq: 880, type: "sawtooth", duration: 0.28, gain: 0.05 });
    this.tone({ freq: 880, endFreq: 330, type: "sine", duration: 0.35, gain: 0.07, delay: 0.1 });
  }

  emp() {
    this.tone({ freq: 190, endFreq: 42, type: "sawtooth", duration: 0.38, gain: 0.1 });
    this.tone({ freq: 720, endFreq: 180, type: "sine", duration: 0.25, gain: 0.05 });
  }

  decoy() {
    this.tone({ freq: 620, endFreq: 940, type: "sine", duration: 0.14, gain: 0.06 });
    this.tone({ freq: 480, endFreq: 760, type: "triangle", duration: 0.18, gain: 0.04, delay: 0.05 });
  }

  dash() {
    this.tone({ freq: 340, endFreq: 1120, type: "sine", duration: 0.15, gain: 0.07 });
    this.tone({ freq: 720, endFreq: 280, type: "triangle", duration: 0.14, gain: 0.05, delay: 0.04 });
  }

  oracle() {
    this.tone({ freq: 784, type: "sine", duration: 0.1, gain: 0.05 });
    this.tone({ freq: 987.77, type: "sine", duration: 0.14, gain: 0.05, delay: 0.07 });
  }

  switchClick() {
    this.tone({ freq: 440, endFreq: 660, type: "square", duration: 0.09, gain: 0.04 });
  }

  hit() {
    this.tone({ freq: 160, endFreq: 55, type: "sawtooth", duration: 0.32, gain: 0.11 });
    this.tone({ freq: 115, endFreq: 45, type: "square", duration: 0.28, gain: 0.06, delay: 0.04 });
  }

  victory() {
    [523.25, 659.25, 783.99, 1046.5].forEach((n, i) => {
      this.tone({ freq: n, type: "triangle", duration: 0.26, gain: 0.08, delay: i * 0.08 });
    });
  }
}

window.ChronoAudio = new SynthAudio();
