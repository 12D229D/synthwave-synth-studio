/**
 * Filter & LFO Module - Synthwave Synth Studio
 * Manages master resonant biquad filter and low-frequency modulation oscillator.
 */

export class FilterLfoModule {
  constructor(audioCtx) {
    this.ctx = audioCtx;

    // Filter Parameters
    this.type = 'lowpass';
    this.cutoff = 3500; // Hz
    this.resonance = 3.5; // Q
    this.envAmount = 2500; // Hz sweep depth

    // Filter Envelope Settings
    this.filterADSR = {
      attack: 0.05,
      decay: 0.25,
      sustain: 0.4,
      release: 0.4
    };

    // LFO Parameters
    this.lfoType = 'sine';
    this.lfoRate = 3.0; // Hz
    this.lfoDepth = 0.25; // 0 to 1
    this.lfoTarget = 'cutoff'; // 'cutoff', 'pitch', 'amp'

    // Real-time Master LFO Oscillator
    this.lfoNode = this.ctx.createOscillator();
    this.lfoNode.type = this.lfoType;
    this.lfoNode.frequency.setValueAtTime(this.lfoRate, this.ctx.currentTime);

    this.lfoGain = this.ctx.createGain();
    this.lfoGain.gain.setValueAtTime(this.lfoDepth * 1000, this.ctx.currentTime);

    this.lfoNode.connect(this.lfoGain);
    try {
      this.lfoNode.start();
    } catch (e) {
      // Ignored if suspended
    }
  }

  setFilterType(type) {
    this.type = type;
  }

  setCutoff(freq) {
    this.cutoff = Math.max(20, Math.min(20000, freq));
  }

  setResonance(q) {
    this.resonance = Math.max(0.1, Math.min(25, q));
  }

  setEnvAmount(amount) {
    this.envAmount = Math.max(-10000, Math.min(10000, amount));
  }

  setFilterADSR(a, d, s, r) {
    this.filterADSR = {
      attack: Math.max(0.005, a),
      decay: Math.max(0.01, d),
      sustain: Math.max(0.0, Math.min(1.0, s)),
      release: Math.max(0.01, r)
    };
  }

  // --- LFO Methods ---
  setLfoType(type) {
    this.lfoType = type;
    if (this.lfoNode) {
      this.lfoNode.type = type;
    }
  }

  setLfoRate(rateHz) {
    this.lfoRate = Math.max(0.1, Math.min(30, rateHz));
    if (this.lfoNode) {
      this.lfoNode.frequency.setTargetAtTime(this.lfoRate, this.ctx.currentTime, 0.02);
    }
  }

  setLfoDepth(depth) {
    this.lfoDepth = Math.max(0, Math.min(1, depth));
    this._updateLfoGain();
  }

  setLfoTarget(target) {
    this.lfoTarget = target;
    this._updateLfoGain();
  }

  _updateLfoGain() {
    if (!this.lfoGain) return;
    const now = this.ctx.currentTime;
    let multiplier = 1000;
    if (this.lfoTarget === 'pitch') {
      multiplier = 80; // +/- 80 cents or semitones detune
    } else if (this.lfoTarget === 'amp') {
      multiplier = 0.5;
    } else {
      multiplier = 2000; // filter cutoff modulation in Hz
    }
    this.lfoGain.gain.setTargetAtTime(this.lfoDepth * multiplier, now, 0.02);
  }
}
