/**
 * Sequencer Module - Synthwave Synth Studio
 * 16-Step Pattern Sequencer with Synthesized Vintage 80s Drum Machine & Synth Melodies.
 */

export class StepSequencer {
  constructor(audioCtx, synthEngine, destinationNode) {
    this.ctx = audioCtx;
    this.synth = synthEngine;
    this.dest = destinationNode;

    this.bpm = 124;
    this.totalSteps = 16;
    this.currentStep = 0;
    this.isPlaying = false;

    // Scheduler Timing
    this.lookahead = 25.0; // ms
    this.scheduleAheadTime = 0.1; // seconds
    this.nextNoteTime = 0.0;
    this.timerId = null;

    // Drum Tracks & Melody Grid: [stepIndex] -> boolean or note
    this.grid = {
      kick: new Array(16).fill(false),
      snare: new Array(16).fill(false),
      hihat: new Array(16).fill(false),
      tom: new Array(16).fill(false),
      synth: new Array(16).fill(null) // MIDI note or null
    };

    this.onStepHighlight = null; // Callback for UI animation
    this._loadDefaultPattern();
  }

  setBpm(newBpm) {
    this.bpm = Math.max(60, Math.min(220, newBpm));
  }

  _loadDefaultPattern() {
    // Classic 80s Four-on-the-floor Synthwave beat
    this.grid.kick = [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false];
    this.grid.snare = [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false];
    this.grid.hihat = [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true];
    this.grid.tom = [false, false, false, false, false, false, false, false, false, false, false, false, false, false, true, true];

    // Synth bassline arpeggio (Am: A2, C3, E3, G2...)
    this.grid.synth = [
      45, null, 45, 48,  45, null, 52, 45,
      43, null, 43, 47,  43, null, 50, 48
    ];
  }

  toggleDrumStep(track, stepIndex) {
    if (this.grid[track] && stepIndex >= 0 && stepIndex < 16) {
      this.grid[track][stepIndex] = !this.grid[track][stepIndex];
      return this.grid[track][stepIndex];
    }
    return false;
  }

  setSynthStep(stepIndex, midiNote) {
    if (stepIndex >= 0 && stepIndex < 16) {
      this.grid.synth[stepIndex] = midiNote;
    }
  }

  clear() {
    for (const track of ['kick', 'snare', 'hihat', 'tom']) {
      this.grid[track].fill(false);
    }
    this.grid.synth.fill(null);
  }

  randomize() {
    for (let i = 0; i < 16; i++) {
      this.grid.kick[i] = i % 4 === 0 || (Math.random() > 0.8);
      this.grid.snare[i] = (i === 4 || i === 12) || (Math.random() > 0.85);
      this.grid.hihat[i] = Math.random() > 0.2;
      this.grid.tom[i] = Math.random() > 0.88;

      if (Math.random() > 0.35) {
        // Pentatonic minor notes (A2, C3, D3, E3, G3)
        const notes = [45, 48, 50, 52, 55, 57];
        this.grid.synth[i] = notes[Math.floor(Math.random() * notes.length)];
      } else {
        this.grid.synth[i] = null;
      }
    }
  }

  start() {
    if (this.isPlaying) return;
    this.isPlaying = true;
    this.currentStep = 0;
    this.nextNoteTime = this.ctx.currentTime + 0.05;
    this._scheduler();
  }

  stop() {
    this.isPlaying = false;
    clearTimeout(this.timerId);
    this.currentStep = 0;
    if (typeof this.onStepHighlight === 'function') {
      this.onStepHighlight(-1);
    }
  }

  _scheduler() {
    if (!this.isPlaying) return;

    while (this.nextNoteTime < this.ctx.currentTime + this.scheduleAheadTime) {
      this._scheduleStep(this.currentStep, this.nextNoteTime);
      this._advanceStep();
    }

    this.timerId = setTimeout(() => this._scheduler(), this.lookahead);
  }

  _advanceStep() {
    // 16th notes: 1 beat = 60/BPM, 16th note = 0.25 * (60/BPM)
    const secondsPer16th = 0.25 * (60.0 / this.bpm);
    this.nextNoteTime += secondsPer16th;
    this.currentStep = (this.currentStep + 1) % this.totalSteps;
  }

  _scheduleStep(step, time) {
    // Visual trigger in sync
    const timeDelta = Math.max(0, (time - this.ctx.currentTime) * 1000);
    setTimeout(() => {
      if (this.isPlaying && typeof this.onStepHighlight === 'function') {
        this.onStepHighlight(step);
      }
    }, timeDelta);

    // Trigger Drums
    if (this.grid.kick[step]) this._playKick(time);
    if (this.grid.snare[step]) this._playSnare(time);
    if (this.grid.hihat[step]) this._playHiHat(time);
    if (this.grid.tom[step]) this._playTom(time);

    // Trigger Synth Note
    const synthNote = this.grid.synth[step];
    if (synthNote !== null && synthNote !== undefined) {
      setTimeout(() => {
        if (this.isPlaying) {
          this.synth.noteOn(synthNote, 0.85);
          setTimeout(() => {
            this.synth.noteOff(synthNote);
          }, 0.25 * (60000 / this.bpm) * 0.7);
        }
      }, timeDelta);
    }
  }

  // --- Synthesized 80s Drum Voices ---

  _playKick(time) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    // Pitch sweep: 150Hz -> 35Hz
    osc.frequency.setValueAtTime(160, time);
    osc.frequency.exponentialRampToValueAtTime(35, time + 0.12);

    // Gain envelope
    gain.gain.setValueAtTime(1.0, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.35);

    osc.connect(gain);
    gain.connect(this.dest);

    osc.start(time);
    osc.stop(time + 0.36);
  }

  _playSnare(time) {
    // 1. Noise burst
    const bufferSize = this.ctx.sampleRate * 0.2;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const noiseFilter = this.ctx.createBiquadFilter();
    noiseFilter.type = 'highpass';
    noiseFilter.frequency.value = 1000;

    const noiseEnvelope = this.ctx.createGain();
    noiseEnvelope.gain.setValueAtTime(1.0, time);
    noiseEnvelope.gain.exponentialRampToValueAtTime(0.01, time + 0.22);

    noise.connect(noiseFilter);
    noiseFilter.connect(noiseEnvelope);
    noiseEnvelope.connect(this.dest);

    // 2. Body Tone
    const osc = this.ctx.createOscillator();
    const oscEnvelope = this.ctx.createGain();

    osc.type = 'triangle';
    osc.frequency.setValueAtTime(220, time);
    osc.frequency.exponentialRampToValueAtTime(80, time + 0.1);

    oscEnvelope.gain.setValueAtTime(0.7, time);
    oscEnvelope.gain.exponentialRampToValueAtTime(0.01, time + 0.12);

    osc.connect(oscEnvelope);
    oscEnvelope.connect(this.dest);

    noise.start(time);
    osc.start(time);
    noise.stop(time + 0.23);
    osc.stop(time + 0.23);
  }

  _playHiHat(time) {
    // Filtered white noise with metallic snap
    const bufferSize = this.ctx.sampleRate * 0.08;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 8500;
    filter.Q.value = 4.0;

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.7, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.07);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(this.dest);

    noise.start(time);
    noise.stop(time + 0.08);
  }

  _playTom(time) {
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(260, time);
    osc.frequency.exponentialRampToValueAtTime(90, time + 0.22);

    gain.gain.setValueAtTime(0.85, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.25);

    osc.connect(gain);
    gain.connect(this.dest);

    osc.start(time);
    osc.stop(time + 0.26);
  }
}
