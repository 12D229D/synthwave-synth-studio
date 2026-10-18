/**
 * Voice Module - Synthwave Synth Studio
 * Polyphonic Voice Architecture with Dual Oscillators, Filter ADSR and Amp ADSR.
 */

export class SynthVoice {
  constructor(audioCtx, destinationNode, filterLfoModule) {
    this.ctx = audioCtx;
    this.dest = destinationNode;
    this.filterLfo = filterLfoModule;

    this.midiNote = null;
    this.baseFreq = 440;
    this.isActive = false;
    this.isReleasing = false;
    this.startTime = 0;

    // Nodes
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

  /**
   * Triggers a note on this voice.
   * @param {number} midiNote - MIDI note number (e.g. 60 = C4)
   * @param {number} velocity - Velocity (0 to 1)
   * @param {object} params - Synth settings (osc1, osc2, ampADSR, filterADSR, etc.)
   */
  start(midiNote, velocity, params) {
    this.midiNote = midiNote;
    this.baseFreq = SynthVoice.midiToFreq(midiNote);
    this.isActive = true;
    this.isReleasing = false;
    const now = this.ctx.currentTime;
    this.startTime = now;

    // 1. Create Voice Nodes
    this.osc1 = this.ctx.createOscillator();
    this.osc2 = this.ctx.createOscillator();
    this.osc1Gain = this.ctx.createGain();
    this.osc2Gain = this.ctx.createGain();
    this.filter = this.ctx.createBiquadFilter();
    this.voiceGain = this.ctx.createGain();

    // 2. Configure Oscillators
    this.osc1.type = params.osc1.type || 'sawtooth';
    this.osc2.type = params.osc2.type || 'square';

    // Frequencies with Octaves & Detune
    const freq1 = this.baseFreq * Math.pow(2, (params.osc1.octave || 0) + (params.osc1.semitone || 0) / 12);
    const freq2 = this.baseFreq * Math.pow(2, (params.osc2.octave || 0) + (params.osc2.semitone || 0) / 12);

    this.osc1.frequency.setValueAtTime(freq1, now);
    this.osc2.frequency.setValueAtTime(freq2, now);

    this.osc1.detune.setValueAtTime(params.osc1.detune || 0, now);
    this.osc2.detune.setValueAtTime(params.osc2.detune || 0, now);

    // Osc Mix Balance
    const mix = params.oscMix !== undefined ? params.oscMix : 0.5; // 0 = all OSC1, 1 = all OSC2
    this.osc1Gain.gain.setValueAtTime((1 - mix) * velocity, now);
    this.osc2Gain.gain.setValueAtTime(mix * velocity, now);

    // 3. Configure Filter
    this.filter.type = this.filterLfo.type || 'lowpass';
    this.filter.Q.setValueAtTime(this.filterLfo.resonance, now);

    const baseCutoff = Math.max(20, Math.min(20000, this.filterLfo.cutoff));
    const envAmt = this.filterLfo.envAmount;
    const fADSR = this.filterLfo.filterADSR;

    // Filter Envelope (ADSR)
    const peakCutoff = Math.max(20, Math.min(20000, baseCutoff + envAmt));
    const sustainCutoff = Math.max(20, Math.min(20000, baseCutoff + (envAmt * fADSR.sustain)));

    this.filter.frequency.cancelScheduledValues(now);
    this.filter.frequency.setValueAtTime(baseCutoff, now);
    this.filter.frequency.linearRampToValueAtTime(peakCutoff, now + fADSR.attack);
    this.filter.frequency.exponentialRampToValueAtTime(
      Math.max(20, sustainCutoff),
      now + fADSR.attack + fADSR.decay
    );

    // 4. Configure Amplitude Envelope (ADSR)
    const aADSR = params.ampADSR || { attack: 0.01, decay: 0.2, sustain: 0.7, release: 0.3 };
    const peakGain = Math.max(0.0001, velocity * 0.9);
    const sustainGain = Math.max(0.0001, peakGain * aADSR.sustain);

    this.voiceGain.gain.cancelScheduledValues(now);
    this.voiceGain.gain.setValueAtTime(0.00001, now);
    this.voiceGain.gain.linearRampToValueAtTime(peakGain, now + Math.max(0.005, aADSR.attack));
    this.voiceGain.gain.exponentialRampToValueAtTime(
      sustainGain,
      now + Math.max(0.005, aADSR.attack) + Math.max(0.01, aADSR.decay)
    );

    // 5. Connect LFO if routed to pitch or cutoff
    if (this.filterLfo.lfoTarget === 'cutoff') {
      this.filterLfo.lfoGain.connect(this.filter.frequency);
    } else if (this.filterLfo.lfoTarget === 'pitch') {
      this.filterLfo.lfoGain.connect(this.osc1.detune);
      this.filterLfo.lfoGain.connect(this.osc2.detune);
    } else if (this.filterLfo.lfoTarget === 'amp') {
      this.filterLfo.lfoGain.connect(this.voiceGain.gain);
    }

    // 6. Audio Graph Connections
    this.osc1.connect(this.osc1Gain);
    this.osc2.connect(this.osc2Gain);
    this.osc1Gain.connect(this.filter);
    this.osc2Gain.connect(this.filter);
    this.filter.connect(this.voiceGain);
    this.voiceGain.connect(this.dest);

    // 7. Start Oscillators
    this.osc1.start(now);
    this.osc2.start(now);
  }

  /**
   * Releases the note and schedules teardown.
   */
  release(params, onComplete) {
    if (!this.isActive || this.isReleasing) return;
    this.isReleasing = true;

    const now = this.ctx.currentTime;
    const aADSR = params.ampADSR || { release: 0.3 };
    const fADSR = this.filterLfo.filterADSR;

    const releaseTime = Math.max(0.02, aADSR.release);

    // Filter release
    try {
      this.filter.frequency.cancelScheduledValues(now);
      this.filter.frequency.setValueAtTime(this.filter.frequency.value, now);
      this.filter.frequency.exponentialRampToValueAtTime(
        Math.max(20, this.filterLfo.cutoff),
        now + fADSR.release
      );
    } catch (e) {
      // safe fallback
    }

    // Amp release
    try {
      this.voiceGain.gain.cancelScheduledValues(now);
      this.voiceGain.gain.setValueAtTime(Math.max(0.0001, this.voiceGain.gain.value), now);
      this.voiceGain.gain.exponentialRampToValueAtTime(0.00001, now + releaseTime);
    } catch (e) {
      this.voiceGain.gain.linearRampToValueAtTime(0, now + releaseTime);
    }

    // Stop and cleanup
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
      if (this.filterLfo.lfoTarget === 'cutoff') {
        this.filterLfo.lfoGain.disconnect(this.filter.frequency);
      } else if (this.filterLfo.lfoTarget === 'pitch') {
        this.filterLfo.lfoGain.disconnect(this.osc1.detune);
        this.filterLfo.lfoGain.disconnect(this.osc2.detune);
      } else if (this.filterLfo.lfoTarget === 'amp') {
        this.filterLfo.lfoGain.disconnect(this.voiceGain.gain);
      }
    } catch (e) {}

    try {
      this.osc1.disconnect();
      this.osc2.disconnect();
      this.osc1Gain.disconnect();
      this.osc2Gain.disconnect();
      this.filter.disconnect();
      this.voiceGain.disconnect();
    } catch (e) {}
  }
}
