/**
 * Synth Engine - Synthwave Synth Studio
 * Polyphonic Synthesizer Coordinator, Voice Allocation, Effects Routing.
 */

import { SynthVoice } from './voice.js';
import { FilterLfoModule } from './filter-lfo.js';
import { EffectsRack } from './effects.js';

export class SynthEngine {
  constructor(audioCore) {
    this.audioCore = audioCore;
    this.maxVoices = 8;
    this.activeVoices = new Map(); // midiNote -> SynthVoice
    this.voicePool = [];

    // Synthesizer Parameters State
    this.params = {
      osc1: {
        type: 'sawtooth',
        octave: 0,
        semitone: 0,
        detune: -6 // slight analog detune in cents
      },
      osc2: {
        type: 'square',
        octave: -1, // one octave lower for sub-richness
        semitone: 0,
        detune: 8
      },
      oscMix: 0.45, // 0 to 1
      ampADSR: {
        attack: 0.02,
        decay: 0.35,
        sustain: 0.65,
        release: 0.45
      }
    };

    this.filterLfo = null;
    this.effects = null;
    this.synthBus = null;
    this.isInitialized = false;
  }

  async init() {
    if (this.isInitialized) return;
    const ctx = await this.audioCore.init();

    // FX Rack inputs to audioCore.masterGain
    this.effects = new EffectsRack(ctx, this.audioCore.masterGain);

    // Synth Bus inputs to FX Rack input
    this.synthBus = ctx.createGain();
    this.synthBus.gain.setValueAtTime(0.75, ctx.currentTime);
    this.synthBus.connect(this.effects.input);

    // Filter and LFO module
    this.filterLfo = new FilterLfoModule(ctx);

    this.isInitialized = true;
  }

  /**
   * Play note
   */
  async noteOn(midiNote, velocity = 0.9) {
    if (!this.isInitialized) {
      await this.init();
    }
    const ctx = this.audioCore.ctx;
    if (ctx && ctx.state === 'suspended') {
      await ctx.resume();
    }

    // If note is already playing, release existing voice
    if (this.activeVoices.has(midiNote)) {
      const existing = this.activeVoices.get(midiNote);
      existing.release(this.params);
      this.activeVoices.delete(midiNote);
    }

    // Voice stealing if capacity reached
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

    // Create and start new voice
    const voice = new SynthVoice(this.audioCore.ctx, this.synthBus, this.filterLfo);
    voice.start(midiNote, velocity, this.params);
    this.activeVoices.set(midiNote, voice);

    return voice;
  }

  /**
   * Release note
   */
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

  /**
   * Release all active notes
   */
  allNotesOff() {
    for (const [note, voice] of this.activeVoices.entries()) {
      voice.release(this.params);
    }
    this.activeVoices.clear();
  }

  // --- Parameter Updaters ---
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

    if (this.filterLfo) {
      if (preset.filter) {
        if (preset.filter.type) this.filterLfo.setFilterType(preset.filter.type);
        if (preset.filter.cutoff !== undefined) this.filterLfo.setCutoff(preset.filter.cutoff);
        if (preset.filter.resonance !== undefined) this.filterLfo.setResonance(preset.filter.resonance);
        if (preset.filter.envAmount !== undefined) this.filterLfo.setEnvAmount(preset.filter.envAmount);
        if (preset.filter.filterADSR) {
          const f = preset.filter.filterADSR;
          this.filterLfo.setFilterADSR(f.attack, f.decay, f.sustain, f.release);
        }
      }
      if (preset.lfo) {
        if (preset.lfo.type) this.filterLfo.setLfoType(preset.lfo.type);
        if (preset.lfo.rate !== undefined) this.filterLfo.setLfoRate(preset.lfo.rate);
        if (preset.lfo.depth !== undefined) this.filterLfo.setLfoDepth(preset.lfo.depth);
        if (preset.lfo.target) this.filterLfo.setLfoTarget(preset.lfo.target);
      }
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
