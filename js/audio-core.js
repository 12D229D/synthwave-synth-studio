/**
 * Audio Core Module - Synthwave Synth Studio
 * Manages AudioContext lifecycle, Master Bus, Limiter, Analyser and WAV Recording.
 */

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

  /**
   * Initializes or resumes the Web Audio API context upon user interaction.
   */
  async init() {
    if (!this.ctx) {
      const AudioCtxClass = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtxClass({ latencyHint: 'interactive' });

      // Master Gain
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(0.8, this.ctx.currentTime);

      // Dynamics Compressor acting as soft brickwall limiter
      this.limiter = this.ctx.createDynamicsCompressor();
      this.limiter.threshold.setValueAtTime(-1.0, this.ctx.currentTime); // dB
      this.limiter.knee.setValueAtTime(6.0, this.ctx.currentTime);
      this.limiter.ratio.setValueAtTime(16.0, this.ctx.currentTime);
      this.limiter.attack.setValueAtTime(0.003, this.ctx.currentTime); // 3ms
      this.limiter.release.setValueAtTime(0.1, this.ctx.currentTime); // 100ms

      // Analyser Node for Real-time Visualizer
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 2048;
      this.analyser.smoothingTimeConstant = 0.82;

      // Audio Graph routing: Master Gain -> Limiter -> Analyser -> Destination
      this.masterGain.connect(this.limiter);
      this.limiter.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);

      // Media Stream Destination for recording
      if (this.ctx.createMediaStreamDestination) {
        this.mediaStreamDest = this.ctx.createMediaStreamDestination();
        this.limiter.connect(this.mediaStreamDest);
      }

      this._notifyStateChange('running');
    }

    if (this.ctx.state === 'suspended') {
      await this.ctx.resume();
      this._notifyStateChange(this.ctx.state);
    }

    return this.ctx;
  }

  get state() {
    return this.ctx ? this.ctx.state : 'uninitialized';
  }

  get currentTime() {
    return this.ctx ? this.ctx.currentTime : 0;
  }

  setMasterVolume(val) {
    const clamped = Math.max(0, Math.min(1.2, val));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.02);
    }
  }

  onStateChange(cb) {
    if (typeof cb === 'function') {
      this.onStateChangeCallbacks.push(cb);
    }
  }

  _notifyStateChange(state) {
    this.onStateChangeCallbacks.forEach(cb => {
      try { cb(state); } catch (e) { console.error(e); }
    });
  }

  /**
   * Start recording audio output to WAV/WebM.
   */
  startRecording() {
    if (!this.mediaStreamDest || this.isRecording) return false;

    try {
      this.recordedChunks = [];
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : 'audio/webm';

      this.mediaRecorder = new MediaRecorder(this.mediaStreamDest.stream, { mimeType });
      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          this.recordedChunks.push(e.data);
        }
      };

      this.mediaRecorder.start(100);
      this.isRecording = true;
      return true;
    } catch (err) {
      console.warn('Recording not supported or failed:', err);
      return false;
    }
  }

  /**
   * Stop recording and trigger download of audio file.
   */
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

  /**
   * Helper to download a recorded Blob as a file.
   */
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

export const audioCore = new AudioCore();
