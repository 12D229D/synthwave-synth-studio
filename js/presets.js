/**
 * Presets Module - Synthwave Synth Studio
 * Factory Sound Bank and LocalStorage Custom User Presets.
 */

export const FACTORY_PRESETS = {
  'blade-runner-lead': {
    name: 'Blade Runner Lead',
    category: 'Lead',
    osc1: { type: 'sawtooth', octave: 0, semitone: 0, detune: -8 },
    osc2: { type: 'sawtooth', octave: 0, semitone: 0, detune: 8 },
    oscMix: 0.5,
    filter: {
      type: 'lowpass',
      cutoff: 2800,
      resonance: 3.2,
      envAmount: 1800,
      filterADSR: { attack: 0.05, decay: 0.3, sustain: 0.5, release: 0.6 }
    },
    ampADSR: { attack: 0.04, decay: 0.3, sustain: 0.7, release: 0.5 },
    lfo: { type: 'sine', rate: 4.8, depth: 0.15, target: 'pitch' },
    effects: { drive: 15, delayTime: 0.38, delayFeedback: 0.55, delayMix: 0.45, reverbDecay: 3.5, reverbMix: 0.5 }
  },

  'cyberpunk-bass': {
    name: 'Cyberpunk Bass',
    category: 'Bass',
    osc1: { type: 'sawtooth', octave: -1, semitone: 0, detune: -4 },
    osc2: { type: 'square', octave: -2, semitone: 0, detune: 4 },
    oscMix: 0.4,
    filter: {
      type: 'lowpass',
      cutoff: 1100,
      resonance: 5.5,
      envAmount: 3500,
      filterADSR: { attack: 0.01, decay: 0.18, sustain: 0.2, release: 0.2 }
    },
    ampADSR: { attack: 0.01, decay: 0.22, sustain: 0.4, release: 0.25 },
    lfo: { type: 'triangle', rate: 0.5, depth: 0.1, target: 'cutoff' },
    effects: { drive: 45, delayTime: 0.25, delayFeedback: 0.2, delayMix: 0.15, reverbDecay: 1.2, reverbMix: 0.2 }
  },

  'neon-dreams-pad': {
    name: 'Neon Dreams Pad',
    category: 'Pad',
    osc1: { type: 'sawtooth', octave: 0, semitone: 0, detune: -10 },
    osc2: { type: 'triangle', octave: 1, semitone: 0, detune: 10 },
    oscMix: 0.5,
    filter: {
      type: 'lowpass',
      cutoff: 2200,
      resonance: 2.0,
      envAmount: 1200,
      filterADSR: { attack: 0.45, decay: 0.6, sustain: 0.8, release: 0.9 }
    },
    ampADSR: { attack: 0.5, decay: 0.6, sustain: 0.85, release: 0.95 },
    lfo: { type: 'sine', rate: 1.8, depth: 0.4, target: 'cutoff' },
    effects: { drive: 5, delayTime: 0.45, delayFeedback: 0.6, delayMix: 0.4, reverbDecay: 4.2, reverbMix: 0.65 }
  },

  'outrun-1986-brass': {
    name: 'Outrun 1986 Brass',
    category: 'Brass',
    osc1: { type: 'sawtooth', octave: 0, semitone: 0, detune: -3 },
    osc2: { type: 'sawtooth', octave: 0, semitone: 0, detune: 12 },
    oscMix: 0.5,
    filter: {
      type: 'lowpass',
      cutoff: 1400,
      resonance: 4.5,
      envAmount: 4500,
      filterADSR: { attack: 0.08, decay: 0.35, sustain: 0.35, release: 0.4 }
    },
    ampADSR: { attack: 0.05, decay: 0.3, sustain: 0.6, release: 0.35 },
    lfo: { type: 'triangle', rate: 3.2, depth: 0.1, target: 'cutoff' },
    effects: { drive: 20, delayTime: 0.32, delayFeedback: 0.4, delayMix: 0.3, reverbDecay: 2.2, reverbMix: 0.4 }
  },

  'chiptune-arcade': {
    name: 'Chiptune Arcade Arp',
    category: 'Arp',
    osc1: { type: 'square', octave: 0, semitone: 0, detune: 0 },
    osc2: { type: 'square', octave: 1, semitone: 0, detune: 0 },
    oscMix: 0.3,
    filter: {
      type: 'lowpass',
      cutoff: 12000,
      resonance: 1.0,
      envAmount: 0,
      filterADSR: { attack: 0.005, decay: 0.1, sustain: 0.8, release: 0.1 }
    },
    ampADSR: { attack: 0.005, decay: 0.12, sustain: 0.5, release: 0.1 },
    lfo: { type: 'square', rate: 8.0, depth: 0.0, target: 'pitch' },
    effects: { drive: 10, delayTime: 0.18, delayFeedback: 0.3, delayMix: 0.25, reverbDecay: 0.8, reverbMix: 0.15 }
  }
};

export class PresetManager {
  constructor(synthEngine) {
    this.synth = synthEngine;
    this.customPresetsKey = 'synthwave_studio_custom_presets';
  }

  loadPreset(presetId) {
    if (FACTORY_PRESETS[presetId]) {
      this.synth.applyPreset(FACTORY_PRESETS[presetId]);
      return FACTORY_PRESETS[presetId];
    }
    const custom = this.getCustomPresets();
    if (custom[presetId]) {
      this.synth.applyPreset(custom[presetId]);
      return custom[presetId];
    }
    return null;
  }

  getCustomPresets() {
    try {
      const stored = localStorage.getItem(this.customPresetsKey);
      return stored ? JSON.parse(stored) : {};
    } catch (e) {
      return {};
    }
  }

  saveCustomPreset(name, currentSettings) {
    const custom = this.getCustomPresets();
    const id = 'custom-' + Date.now();
    custom[id] = {
      name: name || 'Mi Preset',
      category: 'Usuario',
      ...currentSettings
    };
    try {
      localStorage.setItem(this.customPresetsKey, JSON.stringify(custom));
      return id;
    } catch (e) {
      console.warn('Could not save custom preset to localStorage:', e);
      return null;
    }
  }
}
