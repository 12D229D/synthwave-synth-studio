/**
 * MIDI Module - Synthwave Synth Studio
 * Web MIDI API integration for physical MIDI keyboards and controllers.
 */

export class MidiManager {
  constructor(onNoteOn, onNoteOff, onStatusChange) {
    this.onNoteOn = onNoteOn;
    this.onNoteOff = onNoteOff;
    this.onStatusChange = onStatusChange;
    this.midiAccess = null;
    this.connectedDevices = [];
  }

  async init() {
    if (!navigator.requestMIDIAccess) {
      this._updateStatus('Web MIDI no soportado en este navegador');
      return false;
    }

    try {
      this.midiAccess = await navigator.requestMIDIAccess({ sysex: false });
      this._updateStatus('MIDI listo. Esperando controlador...');

      this.midiAccess.onstatechange = (e) => this._onStateChange(e);
      this._bindInputs();
      return true;
    } catch (err) {
      this._updateStatus('Acceso MIDI denegado o no disponible');
      console.warn('MIDI Init error:', err);
      return false;
    }
  }

  _bindInputs() {
    if (!this.midiAccess) return;
    this.connectedDevices = [];

    const inputs = this.midiAccess.inputs.values();
    for (const input of inputs) {
      this.connectedDevices.push(input.name || 'Dispositivo MIDI');
      input.onmidimessage = (msg) => this._onMessage(msg);
    }

    if (this.connectedDevices.length > 0) {
      this._updateStatus(`Conectado: ${this.connectedDevices.join(', ')}`);
    } else {
      this._updateStatus('Sin controladores MIDI conectados');
    }
  }

  _onStateChange(e) {
    this._bindInputs();
  }

  _onMessage(message) {
    const [status, data1, data2] = message.data;
    const command = status >> 4;
    // const channel = status & 0xf;

    // Note On
    if (command === 0x9) {
      const midiNote = data1;
      const velocity = data2 / 127;
      if (velocity > 0) {
        if (typeof this.onNoteOn === 'function') this.onNoteOn(midiNote, velocity);
      } else {
        if (typeof this.onNoteOff === 'function') this.onNoteOff(midiNote);
      }
    }
    // Note Off
    else if (command === 0x8) {
      const midiNote = data1;
      if (typeof this.onNoteOff === 'function') this.onNoteOff(midiNote);
    }
  }

  _updateStatus(statusText) {
    if (typeof this.onStatusChange === 'function') {
      this.onStatusChange(statusText);
    }
  }
}
