/**
 * Oscilloscope & Spectrum Visualizer - Synthwave Synth Studio
 * 60 FPS Canvas 2D Oscilloscope & FFT Analyzer with CRT Scanlines and Neon Glow.
 */

export class AudioVisualizer {
  constructor(canvasElement, analyserNode) {
    this.canvas = canvasElement;
    this.ctx = this.canvas.getContext('2d');
    this.analyser = analyserNode;

    this.mode = 'waveform'; // 'waveform' | 'spectrum'
    this.isRunning = false;
    this.animFrameId = null;

    // Buffers
    this.bufferLength = this.analyser.frequencyBinCount;
    this.timeData = new Uint8Array(this.bufferLength);
    this.freqData = new Uint8Array(this.bufferLength);

    this._setupCanvas();
    window.addEventListener('resize', () => this._setupCanvas());
  }

  _setupCanvas() {
    const dpr = window.devicePixelRatio || 1;
    const rect = this.canvas.getBoundingClientRect();
    this.width = rect.width || 640;
    this.height = rect.height || 180;

    this.canvas.width = this.width * dpr;
    this.canvas.height = this.height * dpr;
    this.ctx.scale(dpr, dpr);
  }

  setMode(mode) {
    if (mode === 'waveform' || mode === 'spectrum') {
      this.mode = mode;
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

  stop() {
    this.isRunning = false;
    if (this.animFrameId) {
      cancelAnimationFrame(this.animFrameId);
      this.animFrameId = null;
    }
  }

  _loop() {
    if (!this.isRunning) return;

    this._render();
    this.animFrameId = requestAnimationFrame(() => this._loop());
  }

  _render() {
    const w = this.width;
    const h = this.height;

    // Semi-transparent clear for smooth phosphor persistence / motion blur
    this.ctx.fillStyle = 'rgba(12, 10, 24, 0.28)';
    this.ctx.fillRect(0, 0, w, h);

    // Draw background retrowave grid / scope reticle
    this._drawReticle(w, h);

    if (this.mode === 'waveform') {
      this._drawWaveform(w, h);
    } else {
      this._drawSpectrum(w, h);
    }

    // CRT scanlines overlay
    this._drawScanlines(w, h);
  }

  _drawReticle(w, h) {
    this.ctx.save();
    this.ctx.strokeStyle = 'rgba(0, 255, 234, 0.08)';
    this.ctx.lineWidth = 1;

    // Horizontal grid lines
    const gridRows = 6;
    for (let r = 1; r < gridRows; r++) {
      const y = (h / gridRows) * r;
      this.ctx.beginPath();
      this.ctx.moveTo(0, y);
      this.ctx.lineTo(w, y);
      this.ctx.stroke();
    }

    // Vertical grid lines
    const gridCols = 8;
    for (let c = 1; c < gridCols; c++) {
      const x = (w / gridCols) * c;
      this.ctx.beginPath();
      this.ctx.moveTo(x, 0);
      this.ctx.lineTo(x, h);
      this.ctx.stroke();
    }

    // Center crosshair
    this.ctx.strokeStyle = 'rgba(255, 0, 128, 0.18)';
    this.ctx.beginPath();
    this.ctx.moveTo(0, h / 2);
    this.ctx.lineTo(w, h / 2);
    this.ctx.moveTo(w / 2, 0);
    this.ctx.lineTo(w / 2, h);
    this.ctx.stroke();

    this.ctx.restore();
  }

  _drawWaveform(w, h) {
    this.analyser.getByteTimeDomainData(this.timeData);

    this.ctx.save();
    this.ctx.lineWidth = 2.5;
    this.ctx.shadowBlur = 12;
    this.ctx.shadowColor = '#00ffe5';
    this.ctx.strokeStyle = '#00ffe5';

    this.ctx.beginPath();

    const sliceWidth = w / this.bufferLength;
    let x = 0;

    for (let i = 0; i < this.bufferLength; i++) {
      const v = this.timeData[i] / 128.0; // 0.0 to 2.0 (1.0 = center)
      const y = (v * h) / 2;

      if (i === 0) {
        this.ctx.moveTo(x, y);
      } else {
        this.ctx.lineTo(x, y);
      }

      x += sliceWidth;
    }

    this.ctx.stroke();

    // Inner bright core beam
    this.ctx.lineWidth = 1.0;
    this.ctx.strokeStyle = '#ffffff';
    this.ctx.shadowBlur = 4;
    this.ctx.shadowColor = '#ffffff';
    this.ctx.stroke();

    this.ctx.restore();
  }

  _drawSpectrum(w, h) {
    this.analyser.getByteFrequencyData(this.freqData);

    this.ctx.save();
    const bars = 64;
    const barWidth = (w / bars) - 2;
    const step = Math.floor(this.bufferLength / (bars * 2));

    for (let i = 0; i < bars; i++) {
      const val = this.freqData[i * step] || 0;
      const barHeight = (val / 255) * (h * 0.85);
      const x = i * (barWidth + 2);
      const y = h - barHeight;

      // Gradient from synthwave pink to electric cyan
      const grad = this.ctx.createLinearGradient(0, h, 0, y);
      grad.addColorStop(0, '#ff007f');
      grad.addColorStop(0.5, '#bd00ff');
      grad.addColorStop(1, '#00ffe5');

      this.ctx.fillStyle = grad;
      this.ctx.shadowBlur = 8;
      this.ctx.shadowColor = '#bd00ff';
      this.ctx.fillRect(x, y, barWidth, barHeight);

      // Peak cap indicator
      if (barHeight > 4) {
        this.ctx.fillStyle = '#ffffff';
        this.ctx.fillRect(x, y - 2, barWidth, 2);
      }
    }

    this.ctx.restore();
  }

  _drawScanlines(w, h) {
    this.ctx.save();
    this.ctx.fillStyle = 'rgba(0, 0, 0, 0.15)';
    for (let y = 0; y < h; y += 3) {
      this.ctx.fillRect(0, y, w, 1);
    }
    this.ctx.restore();
  }
}
