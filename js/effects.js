/**
 * Effects Module - Synthwave Synth Studio
 * Provides vintage tape delay, algorithmic impulse reverb and tube overdrive/distortion.
 */

export class EffectsRack {
  constructor(audioCtx, destination) {
    this.ctx = audioCtx;
    this.dest = destination;

    // Input node to the FX Rack
    this.input = this.ctx.createGain();

    // 1. Overdrive / Distortion
    this.driveNode = this.ctx.createWaveShaper();
    this.driveWet = this.ctx.createGain();
    this.driveDry = this.ctx.createGain();
    this.driveAmount = 0; // 0 to 100
    this._updateDriveCurve(this.driveAmount);

    // 2. Tape Delay
    this.delayNode = this.ctx.createDelay(5.0);
    this.delayFeedback = this.ctx.createGain();
    this.delayFilter = this.ctx.createBiquadFilter(); // Tape saturation / dampening
    this.delayFilter.type = 'lowpass';
    this.delayFilter.frequency.value = 2800; // Warm 80s tape rolloff
    this.delayWet = this.ctx.createGain();
    this.delayDry = this.ctx.createGain();

    this.delayNode.delayTime.value = 0.35; // default 350ms
    this.delayFeedback.gain.value = 0.45;
    this.delayWet.gain.value = 0.3;
    this.delayDry.gain.value = 0.7;

    // Delay loop: Input -> Delay -> Filter -> Feedback -> Delay
    this.delayNode.connect(this.delayFilter);
    this.delayFilter.connect(this.delayFeedback);
    this.delayFeedback.connect(this.delayNode);

    // 3. Algorithmic Reverb
    this.convolver = this.ctx.createConvolver();
    this.reverbWet = this.ctx.createGain();
    this.reverbDry = this.ctx.createGain();
    this.reverbDecay = 2.5; // seconds
    this.reverbWet.gain.value = 0.35;
    this.reverbDry.gain.value = 0.65;
    this._generateReverbImpulse(this.reverbDecay);

    // Output node from FX Rack
    this.output = this.ctx.createGain();

    // --- Audio Graph Wiring ---
    // Stage 1: Input -> Drive Stage (Split to Dry and Wet)
    const driveOut = this.ctx.createGain();
    this.input.connect(this.driveDry);
    this.input.connect(this.driveNode);
    this.driveNode.connect(this.driveWet);
    this.driveDry.connect(driveOut);
    this.driveWet.connect(driveOut);

    // Stage 2: DriveOut -> Delay Stage
    const delayOut = this.ctx.createGain();
    driveOut.connect(this.delayDry);
    driveOut.connect(this.delayNode);
    this.delayNode.connect(this.delayWet);
    this.delayDry.connect(delayOut);
    this.delayWet.connect(delayOut);

    // Stage 3: DelayOut -> Reverb Stage
    delayOut.connect(this.reverbDry);
    delayOut.connect(this.convolver);
    this.convolver.connect(this.reverbWet);
    this.reverbDry.connect(this.output);
    this.reverbWet.connect(this.output);

    // Stage 4: Output -> Destination (Master Gain)
    this.output.connect(this.dest);
  }

  // --- Drive Controls ---
  setDrive(amount) {
    this.driveAmount = Math.max(0, Math.min(100, amount));
    this._updateDriveCurve(this.driveAmount);
    const mix = this.driveAmount / 100;
    const now = this.ctx.currentTime;
    this.driveWet.gain.setTargetAtTime(mix * 0.8, now, 0.02);
    this.driveDry.gain.setTargetAtTime(1 - (mix * 0.4), now, 0.02);
  }

  _updateDriveCurve(k) {
    if (k <= 0) {
      this.driveNode.curve = null;
      return;
    }
    const n_samples = 44100;
    const curve = new Float32Array(n_samples);
    const deg = Math.PI / 180;
    for (let i = 0; i < n_samples; ++i) {
      const x = (i * 2) / n_samples - 1;
      curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
    }
    this.driveNode.curve = curve;
  }

  // --- Delay Controls ---
  setDelayTime(seconds) {
    const val = Math.max(0.01, Math.min(1.5, seconds));
    this.delayNode.delayTime.setTargetAtTime(val, this.ctx.currentTime, 0.02);
  }

  setDelayFeedback(amount) {
    const val = Math.max(0, Math.min(0.9, amount));
    this.delayFeedback.gain.setTargetAtTime(val, this.ctx.currentTime, 0.02);
  }

  setDelayMix(wetFraction) {
    const wet = Math.max(0, Math.min(1, wetFraction));
    const now = this.ctx.currentTime;
    this.delayWet.gain.setTargetAtTime(wet, now, 0.02);
    this.delayDry.gain.setTargetAtTime(1 - (wet * 0.5), now, 0.02);
  }

  // --- Reverb Controls ---
  setReverbDecay(seconds) {
    this.reverbDecay = Math.max(0.2, Math.min(6.0, seconds));
    this._generateReverbImpulse(this.reverbDecay);
  }

  setReverbMix(wetFraction) {
    const wet = Math.max(0, Math.min(1, wetFraction));
    const now = this.ctx.currentTime;
    this.reverbWet.gain.setTargetAtTime(wet, now, 0.02);
    this.reverbDry.gain.setTargetAtTime(1 - (wet * 0.5), now, 0.02);
  }

  _generateReverbImpulse(decayDuration) {
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * decayDuration);
    const impulse = this.ctx.createBuffer(2, length, sampleRate);
    const left = impulse.getChannelData(0);
    const right = impulse.getChannelData(1);

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      // Exponential decay envelope with slight 80s gated tail
      const env = Math.exp(-3 * t / decayDuration);
      left[i] = (Math.random() * 2 - 1) * env;
      right[i] = (Math.random() * 2 - 1) * env;
    }

    this.convolver.buffer = impulse;
  }
}
