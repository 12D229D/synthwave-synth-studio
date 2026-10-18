/**
 * ==========================================================================
 * SYNTHWAVE SYNTH STUDIO - CORE ENGINE & WORKSTATION
 * Self-contained, zero-dependency Web Audio API Synthesizer & Sequencer.
 * Compatible with file:/// and http:// protocols (no CORS restrictions).
 * ==========================================================================
 */

(function () {
  'use strict';

  // --- 1. Audio Core ---
  class AudioCore {
    constructor() {
      this.ctx = null;
      this.masterGain = null;
      this.limiter = null;
      this.analyser = null;
      this.mediaStreamDest = null;
      this.mediaRecorder = null;
      this.recordedChunks = [];
      this.isRecording = false;
      this.onStateChangeCallbacks = [];
    }

    async init() {
      if (!this.ctx) {
        const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
        this.ctx = new AudioCtxClass({ latencyHint: 'interactive' });

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(0.8, this.ctx.currentTime);

        this.limiter = this.ctx.createDynamicsCompressor();
        this.limiter.threshold.setValueAtTime(-1.0, this.ctx.currentTime);
        this.limiter.knee.setValueAtTime(6.0, this.ctx.currentTime);
        this.limiter.ratio.setValueAtTime(16.0, this.ctx.currentTime);
        this.limiter.attack.setValueAtTime(0.003, this.ctx.currentTime);
        this.limiter.release.setValueAtTime(0.1, this.ctx.currentTime);

        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 2048;
        this.analyser.smoothingTimeConstant = 0.82;

        this.masterGain.connect(this.limiter);
        this.limiter.connect(this.analyser);
        this.analyser.connect(this.ctx.destination);

        if (this.ctx.createMediaStreamDestination) {
          try {
            this.mediaStreamDest = this.ctx.createMediaStreamDestination();
            this.limiter.connect(this.mediaStreamDest);
          } catch (e) {
            console.warn('MediaStreamDestination not supported');
          }
        }
      }

      if (this.ctx.state === 'suspended') {
        await this.ctx.resume();
      }

      return this.ctx;
    }

    setMasterVolume(val) {
      const clamped = Math.max(0, Math.min(1.2, val));
      if (this.masterGain && this.ctx) {
        this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
      }
    }

    startRecording() {
      if (!this.mediaStreamDest || this.isRecording || typeof MediaRecorder === 'undefined') return false;
      try {
        this.recordedChunks = [];
        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : 'audio/webm';

        this.mediaRecorder = new MediaRecorder(this.mediaStreamDest.stream, { mimeType });
        this.mediaRecorder.ondataavailable = (e) => {
          if (e.data && e.data.size > 0) this.recordedChunks.push(e.data);
        };
        this.mediaRecorder.start(100);
        this.isRecording = true;
        return true;
      } catch (err) {
        console.warn('Recording error:', err);
        return false;
      }
    }

    stopRecording() {
      if (!this.isRecording || !this.mediaRecorder) return null;
      return new Promise((resolve) => {
        this.mediaRecorder.onstop = () => {
          const blob = new Blob(this.recordedChunks, { type: this.mediaRecorder.mimeType });
          this.isRecording = false;
          resolve(blob);
        };
        this.mediaRecorder.stop();
      });
    }

    downloadRecording(blob, filename = 'synthwave-jam.webm') {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.style.display = 'none';
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
      }, 100);
    }
  }

  const audioCore = new AudioCore();

  // --- 2. Effects Rack ---
  class EffectsRack {
    constructor(audioCtx, destination) {
      this.ctx = audioCtx;
      this.dest = destination;

      this.input = this.ctx.createGain();

      // 1. Overdrive
      this.driveNode = this.ctx.createWaveShaper();
      this.driveWet = this.ctx.createGain();
      this.driveDry = this.ctx.createGain();
      this.driveAmount = 15;
      this._updateDriveCurve(this.driveAmount);

      // 2. Tape Delay
      this.delayNode = this.ctx.createDelay(3.0);
      this.delayFeedback = this.ctx.createGain();
      this.delayFilter = this.ctx.createBiquadFilter();
      this.delayFilter.type = 'lowpass';
      this.delayFilter.frequency.value = 2800;
      this.delayWet = this.ctx.createGain();
      this.delayDry = this.ctx.createGain();

      this.delayNode.delayTime.value = 0.35;
      this.delayFeedback.gain.value = 0.45;
      this.delayWet.gain.value = 0.3;
      this.delayDry.gain.value = 0.7;

      this.delayNode.connect(this.delayFilter);
      this.delayFilter.connect(this.delayFeedback);
      this.delayFeedback.connect(this.delayNode);

      // 3. Reverb
      this.convolver = this.ctx.createConvolver();
      this.reverbWet = this.ctx.createGain();
      this.reverbDry = this.ctx.createGain();
      this.reverbWet.gain.value = 0.35;
      this.reverbDry.gain.value = 0.65;
      this._initReverbBuffer(2.5);

      this.output = this.ctx.createGain();

      // Wiring
      const driveOut = this.ctx.createGain();
      this.input.connect(this.driveDry);
      this.input.connect(this.driveNode);
      this.driveNode.connect(this.driveWet);
      this.driveDry.connect(driveOut);
      this.driveWet.connect(driveOut);

      const delayOut = this.ctx.createGain();
      driveOut.connect(this.delayDry);
      driveOut.connect(this.delayNode);
      this.delayNode.connect(this.delayWet);
      this.delayDry.connect(delayOut);
      this.delayWet.connect(delayOut);

      delayOut.connect(this.reverbDry);
      delayOut.connect(this.convolver);
      this.convolver.connect(this.reverbWet);
      this.reverbDry.connect(this.output);
      this.reverbWet.connect(this.output);

      this.output.connect(this.dest);
    }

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

    setReverbDecay(seconds) {
      // Adjust wet balance and duration
      this.reverbWet.gain.setTargetAtTime(Math.min(1, seconds / 5), this.ctx.currentTime, 0.02);
    }

    setReverbMix(wetFraction) {
      const wet = Math.max(0, Math.min(1, wetFraction));
      const now = this.ctx.currentTime;
      this.reverbWet.gain.setTargetAtTime(wet, now, 0.02);
      this.reverbDry.gain.setTargetAtTime(1 - (wet * 0.5), now, 0.02);
    }

    _initReverbBuffer(decayDuration) {
      try {
        const sampleRate = this.ctx.sampleRate;
        const length = Math.floor(sampleRate * decayDuration);
        const impulse = this.ctx.createBuffer(2, length, sampleRate);
        const left = impulse.getChannelData(0);
        const right = impulse.getChannelData(1);

        for (let i = 0; i < length; i++) {
          const t = i / sampleRate;
          const env = Math.exp(-3 * t / decayDuration);
          left[i] = (Math.random() * 2 - 1) * env;
          right[i] = (Math.random() * 2 - 1) * env;
        }
        this.convolver.buffer = impulse;
      } catch (e) {
        console.warn('Reverb impulse setup warning:', e);
      }
    }
  }

  // --- 3. Filter & LFO Module ---
  class FilterLfoModule {
    constructor(audioCtx) {
      this.ctx = audioCtx;
      this.type = 'lowpass';
      this.cutoff = 3500;
      this.resonance = 3.5;
      this.envAmount = 2500;

      this.filterADSR = {
        attack: 0.05,
        decay: 0.25,
        sustain: 0.4,
        release: 0.4
      };

      this.lfoType = 'sine';
      this.lfoRate = 3.0;
      this.lfoDepth = 0.25;
      this.lfoTarget = 'cutoff';

      this.lfoNode = this.ctx.createOscillator();
      this.lfoNode.type = this.lfoType;
      this.lfoNode.frequency.setValueAtTime(this.lfoRate, this.ctx.currentTime);

      this.lfoGain = this.ctx.createGain();
      this.lfoGain.gain.setValueAtTime(this.lfoDepth * 1500, this.ctx.currentTime);

      this.lfoNode.connect(this.lfoGain);
      try {
        this.lfoNode.start();
      } catch (e) {}
    }

    setFilterType(type) { this.type = type; }
    setCutoff(freq) { this.cutoff = Math.max(20, Math.min(20000, freq)); }
    setResonance(q) { this.resonance = Math.max(0.1, Math.min(25, q)); }
    setEnvAmount(amount) { this.envAmount = Math.max(-10000, Math.min(10000, amount)); }

    setFilterADSR(a, d, s, r) {
      this.filterADSR = {
        attack: Math.max(0.005, a),
        decay: Math.max(0.01, d),
        sustain: Math.max(0.0, Math.min(1.0, s)),
        release: Math.max(0.01, r)
      };
    }

    setLfoType(type) {
      this.lfoType = type;
      if (this.lfoNode) this.lfoNode.type = type;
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
      let mult = 1500;
      if (this.lfoTarget === 'pitch') mult = 50;
      else if (this.lfoTarget === 'amp') mult = 0.4;
      this.lfoGain.gain.setTargetAtTime(this.lfoDepth * mult, now, 0.02);
    }
  }

  // --- 4. Synth Voice ---
  class SynthVoice {
    constructor(audioCtx, destinationNode, filterLfoModule) {
      this.ctx = audioCtx;
      this.dest = destinationNode;
      this.filterLfo = filterLfoModule;
      this.midiNote = null;
      this.isActive = false;
      this.isReleasing = false;
      this.startTime = 0;

      this.osc1 = null;
      this.osc2 = null;
      this.osc1Gain = null;
      this.osc2Gain = null;
      this.filter = null;
      this.voiceGain = null;
    }

    static midiToFreq(midi) {
      return 440 * Math.pow(2, (midi - 69) / 12);
    }

    start(midiNote, velocity, params) {
      this.midiNote = midiNote;
      const baseFreq = SynthVoice.midiToFreq(midiNote);
      this.isActive = true;
      this.isReleasing = false;
      const now = this.ctx.currentTime;
      this.startTime = now;

      this.osc1 = this.ctx.createOscillator();
      this.osc2 = this.ctx.createOscillator();
      this.osc1Gain = this.ctx.createGain();
      this.osc2Gain = this.ctx.createGain();
      this.filter = this.ctx.createBiquadFilter();
      this.voiceGain = this.ctx.createGain();

      this.osc1.type = params.osc1.type || 'sawtooth';
      this.osc2.type = params.osc2.type || 'square';

      const freq1 = baseFreq * Math.pow(2, (params.osc1.octave || 0) + (params.osc1.semitone || 0) / 12);
      const freq2 = baseFreq * Math.pow(2, (params.osc2.octave || 0) + (params.osc2.semitone || 0) / 12);

      this.osc1.frequency.setValueAtTime(freq1, now);
      this.osc2.frequency.setValueAtTime(freq2, now);
      this.osc1.detune.setValueAtTime(params.osc1.detune || 0, now);
      this.osc2.detune.setValueAtTime(params.osc2.detune || 0, now);

      const mix = params.oscMix !== undefined ? params.oscMix : 0.5;
      this.osc1Gain.gain.setValueAtTime((1 - mix) * velocity, now);
      this.osc2Gain.gain.setValueAtTime(mix * velocity, now);

      // Filter settings
      this.filter.type = this.filterLfo.type || 'lowpass';
      this.filter.Q.setValueAtTime(this.filterLfo.resonance, now);

      const baseCutoff = Math.max(30, Math.min(18000, this.filterLfo.cutoff));
      const envAmt = this.filterLfo.envAmount;
      const fADSR = this.filterLfo.filterADSR;

      const peakCutoff = Math.max(30, Math.min(18000, baseCutoff + envAmt));
      const sustainCutoff = Math.max(30, Math.min(18000, baseCutoff + (envAmt * fADSR.sustain)));

      this.filter.frequency.setValueAtTime(baseCutoff, now);
      this.filter.frequency.linearRampToValueAtTime(peakCutoff, now + fADSR.attack);
      this.filter.frequency.exponentialRampToValueAtTime(
        Math.max(30, sustainCutoff),
        now + fADSR.attack + fADSR.decay
      );

      // Amplitude ADSR
      const aADSR = params.ampADSR || { attack: 0.02, decay: 0.2, sustain: 0.7, release: 0.3 };
      const peakGain = Math.max(0.0001, velocity * 0.85);
      const sustainGain = Math.max(0.0001, peakGain * aADSR.sustain);

      this.voiceGain.gain.setValueAtTime(0.00001, now);
      this.voiceGain.gain.linearRampToValueAtTime(peakGain, now + Math.max(0.005, aADSR.attack));
      this.voiceGain.gain.exponentialRampToValueAtTime(
        sustainGain,
        now + Math.max(0.005, aADSR.attack) + Math.max(0.01, aADSR.decay)
      );

      // Connect LFO if target is cutoff or pitch
      try {
        if (this.filterLfo.lfoTarget === 'cutoff') {
          this.filterLfo.lfoGain.connect(this.filter.frequency);
        } else if (this.filterLfo.lfoTarget === 'pitch') {
          this.filterLfo.lfoGain.connect(this.osc1.detune);
          this.filterLfo.lfoGain.connect(this.osc2.detune);
        }
      } catch (e) {}

      // Wiring
      this.osc1.connect(this.osc1Gain);
      this.osc2.connect(this.osc2Gain);
      this.osc1Gain.connect(this.filter);
      this.osc2Gain.connect(this.filter);
      this.filter.connect(this.voiceGain);
      this.voiceGain.connect(this.dest);

      this.osc1.start(now);
      this.osc2.start(now);
    }

    release(params, onComplete) {
      if (!this.isActive || this.isReleasing) return;
      this.isReleasing = true;
      const now = this.ctx.currentTime;
      const aADSR = params.ampADSR || { release: 0.3 };
      const releaseTime = Math.max(0.02, aADSR.release);

      try {
        this.voiceGain.gain.cancelScheduledValues(now);
        this.voiceGain.gain.setValueAtTime(Math.max(0.0001, this.voiceGain.gain.value), now);
        this.voiceGain.gain.exponentialRampToValueAtTime(0.00001, now + releaseTime);
      } catch (e) {
        try {
          this.voiceGain.gain.linearRampToValueAtTime(0, now + releaseTime);
        } catch (e2) {}
      }

      const stopTime = now + releaseTime + 0.05;
      try {
        this.osc1.stop(stopTime);
        this.osc2.stop(stopTime);
      } catch (e) {}

      setTimeout(() => {
        this._teardown();
        if (typeof onComplete === 'function') onComplete(this);
      }, (releaseTime + 0.06) * 1000);
    }

    _teardown() {
      this.isActive = false;
      this.isReleasing = false;
      this.midiNote = null;

      try {
        if (this.osc1) { this.osc1.disconnect(); this.osc1 = null; }
        if (this.osc2) { this.osc2.disconnect(); this.osc2 = null; }
        if (this.osc1Gain) { this.osc1Gain.disconnect(); this.osc1Gain = null; }
        if (this.osc2Gain) { this.osc2Gain.disconnect(); this.osc2Gain = null; }
        if (this.filter) { this.filter.disconnect(); this.filter = null; }
        if (this.voiceGain) { this.voiceGain.disconnect(); this.voiceGain = null; }
      } catch (e) {}
    }
  }

  // --- 5. Synth Engine Coordinator ---
  class SynthEngine {
    constructor(audioCoreInstance) {
      this.audioCore = audioCoreInstance;
      this.maxVoices = 8;
      this.activeVoices = new Map();

      this.params = {
        osc1: { type: 'sawtooth', octave: 0, semitone: 0, detune: -6 },
        osc2: { type: 'square', octave: -1, semitone: 0, detune: 8 },
        oscMix: 0.45,
        ampADSR: { attack: 0.02, decay: 0.35, sustain: 0.65, release: 0.45 }
      };

      this.filterLfo = null;
      this.effects = null;
      this.synthBus = null;
      this.isInitialized = false;
    }

    async init() {
      if (this.isInitialized) return;
      const ctx = await this.audioCore.init();

      this.effects = new EffectsRack(ctx, this.audioCore.masterGain);

      this.synthBus = ctx.createGain();
      this.synthBus.gain.setValueAtTime(0.75, ctx.currentTime);
      this.synthBus.connect(this.effects.input);

      this.filterLfo = new FilterLfoModule(ctx);
      this.isInitialized = true;
    }

    async noteOn(midiNote, velocity = 0.9) {
      if (!this.isInitialized) await this.init();
      if (this.audioCore.ctx && this.audioCore.ctx.state === 'suspended') {
        await this.audioCore.ctx.resume();
      }

      if (this.activeVoices.has(midiNote)) {
        const existing = this.activeVoices.get(midiNote);
        existing.release(this.params);
        this.activeVoices.delete(midiNote);
      }

      if (this.activeVoices.size >= this.maxVoices) {
        let oldestNote = null;
        let oldestTime = Infinity;
        for (const [note, voice] of this.activeVoices.entries()) {
          if (voice.startTime < oldestTime) {
            oldestTime = voice.startTime;
            oldestNote = note;
          }
        }
        if (oldestNote !== null) {
          const stolen = this.activeVoices.get(oldestNote);
          stolen.release(this.params);
          this.activeVoices.delete(oldestNote);
        }
      }

      const voice = new SynthVoice(this.audioCore.ctx, this.synthBus, this.filterLfo);
      voice.start(midiNote, velocity, this.params);
      this.activeVoices.set(midiNote, voice);
      return voice;
    }

    noteOff(midiNote) {
      if (this.activeVoices.has(midiNote)) {
        const voice = this.activeVoices.get(midiNote);
        voice.release(this.params, (v) => {
          if (this.activeVoices.get(midiNote) === v) {
            this.activeVoices.delete(midiNote);
          }
        });
        this.activeVoices.delete(midiNote);
      }
    }

    setOsc1Type(type) { this.params.osc1.type = type; }
    setOsc1Octave(oct) { this.params.osc1.octave = parseInt(oct, 10); }
    setOsc1Semitone(semi) { this.params.osc1.semitone = parseInt(semi, 10); }
    setOsc1Detune(detune) { this.params.osc1.detune = parseFloat(detune); }

    setOsc2Type(type) { this.params.osc2.type = type; }
    setOsc2Octave(oct) { this.params.osc2.octave = parseInt(oct, 10); }
    setOsc2Semitone(semi) { this.params.osc2.semitone = parseInt(semi, 10); }
    setOsc2Detune(detune) { this.params.osc2.detune = parseFloat(detune); }

    setOscMix(mix) { this.params.oscMix = parseFloat(mix); }

    setAmpAttack(val) { this.params.ampADSR.attack = parseFloat(val); }
    setAmpDecay(val) { this.params.ampADSR.decay = parseFloat(val); }
    setAmpSustain(val) { this.params.ampADSR.sustain = parseFloat(val); }
    setAmpRelease(val) { this.params.ampADSR.release = parseFloat(val); }

    applyPreset(preset) {
      if (!preset) return;
      if (preset.osc1) Object.assign(this.params.osc1, preset.osc1);
      if (preset.osc2) Object.assign(this.params.osc2, preset.osc2);
      if (preset.oscMix !== undefined) this.params.oscMix = preset.oscMix;
      if (preset.ampADSR) Object.assign(this.params.ampADSR, preset.ampADSR);

      if (this.filterLfo && preset.filter) {
        if (preset.filter.type) this.filterLfo.setFilterType(preset.filter.type);
        if (preset.filter.cutoff !== undefined) this.filterLfo.setCutoff(preset.filter.cutoff);
        if (preset.filter.resonance !== undefined) this.filterLfo.setResonance(preset.filter.resonance);
        if (preset.filter.envAmount !== undefined) this.filterLfo.setEnvAmount(preset.filter.envAmount);
        if (preset.filter.filterADSR) {
          const f = preset.filter.filterADSR;
          this.filterLfo.setFilterADSR(f.attack, f.decay, f.sustain, f.release);
        }
      }
      if (this.filterLfo && preset.lfo) {
        if (preset.lfo.type) this.filterLfo.setLfoType(preset.lfo.type);
        if (preset.lfo.rate !== undefined) this.filterLfo.setLfoRate(preset.lfo.rate);
        if (preset.lfo.depth !== undefined) this.filterLfo.setLfoDepth(preset.lfo.depth);
        if (preset.lfo.target) this.filterLfo.setLfoTarget(preset.lfo.target);
      }
      if (this.effects && preset.effects) {
        if (preset.effects.drive !== undefined) this.effects.setDrive(preset.effects.drive);
        if (preset.effects.delayTime !== undefined) this.effects.setDelayTime(preset.effects.delayTime);
        if (preset.effects.delayFeedback !== undefined) this.effects.setDelayFeedback(preset.effects.delayFeedback);
        if (preset.effects.delayMix !== undefined) this.effects.setDelayMix(preset.effects.delayMix);
        if (preset.effects.reverbDecay !== undefined) this.effects.setReverbDecay(preset.effects.reverbDecay);
        if (preset.effects.reverbMix !== undefined) this.effects.setReverbMix(preset.effects.reverbMix);
      }
    }
  }

  // --- 6. Audio Visualizer ---
  class AudioVisualizer {
    constructor(canvasElement, analyserNode) {
      this.canvas = canvasElement;
      this.ctx = this.canvas.getContext('2d');
      this.analyser = analyserNode;
      this.mode = 'waveform';
      this.isRunning = false;
      this.animFrameId = null;

      this.bufferLength = this.analyser.frequencyBinCount;
      this.timeData = new Uint8Array(this.bufferLength);
      this.freqData = new Uint8Array(this.bufferLength);

      this._setupCanvas();
      window.addEventListener('resize', () => this._setupCanvas());
    }

    _setupCanvas() {
      const dpr = window.devicePixelRatio || 1;
      const rect = (this.canvas && typeof this.canvas.getBoundingClientRect === 'function')
        ? this.canvas.getBoundingClientRect()
        : { width: 640, height: 180 };
      this.width = (rect && rect.width) ? rect.width : 640;
      this.height = (rect && rect.height) ? rect.height : 180;
      if (this.canvas) {
        this.canvas.width = this.width * dpr;
        this.canvas.height = this.height * dpr;
      }
      if (this.ctx && typeof this.ctx.scale === 'function') {
        this.ctx.scale(dpr, dpr);
      }
    }

    toggleMode() {
      this.mode = this.mode === 'waveform' ? 'spectrum' : 'waveform';
      return this.mode;
    }

    start() {
      if (this.isRunning) return;
      this.isRunning = true;
      this._loop();
    }

    _loop() {
      if (!this.isRunning) return;
      this._render();
      const raf = (typeof window !== 'undefined' && window.requestAnimationFrame)
        ? window.requestAnimationFrame
        : (cb) => setTimeout(cb, 16);
      this.animFrameId = raf(() => this._loop());
    }

    _render() {
      const w = this.width;
      const h = this.height;

      this.ctx.fillStyle = 'rgba(12, 10, 24, 0.28)';
      this.ctx.fillRect(0, 0, w, h);

      // Grid
      this.ctx.save();
      this.ctx.strokeStyle = 'rgba(0, 255, 234, 0.08)';
      this.ctx.lineWidth = 1;
      for (let r = 1; r < 6; r++) {
        const y = (h / 6) * r;
        this.ctx.beginPath();
        this.ctx.moveTo(0, y);
        this.ctx.lineTo(w, y);
        this.ctx.stroke();
      }
      for (let c = 1; c < 8; c++) {
        const x = (w / 8) * c;
        this.ctx.beginPath();
        this.ctx.moveTo(x, 0);
        this.ctx.lineTo(x, h);
        this.ctx.stroke();
      }
      if (!this.ctx || !this.analyser) return;

      if (this.mode === 'waveform') {
        if (typeof this.analyser.getByteTimeDomainData === 'function') {
          this.analyser.getByteTimeDomainData(this.timeData);
        }
        this.ctx.save();
        this.ctx.lineWidth = 2.5;
        this.ctx.shadowBlur = 12;
        this.ctx.shadowColor = '#00ffe5';
        this.ctx.strokeStyle = '#00ffe5';
        this.ctx.beginPath();
        const slice = w / this.bufferLength;
        let x = 0;
        for (let i = 0; i < this.bufferLength; i++) {
          const v = this.timeData[i] / 128.0;
          const y = (v * h) / 2;
          if (i === 0) this.ctx.moveTo(x, y);
          else this.ctx.lineTo(x, y);
          x += slice;
        }
        this.ctx.stroke();

        this.ctx.lineWidth = 1.0;
        this.ctx.strokeStyle = '#ffffff';
        this.ctx.stroke();
        this.ctx.restore();
      } else {
        if (typeof this.analyser.getByteFrequencyData === 'function') {
          this.analyser.getByteFrequencyData(this.freqData);
        }
        this.ctx.save();
        const bars = 64;
        const barW = (w / bars) - 2;
        const step = Math.floor(this.bufferLength / (bars * 2));
        for (let i = 0; i < bars; i++) {
          const val = this.freqData[i * step] || 0;
          const barH = (val / 255) * (h * 0.85);
          const x = i * (barW + 2);
          const y = h - barH;

          const grad = this.ctx.createLinearGradient(0, h, 0, y);
          grad.addColorStop(0, '#ff007f');
          grad.addColorStop(0.5, '#bd00ff');
          grad.addColorStop(1, '#00ffe5');

          this.ctx.fillStyle = grad;
          this.ctx.shadowBlur = 8;
          this.ctx.shadowColor = '#bd00ff';
          this.ctx.fillRect(x, y, barW, barH);
        }
        this.ctx.restore();
      }
    }
  }

  // --- 7. Virtual Keyboard ---
  class VirtualKeyboard {
    constructor(containerElement, onNoteOn, onNoteOff) {
      this.container = containerElement;
      this.onNoteOn = onNoteOn;
      this.onNoteOff = onNoteOff;
      this.baseOctave = 3;
      this.activeMidiNotes = new Set();
      this.isMouseDown = false;

      this.keyMap = {
        'z': 0, 's': 1, 'x': 2, 'd': 3, 'c': 4, 'v': 5, 'g': 6, 'b': 7, 'h': 8, 'n': 9, 'j': 10, 'm': 11,
        'q': 12, '2': 13, 'w': 14, '3': 15, 'e': 16, 'r': 17, '5': 18, 't': 19, '6': 20, 'y': 21, '7': 22, 'u': 23, 'i': 24
      };

      this.activeKeyElements = new Map();
      this._renderKeys();
      this._attachEvents();
    }

    setOctave(octave) {
      this.baseOctave = Math.max(1, Math.min(6, octave));
      this._updateKeyLabels();
    }
    octaveUp() { this.setOctave(this.baseOctave + 1); return this.baseOctave; }
    octaveDown() { this.setOctave(this.baseOctave - 1); return this.baseOctave; }

    _renderKeys() {
      if (!this.container) return;
      this.container.innerHTML = '';
      const layout = [
        { name: 'C', isBlack: false, offset: 0, qwerty: 'Z' },
        { name: 'C#', isBlack: true, offset: 1, qwerty: 'S' },
        { name: 'D', isBlack: false, offset: 2, qwerty: 'X' },
        { name: 'D#', isBlack: true, offset: 3, qwerty: 'D' },
        { name: 'E', isBlack: false, offset: 4, qwerty: 'C' },
        { name: 'F', isBlack: false, offset: 5, qwerty: 'V' },
        { name: 'F#', isBlack: true, offset: 6, qwerty: 'G' },
        { name: 'G', isBlack: false, offset: 7, qwerty: 'B' },
        { name: 'G#', isBlack: true, offset: 8, qwerty: 'H' },
        { name: 'A', isBlack: false, offset: 9, qwerty: 'N' },
        { name: 'A#', isBlack: true, offset: 10, qwerty: 'J' },
        { name: 'B', isBlack: false, offset: 11, qwerty: 'M' },
        { name: 'C', isBlack: false, offset: 12, qwerty: 'Q' },
        { name: 'C#', isBlack: true, offset: 13, qwerty: '2' },
        { name: 'D', isBlack: false, offset: 14, qwerty: 'W' },
        { name: 'D#', isBlack: true, offset: 15, qwerty: '3' },
        { name: 'E', isBlack: false, offset: 16, qwerty: 'E' },
        { name: 'F', isBlack: false, offset: 17, qwerty: 'R' },
        { name: 'F#', isBlack: true, offset: 18, qwerty: '5' },
        { name: 'G', isBlack: false, offset: 19, qwerty: 'T' },
        { name: 'G#', isBlack: true, offset: 20, qwerty: '6' },
        { name: 'A', isBlack: false, offset: 21, qwerty: 'Y' },
        { name: 'A#', isBlack: true, offset: 22, qwerty: '7' },
        { name: 'B', isBlack: false, offset: 23, qwerty: 'U' },
        { name: 'C', isBlack: false, offset: 24, qwerty: 'I' }
      ];

      const baseMidi = (this.baseOctave + 1) * 12;
      layout.forEach(k => {
        const el = document.createElement('div');
        const midi = baseMidi + k.offset;
        el.className = `synth-key ${k.isBlack ? 'black-key' : 'white-key'}`;
        el.dataset.midi = midi;
        el.dataset.offset = k.offset;

        const label = document.createElement('span');
        label.className = 'key-label';
        label.textContent = k.qwerty;
        el.appendChild(label);

        const noteName = document.createElement('span');
        noteName.className = 'note-name';
        noteName.textContent = k.name;
        el.appendChild(noteName);

        this.container.appendChild(el);
        this.activeKeyElements.set(midi, el);
      });
    }

    _updateKeyLabels() {
      const baseMidi = (this.baseOctave + 1) * 12;
      this.activeKeyElements.clear();
      const keys = this.container.querySelectorAll('.synth-key');
      keys.forEach(el => {
        const offset = parseInt(el.dataset.offset, 10);
        const newMidi = baseMidi + offset;
        el.dataset.midi = newMidi;
        this.activeKeyElements.set(newMidi, el);
      });
    }

    _attachEvents() {
      this.container.addEventListener('mousedown', (e) => {
        const key = e.target.closest('.synth-key');
        if (!key) return;
        this.isMouseDown = true;
        this._pressNote(parseInt(key.dataset.midi, 10));
      });

      window.addEventListener('mouseup', () => {
        if (this.isMouseDown) {
          this.isMouseDown = false;
          this._releaseAllNotes();
        }
      });

      this.container.addEventListener('mouseover', (e) => {
        if (!this.isMouseDown) return;
        const key = e.target.closest('.synth-key');
        if (!key) return;
        this._releaseAllNotes();
        this._pressNote(parseInt(key.dataset.midi, 10));
      });

      this.container.addEventListener('touchstart', (e) => {
        e.preventDefault();
        const touch = e.touches[0];
        const key = document.elementFromPoint(touch.clientX, touch.clientY)?.closest('.synth-key');
        if (key) this._pressNote(parseInt(key.dataset.midi, 10));
      }, { passive: false });

      this.container.addEventListener('touchend', (e) => {
        e.preventDefault();
        this._releaseAllNotes();
      }, { passive: false });

      window.addEventListener('keydown', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.repeat) return;
        const key = e.key.toLowerCase();
        if (this.keyMap[key] !== undefined) {
          const baseMidi = (this.baseOctave + 1) * 12;
          this._pressNote(baseMidi + this.keyMap[key]);
        } else if (key === 'arrowup') {
          this.octaveUp();
          const octDisplay = document.getElementById('current-octave-val');
          if (octDisplay) octDisplay.textContent = `C${this.baseOctave}-C${this.baseOctave + 2}`;
        } else if (key === 'arrowdown') {
          this.octaveDown();
          const octDisplay = document.getElementById('current-octave-val');
          if (octDisplay) octDisplay.textContent = `C${this.baseOctave}-C${this.baseOctave + 2}`;
        }
      });

      window.addEventListener('keyup', (e) => {
        if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
        const key = e.key.toLowerCase();
        if (this.keyMap[key] !== undefined) {
          const baseMidi = (this.baseOctave + 1) * 12;
          this._releaseNote(baseMidi + this.keyMap[key]);
        }
      });
    }

    _pressNote(midi) {
      if (this.activeMidiNotes.has(midi)) return;
      this.activeMidiNotes.add(midi);
      const el = this.activeKeyElements.get(midi);
      if (el) el.classList.add('active');
      if (typeof this.onNoteOn === 'function') this.onNoteOn(midi);
    }

    _releaseNote(midi) {
      if (!this.activeMidiNotes.has(midi)) return;
      this.activeMidiNotes.delete(midi);
      const el = this.activeKeyElements.get(midi);
      if (el) el.classList.remove('active');
      if (typeof this.onNoteOff === 'function') this.onNoteOff(midi);
    }

    _releaseAllNotes() {
      this.activeMidiNotes.forEach(midi => {
        const el = this.activeKeyElements.get(midi);
        if (el) el.classList.remove('active');
        if (typeof this.onNoteOff === 'function') this.onNoteOff(midi);
      });
      this.activeMidiNotes.clear();
    }

    highlightNote(midi, isActive) {
      const el = this.activeKeyElements.get(midi);
      if (el) {
        if (isActive) el.classList.add('active');
        else el.classList.remove('active');
      }
    }
  }

  // --- 8. Step Sequencer ---
  class StepSequencer {
    constructor(audioCtx, synthEngine, destinationNode) {
      this.ctx = audioCtx;
      this.synth = synthEngine;
      this.dest = destinationNode;

      this.bpm = 124;
      this.totalSteps = 16;
      this.currentStep = 0;
      this.isPlaying = false;

      this.lookahead = 25.0;
      this.scheduleAheadTime = 0.1;
      this.nextNoteTime = 0.0;
      this.timerId = null;

      this.grid = {
        kick: [true, false, false, false, true, false, false, false, true, false, false, false, true, false, false, false],
        snare: [false, false, false, false, true, false, false, false, false, false, false, false, true, false, false, false],
        hihat: [true, true, true, true, true, true, true, true, true, true, true, true, true, true, true, true],
        tom: [false, false, false, false, false, false, false, false, false, false, false, false, false, false, true, true],
        synth: [45, null, 45, 48, 45, null, 52, 45, 43, null, 43, 47, 43, null, 50, 48]
      };

      this.onStepHighlight = null;
    }

    setBpm(newBpm) {
      this.bpm = Math.max(60, Math.min(220, newBpm));
    }

    toggleDrumStep(track, stepIndex) {
      if (this.grid[track] && stepIndex >= 0 && stepIndex < 16) {
        this.grid[track][stepIndex] = !this.grid[track][stepIndex];
        return this.grid[track][stepIndex];
      }
      return false;
    }

    clear() {
      for (const t of ['kick', 'snare', 'hihat', 'tom']) this.grid[t].fill(false);
      this.grid.synth.fill(null);
    }

    randomize() {
      for (let i = 0; i < 16; i++) {
        this.grid.kick[i] = i % 4 === 0 || Math.random() > 0.8;
        this.grid.snare[i] = i === 4 || i === 12 || Math.random() > 0.85;
        this.grid.hihat[i] = Math.random() > 0.2;
        this.grid.tom[i] = Math.random() > 0.88;
        this.grid.synth[i] = Math.random() > 0.35 ? [45, 48, 50, 52, 55][Math.floor(Math.random() * 5)] : null;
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
      if (typeof this.onStepHighlight === 'function') this.onStepHighlight(-1);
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
      const secondsPer16th = 0.25 * (60.0 / this.bpm);
      this.nextNoteTime += secondsPer16th;
      this.currentStep = (this.currentStep + 1) % this.totalSteps;
    }

    _scheduleStep(step, time) {
      const delta = Math.max(0, (time - this.ctx.currentTime) * 1000);
      setTimeout(() => {
        if (this.isPlaying && typeof this.onStepHighlight === 'function') {
          this.onStepHighlight(step);
        }
      }, delta);

      if (this.grid.kick[step]) this._playKick(time);
      if (this.grid.snare[step]) this._playSnare(time);
      if (this.grid.hihat[step]) this._playHiHat(time);
      if (this.grid.tom[step]) this._playTom(time);

      const note = this.grid.synth[step];
      if (note !== null) {
        setTimeout(() => {
          if (this.isPlaying) {
            this.synth.noteOn(note, 0.85);
            setTimeout(() => { this.synth.noteOff(note); }, 0.25 * (60000 / this.bpm) * 0.7);
          }
        }, delta);
      }
    }

    _playKick(time) {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.frequency.setValueAtTime(160, time);
      osc.frequency.exponentialRampToValueAtTime(35, time + 0.12);
      gain.gain.setValueAtTime(1.0, time);
      gain.gain.exponentialRampToValueAtTime(0.001, time + 0.35);
      osc.connect(gain);
      gain.connect(this.dest);
      osc.start(time);
      osc.stop(time + 0.36);
    }

    _playSnare(time) {
      const bufferSize = this.ctx.sampleRate * 0.2;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

      const noise = this.ctx.createBufferSource();
      noise.buffer = buffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'highpass';
      filter.frequency.value = 1000;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(1.0, time);
      gain.gain.exponentialRampToValueAtTime(0.01, time + 0.2);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(this.dest);

      const osc = this.ctx.createOscillator();
      const oscGain = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(220, time);
      osc.frequency.exponentialRampToValueAtTime(80, time + 0.1);
      oscGain.gain.setValueAtTime(0.7, time);
      oscGain.gain.exponentialRampToValueAtTime(0.01, time + 0.12);

      osc.connect(oscGain);
      oscGain.connect(this.dest);

      noise.start(time);
      osc.start(time);
      noise.stop(time + 0.22);
      osc.stop(time + 0.22);
    }

    _playHiHat(time) {
      const bufferSize = this.ctx.sampleRate * 0.08;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < bufferSize; i++) data[i] = Math.random() * 2 - 1;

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

  // --- 9. Web MIDI Integration ---
  class MidiManager {
    constructor(onNoteOn, onNoteOff, onStatusChange) {
      this.onNoteOn = onNoteOn;
      this.onNoteOff = onNoteOff;
      this.onStatusChange = onStatusChange;
      this.midiAccess = null;
    }

    async init() {
      if (!navigator.requestMIDIAccess) {
        this._updateStatus('Web MIDI no disponible en este navegador');
        return;
      }
      try {
        this.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
        this._bindInputs();
        this.midiAccess.onstatechange = () => this._bindInputs();
      } catch (e) {
        this._updateStatus('Sin permisos MIDI');
      }
    }

    _bindInputs() {
      if (!this.midiAccess) return;
      const names = [];
      for (const input of this.midiAccess.inputs.values()) {
        names.push(input.name || 'MIDI');
        input.onmidimessage = (msg) => {
          const [status, data1, data2] = msg.data;
          const cmd = status >> 4;
          if (cmd === 0x9) {
            if (data2 > 0) this.onNoteOn(data1, data2 / 127);
            else this.onNoteOff(data1);
          } else if (cmd === 0x8) {
            this.onNoteOff(data1);
          }
        };
      }
      if (names.length > 0) this._updateStatus('Conectado: ' + names.join(', '));
      else this._updateStatus('Sin controladores MIDI');
    }

    _updateStatus(txt) {
      if (typeof this.onStatusChange === 'function') this.onStatusChange(txt);
    }
  }

  // --- 10. Presets ---
  const FACTORY_PRESETS = {
    'blade-runner-lead': {
      name: 'Blade Runner Lead',
      osc1: { type: 'sawtooth', octave: 0, semitone: 0, detune: -8 },
      osc2: { type: 'sawtooth', octave: 0, semitone: 0, detune: 8 },
      oscMix: 0.5,
      filter: { type: 'lowpass', cutoff: 2800, resonance: 3.2, envAmount: 1800, filterADSR: { attack: 0.05, decay: 0.3, sustain: 0.5, release: 0.6 } },
      ampADSR: { attack: 0.04, decay: 0.3, sustain: 0.7, release: 0.5 },
      lfo: { type: 'sine', rate: 4.8, depth: 0.15, target: 'pitch' },
      effects: { drive: 15, delayTime: 0.38, delayFeedback: 0.55, delayMix: 0.45, reverbDecay: 3.5, reverbMix: 0.5 }
    },
    'cyberpunk-bass': {
      name: 'Cyberpunk Bass',
      osc1: { type: 'sawtooth', octave: -1, semitone: 0, detune: -4 },
      osc2: { type: 'square', octave: -2, semitone: 0, detune: 4 },
      oscMix: 0.4,
      filter: { type: 'lowpass', cutoff: 1100, resonance: 5.5, envAmount: 3500, filterADSR: { attack: 0.01, decay: 0.18, sustain: 0.2, release: 0.2 } },
      ampADSR: { attack: 0.01, decay: 0.22, sustain: 0.4, release: 0.25 },
      lfo: { type: 'triangle', rate: 0.5, depth: 0.1, target: 'cutoff' },
      effects: { drive: 45, delayTime: 0.25, delayFeedback: 0.2, delayMix: 0.15, reverbDecay: 1.2, reverbMix: 0.2 }
    },
    'neon-dreams-pad': {
      name: 'Neon Dreams Pad',
      osc1: { type: 'sawtooth', octave: 0, semitone: 0, detune: -10 },
      osc2: { type: 'triangle', octave: 1, semitone: 0, detune: 10 },
      oscMix: 0.5,
      filter: { type: 'lowpass', cutoff: 2200, resonance: 2.0, envAmount: 1200, filterADSR: { attack: 0.45, decay: 0.6, sustain: 0.8, release: 0.9 } },
      ampADSR: { attack: 0.5, decay: 0.6, sustain: 0.85, release: 0.95 },
      lfo: { type: 'sine', rate: 1.8, depth: 0.4, target: 'cutoff' },
      effects: { drive: 5, delayTime: 0.45, delayFeedback: 0.6, delayMix: 0.4, reverbDecay: 4.2, reverbMix: 0.65 }
    },
    'outrun-1986-brass': {
      name: 'Outrun 1986 Brass',
      osc1: { type: 'sawtooth', octave: 0, semitone: 0, detune: -3 },
      osc2: { type: 'sawtooth', octave: 0, semitone: 0, detune: 12 },
      oscMix: 0.5,
      filter: { type: 'lowpass', cutoff: 1400, resonance: 4.5, envAmount: 4500, filterADSR: { attack: 0.08, decay: 0.35, sustain: 0.35, release: 0.4 } },
      ampADSR: { attack: 0.05, decay: 0.3, sustain: 0.6, release: 0.35 },
      lfo: { type: 'triangle', rate: 3.2, depth: 0.1, target: 'cutoff' },
      effects: { drive: 20, delayTime: 0.32, delayFeedback: 0.4, delayMix: 0.3, reverbDecay: 2.2, reverbMix: 0.4 }
    },
    'chiptune-arcade': {
      name: 'Chiptune Arcade Arp',
      osc1: { type: 'square', octave: 0, semitone: 0, detune: 0 },
      osc2: { type: 'square', octave: 1, semitone: 0, detune: 0 },
      oscMix: 0.3,
      filter: { type: 'lowpass', cutoff: 12000, resonance: 1.0, envAmount: 0, filterADSR: { attack: 0.005, decay: 0.1, sustain: 0.8, release: 0.1 } },
      ampADSR: { attack: 0.005, decay: 0.12, sustain: 0.5, release: 0.1 },
      lfo: { type: 'square', rate: 8.0, depth: 0.0, target: 'pitch' },
      effects: { drive: 10, delayTime: 0.18, delayFeedback: 0.3, delayMix: 0.25, reverbDecay: 0.8, reverbMix: 0.15 }
    }
  };

  class PresetManager {
    constructor(synthEngine) {
      this.synth = synthEngine;
      this.storageKey = 'synthwave_studio_custom_presets';
    }

    loadPreset(id) {
      if (FACTORY_PRESETS[id]) {
        this.synth.applyPreset(FACTORY_PRESETS[id]);
        return FACTORY_PRESETS[id];
      }
      const custom = this.getCustomPresets();
      if (custom[id]) {
        this.synth.applyPreset(custom[id]);
        return custom[id];
      }
      return null;
    }

    getCustomPresets() {
      try {
        const s = localStorage.getItem(this.storageKey);
        return s ? JSON.parse(s) : {};
      } catch (e) {
        return {};
      }
    }

    saveCustomPreset(name, currentSettings) {
      const custom = this.getCustomPresets();
      const id = 'custom-' + Date.now();
      custom[id] = { name: name || 'Mi Preset', ...currentSettings };
      try {
        localStorage.setItem(this.storageKey, JSON.stringify(custom));
        return id;
      } catch (e) {
        return null;
      }
    }
  }

  // --- 11. Application Controller ---
  class SynthwaveApp {
    constructor() {
      this.synth = new SynthEngine(audioCore);
      this.visualizer = null;
      this.keyboard = null;
      this.sequencer = null;
      this.midi = null;
      this.presetManager = null;
      this.isRecording = false;
      this.activated = false;
    }

    init() {
      const pianoContainer = document.getElementById('piano-keyboard');
      this.keyboard = new VirtualKeyboard(
        pianoContainer,
        (midi) => {
          this.ensureAudioStarted();
          this.synth.noteOn(midi);
        },
        (midi) => this.synth.noteOff(midi)
      );

      this.presetManager = new PresetManager(this.synth);
      this._populatePresetDropdown();
      this._bindControls();

      this.midi = new MidiManager(
        (midi, vel) => {
          this.ensureAudioStarted();
          this.synth.noteOn(midi, vel);
          this.keyboard.highlightNote(midi, true);
        },
        (midi) => {
          this.synth.noteOff(midi);
          this.keyboard.highlightNote(midi, false);
        },
        (status) => {
          const el = document.getElementById('midi-status');
          if (el) el.textContent = status;
        }
      );
      this.midi.init();

      // Start Audio Handlers
      const activate = async (e) => {
        if (e) e.stopPropagation();
        await this.ensureAudioStarted();
      };

      const overlay = document.getElementById('audio-start-overlay');
      const startBtn = document.getElementById('btn-start-audio');
      const powerBtn = document.getElementById('btn-power');

      if (overlay) overlay.addEventListener('click', activate);
      if (startBtn) startBtn.addEventListener('click', activate);
      if (powerBtn) powerBtn.addEventListener('click', activate);

      // Dismiss overlay on any keypress
      window.addEventListener('keydown', () => this.ensureAudioStarted(), { once: true });

      // Initial preset sync
      this._loadPreset('blade-runner-lead');
    }

    async ensureAudioStarted() {
      if (this.activated) {
        if (audioCore.ctx && audioCore.ctx.state === 'suspended') {
          await audioCore.ctx.resume();
        }
        return;
      }

      this.activated = true;
      try {
        await this.synth.init();

        if (!this.visualizer) {
          const canvas = document.getElementById('oscilloscope-canvas');
          if (canvas) {
            this.visualizer = new AudioVisualizer(canvas, audioCore.analyser);
            this.visualizer.start();
          }
        }

        if (!this.sequencer) {
          this.sequencer = new StepSequencer(audioCore.ctx, this.synth, audioCore.masterGain);
          this._bindSequencerUI();
        }

        const overlay = document.getElementById('audio-start-overlay');
        if (overlay) {
          overlay.classList.add('hidden');
          setTimeout(() => { overlay.style.display = 'none'; }, 300);
        }

        const powerBtn = document.getElementById('btn-power');
        if (powerBtn) {
          powerBtn.classList.add('active');
          powerBtn.textContent = 'PWR ON';
        }

        this.showToast('Audio Engine Activo (44.1kHz / 24-bit)');
      } catch (err) {
        console.error('Audio init error:', err);
        const overlay = document.getElementById('audio-start-overlay');
        if (overlay) overlay.style.display = 'none';
      }
    }

    _bindControls() {
      const masterVol = document.getElementById('master-volume');
      if (masterVol) {
        masterVol.addEventListener('input', (e) => {
          const val = parseFloat(e.target.value);
          audioCore.setMasterVolume(val);
          const valDisplay = document.getElementById('master-volume-val');
          if (valDisplay) valDisplay.textContent = Math.round(val * 100) + '%';
        });
      }

      const recBtn = document.getElementById('btn-record');
      if (recBtn) {
        recBtn.addEventListener('click', async () => {
          await this.ensureAudioStarted();
          if (!this.isRecording) {
            if (audioCore.startRecording()) {
              this.isRecording = true;
              recBtn.classList.add('recording');
              recBtn.textContent = 'STOP REC';
              this.showToast('Grabando audio...');
            }
          } else {
            recBtn.classList.remove('recording');
            recBtn.textContent = 'GRABAR';
            const blob = await audioCore.stopRecording();
            this.isRecording = false;
            if (blob) {
              audioCore.downloadRecording(blob, `synthwave-track-${Date.now()}.webm`);
              this.showToast('Grabación guardada');
            }
          }
        });
      }

      const btnScope = document.getElementById('btn-scope-mode');
      if (btnScope) {
        btnScope.addEventListener('click', () => {
          if (this.visualizer) {
            const m = this.visualizer.toggleMode();
            btnScope.textContent = m === 'waveform' ? 'MODO: OSC' : 'MODO: FFT';
          }
        });
      }

      const btnOctDown = document.getElementById('btn-oct-down');
      const btnOctUp = document.getElementById('btn-oct-up');
      const octDisplay = document.getElementById('current-octave-val');

      if (btnOctDown) {
        btnOctDown.addEventListener('click', () => {
          const oct = this.keyboard.octaveDown();
          if (octDisplay) octDisplay.textContent = `C${oct}-C${oct + 2}`;
        });
      }
      if (btnOctUp) {
        btnOctUp.addEventListener('click', () => {
          const oct = this.keyboard.octaveUp();
          if (octDisplay) octDisplay.textContent = `C${oct}-C${oct + 2}`;
        });
      }

      // OSC Controls
      this._bindSelect('osc1-type', (val) => this.synth.setOsc1Type(val));
      this._bindRange('osc1-octave', (val) => this.synth.setOsc1Octave(val));
      this._bindRange('osc1-semitone', (val) => this.synth.setOsc1Semitone(val));
      this._bindRange('osc1-detune', (val) => this.synth.setOsc1Detune(val));

      this._bindSelect('osc2-type', (val) => this.synth.setOsc2Type(val));
      this._bindRange('osc2-octave', (val) => this.synth.setOsc2Octave(val));
      this._bindRange('osc2-semitone', (val) => this.synth.setOsc2Semitone(val));
      this._bindRange('osc2-detune', (val) => this.synth.setOsc2Detune(val));

      this._bindRange('osc-mix', (val) => this.synth.setOscMix(val));

      // Filter Controls
      this._bindSelect('filter-type', (val) => this.synth.filterLfo?.setFilterType(val));
      this._bindRange('filter-cutoff', (val) => this.synth.filterLfo?.setCutoff(parseFloat(val)));
      this._bindRange('filter-resonance', (val) => this.synth.filterLfo?.setResonance(parseFloat(val)));
      this._bindRange('filter-env-amt', (val) => this.synth.filterLfo?.setEnvAmount(parseFloat(val)));

      const updateFilterADSR = () => {
        if (!this.synth.filterLfo) return;
        const a = parseFloat(document.getElementById('filter-attack')?.value || 0.05);
        const d = parseFloat(document.getElementById('filter-decay')?.value || 0.2);
        const s = parseFloat(document.getElementById('filter-sustain')?.value || 0.4);
        const r = parseFloat(document.getElementById('filter-release')?.value || 0.4);
        this.synth.filterLfo.setFilterADSR(a, d, s, r);
      };
      ['filter-attack', 'filter-decay', 'filter-sustain', 'filter-release'].forEach(id => {
        this._bindRange(id, () => updateFilterADSR());
      });

      // Amp ADSR
      this._bindRange('amp-attack', (val) => this.synth.setAmpAttack(val));
      this._bindRange('amp-decay', (val) => this.synth.setAmpDecay(val));
      this._bindRange('amp-sustain', (val) => this.synth.setAmpSustain(val));
      this._bindRange('amp-release', (val) => this.synth.setAmpRelease(val));

      // LFO
      this._bindSelect('lfo-type', (val) => this.synth.filterLfo?.setLfoType(val));
      this._bindRange('lfo-rate', (val) => this.synth.filterLfo?.setLfoRate(parseFloat(val)));
      this._bindRange('lfo-depth', (val) => this.synth.filterLfo?.setLfoDepth(parseFloat(val)));
      this._bindSelect('lfo-target', (val) => this.synth.filterLfo?.setLfoTarget(val));

      // FX
      this._bindRange('fx-drive', (val) => this.synth.effects?.setDrive(parseFloat(val)));
      this._bindRange('delay-time', (val) => this.synth.effects?.setDelayTime(parseFloat(val)));
      this._bindRange('delay-mix', (val) => this.synth.effects?.setDelayMix(parseFloat(val)));
      this._bindRange('reverb-decay', (val) => this.synth.effects?.setReverbDecay(parseFloat(val)));
      this._bindRange('reverb-mix', (val) => this.synth.effects?.setReverbMix(parseFloat(val)));

      // Preset Select
      const presetSelect = document.getElementById('preset-select');
      if (presetSelect) {
        presetSelect.addEventListener('change', (e) => this._loadPreset(e.target.value));
      }

      const savePresetBtn = document.getElementById('btn-save-preset');
      if (savePresetBtn) {
        savePresetBtn.addEventListener('click', () => {
          const name = prompt('Nombre del preset:', 'Mi Preset Synthwave');
          if (name) {
            const id = this.presetManager.saveCustomPreset(name, this._captureCurrentSettings());
            if (id) {
              this._populatePresetDropdown();
              presetSelect.value = id;
              this.showToast(`Preset "${name}" guardado`);
            }
          }
        });
      }

      window.addEventListener('keydown', (e) => {
        if (e.code === 'Space' && e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') {
          e.preventDefault();
          const playBtn = document.getElementById('seq-play-btn');
          if (playBtn) playBtn.click();
        }
      });
    }

    _bindSequencerUI() {
      if (!this.sequencer) return;

      const playBtn = document.getElementById('seq-play-btn');
      const stopBtn = document.getElementById('seq-stop-btn');
      const bpmInput = document.getElementById('seq-bpm');
      const bpmVal = document.getElementById('seq-bpm-val');

      if (playBtn) {
        playBtn.addEventListener('click', async () => {
          await this.ensureAudioStarted();
          if (!this.sequencer.isPlaying) {
            this.sequencer.start();
            playBtn.classList.add('playing');
            playBtn.textContent = 'PAUSA';
          } else {
            this.sequencer.stop();
            playBtn.classList.remove('playing');
            playBtn.textContent = 'PLAY';
          }
        });
      }

      if (stopBtn) {
        stopBtn.addEventListener('click', () => {
          this.sequencer.stop();
          if (playBtn) {
            playBtn.classList.remove('playing');
            playBtn.textContent = 'PLAY';
          }
        });
      }

      if (bpmInput) {
        bpmInput.addEventListener('input', (e) => {
          const bpm = parseInt(e.target.value, 10);
          this.sequencer.setBpm(bpm);
          if (bpmVal) bpmVal.textContent = bpm + ' BPM';
        });
      }

      ['kick', 'snare', 'hihat', 'tom'].forEach(track => {
        const container = document.getElementById(`grid-${track}`);
        if (!container) return;
        container.innerHTML = '';
        for (let i = 0; i < 16; i++) {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `seq-step ${this.sequencer.grid[track][i] ? 'active' : ''} ${i % 4 === 0 ? 'beat-start' : ''}`;
          btn.dataset.step = i;
          btn.dataset.track = track;
          btn.addEventListener('click', async () => {
            await this.ensureAudioStarted();
            const state = this.sequencer.toggleDrumStep(track, i);
            btn.classList.toggle('active', state);
          });
          container.appendChild(btn);
        }
      });

      this.sequencer.onStepHighlight = (step) => {
        document.querySelectorAll('.seq-step.current-step').forEach(el => el.classList.remove('current-step'));
        if (step >= 0) {
          document.querySelectorAll(`.seq-step[data-step="${step}"]`).forEach(el => el.classList.add('current-step'));
        }
      };

      const clearBtn = document.getElementById('seq-clear-btn');
      if (clearBtn) {
        clearBtn.addEventListener('click', () => {
          this.sequencer.clear();
          document.querySelectorAll('.seq-step.active').forEach(el => el.classList.remove('active'));
          this.showToast('Secuenciador reiniciado');
        });
      }

      const randomBtn = document.getElementById('seq-random-btn');
      if (randomBtn) {
        randomBtn.addEventListener('click', () => {
          this.sequencer.randomize();
          this._syncSequencerGridUI();
          this.showToast('Patrón aleatorio generado');
        });
      }
    }

    _syncSequencerGridUI() {
      if (!this.sequencer) return;
      ['kick', 'snare', 'hihat', 'tom'].forEach(track => {
        for (let i = 0; i < 16; i++) {
          const btn = document.querySelector(`.seq-step[data-track="${track}"][data-step="${i}"]`);
          if (btn) btn.classList.toggle('active', !!this.sequencer.grid[track][i]);
        }
      });
    }

    _populatePresetDropdown() {
      const select = document.getElementById('preset-select');
      if (!select) return;
      select.innerHTML = '';

      const factoryGroup = document.createElement('optgroup');
      factoryGroup.label = '⚡ Presets de Fábrica';
      for (const [id, preset] of Object.entries(FACTORY_PRESETS)) {
        const opt = document.createElement('option');
        opt.value = id;
        opt.textContent = preset.name;
        factoryGroup.appendChild(opt);
      }
      select.appendChild(factoryGroup);

      const customPresets = this.presetManager.getCustomPresets();
      if (Object.keys(customPresets).length > 0) {
        const customGroup = document.createElement('optgroup');
        customGroup.label = '💾 Presets de Usuario';
        for (const [id, preset] of Object.entries(customPresets)) {
          const opt = document.createElement('option');
          opt.value = id;
          opt.textContent = preset.name;
          customGroup.appendChild(opt);
        }
        select.appendChild(customGroup);
      }
    }

    _loadPreset(presetId) {
      const preset = this.presetManager.loadPreset(presetId);
      if (!preset) return;

      this._setVal('osc1-type', preset.osc1.type);
      this._setVal('osc1-octave', preset.osc1.octave);
      this._setVal('osc1-semitone', preset.osc1.semitone);
      this._setVal('osc1-detune', preset.osc1.detune);

      this._setVal('osc2-type', preset.osc2.type);
      this._setVal('osc2-octave', preset.osc2.octave);
      this._setVal('osc2-semitone', preset.osc2.semitone);
      this._setVal('osc2-detune', preset.osc2.detune);

      this._setVal('osc-mix', preset.oscMix);

      if (preset.filter) {
        this._setVal('filter-type', preset.filter.type);
        this._setVal('filter-cutoff', preset.filter.cutoff);
        this._setVal('filter-resonance', preset.filter.resonance);
        this._setVal('filter-env-amt', preset.filter.envAmount);
        if (preset.filter.filterADSR) {
          this._setVal('filter-attack', preset.filter.filterADSR.attack);
          this._setVal('filter-decay', preset.filter.filterADSR.decay);
          this._setVal('filter-sustain', preset.filter.filterADSR.sustain);
          this._setVal('filter-release', preset.filter.filterADSR.release);
        }
      }

      if (preset.ampADSR) {
        this._setVal('amp-attack', preset.ampADSR.attack);
        this._setVal('amp-decay', preset.ampADSR.decay);
        this._setVal('amp-sustain', preset.ampADSR.sustain);
        this._setVal('amp-release', preset.ampADSR.release);
      }

      if (preset.lfo) {
        this._setVal('lfo-type', preset.lfo.type);
        this._setVal('lfo-rate', preset.lfo.rate);
        this._setVal('lfo-depth', preset.lfo.depth);
        this._setVal('lfo-target', preset.lfo.target);
      }

      if (preset.effects) {
        this._setVal('fx-drive', preset.effects.drive);
        this._setVal('delay-time', preset.effects.delayTime);
        this._setVal('delay-mix', preset.effects.delayMix);
        this._setVal('reverb-decay', preset.effects.reverbDecay);
        this._setVal('reverb-mix', preset.effects.reverbMix);
      }

      this.showToast(`Preset cargado: ${preset.name}`);
    }

    _captureCurrentSettings() {
      return {
        osc1: { ...this.synth.params.osc1 },
        osc2: { ...this.synth.params.osc2 },
        oscMix: this.synth.params.oscMix,
        ampADSR: { ...this.synth.params.ampADSR },
        filter: {
          type: this.synth.filterLfo?.type || 'lowpass',
          cutoff: this.synth.filterLfo?.cutoff || 3000,
          resonance: this.synth.filterLfo?.resonance || 3.0,
          envAmount: this.synth.filterLfo?.envAmount || 2000,
          filterADSR: { ...(this.synth.filterLfo?.filterADSR || {}) }
        },
        lfo: {
          type: this.synth.filterLfo?.lfoType || 'sine',
          rate: this.synth.filterLfo?.lfoRate || 2.0,
          depth: this.synth.filterLfo?.lfoDepth || 0.2,
          target: this.synth.filterLfo?.lfoTarget || 'cutoff'
        },
        effects: {
          drive: this.synth.effects?.driveAmount || 0,
          delayTime: this.synth.effects?.delayNode.delayTime.value || 0.3,
          delayMix: this.synth.effects?.delayWet.gain.value || 0.3,
          reverbDecay: 2.5,
          reverbMix: this.synth.effects?.reverbWet.gain.value || 0.3
        }
      };
    }

    _bindRange(id, callback) {
      const el = document.getElementById(id);
      const badge = document.getElementById(`${id}-val`);
      if (!el) return;
      el.addEventListener('input', (e) => {
        const val = e.target.value;
        if (badge) badge.textContent = val;
        callback(val);
      });
    }

    _bindSelect(id, callback) {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('change', (e) => callback(e.target.value));
    }

    _setVal(id, val) {
      const el = document.getElementById(id);
      const badge = document.getElementById(`${id}-val`);
      if (el && val !== undefined) {
        el.value = val;
        if (badge) badge.textContent = val;
      }
    }

    showToast(message, duration = 3000) {
      let toast = document.getElementById('studio-toast');
      if (!toast) {
        toast = document.createElement('div');
        toast.id = 'studio-toast';
        toast.className = 'studio-toast';
        document.body.appendChild(toast);
      }
      toast.textContent = message;
      toast.classList.add('visible');
      clearTimeout(this._toastTimer);
      this._toastTimer = setTimeout(() => { toast.classList.remove('visible'); }, duration);
    }
  }

  // Self bootstrap
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      const app = new SynthwaveApp();
      app.init();
      window.synthwaveApp = app;
    });
  } else {
    const app = new SynthwaveApp();
    app.init();
    window.synthwaveApp = app;
  }
})();
