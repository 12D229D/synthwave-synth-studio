/**
 * Keyboard Module - Synthwave Synth Studio
 * Interactive On-Screen Piano (Touch/Mouse Drag) & QWERTY Computer Keyboard Mapping.
 */

export class VirtualKeyboard {
  constructor(containerElement, onNoteOn, onNoteOff) {
    this.container = containerElement;
    this.onNoteOn = onNoteOn;
    this.onNoteOff = onNoteOff;

    this.baseOctave = 3; // C3 (MIDI 48) to C5 (MIDI 72)
    this.activeMidiNotes = new Set();
    this.isMouseDown = false;

    // QWERTY Key Map -> Semitone Offset from Base C
    // Lower Octave
    this.keyMap = {
      'z': 0,  // C
      's': 1,  // C#
      'x': 2,  // D
      'd': 3,  // D#
      'c': 4,  // E
      'v': 5,  // F
      'g': 6,  // F#
      'b': 7,  // G
      'h': 8,  // G#
      'n': 9,  // A
      'j': 10, // A#
      'm': 11, // B

      // Upper Octave
      'q': 12, // C
      '2': 13, // C#
      'w': 14, // D
      '3': 15, // D#
      'e': 16, // E
      'r': 17, // F
      '5': 18, // F#
      't': 19, // G
      '6': 20, // G#
      'y': 21, // A
      '7': 22, // A#
      'u': 23, // B
      'i': 24  // C
    };

    this.activeKeyElements = new Map(); // midiNote -> DOM element

    this._renderKeys();
    this._attachEvents();
  }

  setOctave(octave) {
    this.baseOctave = Math.max(1, Math.min(6, octave));
    this._updateKeyLabels();
  }

  octaveUp() {
    this.setOctave(this.baseOctave + 1);
    return this.baseOctave;
  }

  octaveDown() {
    this.setOctave(this.baseOctave - 1);
    return this.baseOctave;
  }

  _renderKeys() {
    this.container.innerHTML = '';
    const keyLayout = [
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

      // Second octave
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

    keyLayout.forEach(k => {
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
    // Mouse events on piano
    this.container.addEventListener('mousedown', (e) => {
      const key = e.target.closest('.synth-key');
      if (!key) return;
      this.isMouseDown = true;
      const midi = parseInt(key.dataset.midi, 10);
      this._pressNote(midi);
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
      const midi = parseInt(key.dataset.midi, 10);
      this._releaseAllNotes();
      this._pressNote(midi);
    });

    // Touch events for mobile
    this.container.addEventListener('touchstart', (e) => {
      e.preventDefault();
      const touch = e.touches[0];
      const key = document.elementFromPoint(touch.clientX, touch.clientY)?.closest('.synth-key');
      if (key) {
        const midi = parseInt(key.dataset.midi, 10);
        this._pressNote(midi);
      }
    }, { passive: false });

    this.container.addEventListener('touchend', (e) => {
      e.preventDefault();
      this._releaseAllNotes();
    }, { passive: false });

    // QWERTY Computer Keyboard Events
    window.addEventListener('keydown', (e) => {
      // Don't intercept if typing in an input
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      if (e.repeat) return;

      const key = e.key.toLowerCase();
      if (this.keyMap[key] !== undefined) {
        const offset = this.keyMap[key];
        const baseMidi = (this.baseOctave + 1) * 12;
        const midi = baseMidi + offset;
        this._pressNote(midi);
      } else if (key === 'arrowup') {
        this.octaveUp();
      } else if (key === 'arrowdown') {
        this.octaveDown();
      }
    });

    window.addEventListener('keyup', (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') return;
      const key = e.key.toLowerCase();
      if (this.keyMap[key] !== undefined) {
        const offset = this.keyMap[key];
        const baseMidi = (this.baseOctave + 1) * 12;
        const midi = baseMidi + offset;
        this._releaseNote(midi);
      }
    });
  }

  _pressNote(midi) {
    if (this.activeMidiNotes.has(midi)) return;
    this.activeMidiNotes.add(midi);

    const el = this.activeKeyElements.get(midi);
    if (el) el.classList.add('active');

    if (typeof this.onNoteOn === 'function') {
      this.onNoteOn(midi);
    }
  }

  _releaseNote(midi) {
    if (!this.activeMidiNotes.has(midi)) return;
    this.activeMidiNotes.delete(midi);

    const el = this.activeKeyElements.get(midi);
    if (el) el.classList.remove('active');

    if (typeof this.onNoteOff === 'function') {
      this.onNoteOff(midi);
    }
  }

  _releaseAllNotes() {
    this.activeMidiNotes.forEach(midi => {
      const el = this.activeKeyElements.get(midi);
      if (el) el.classList.remove('active');
      if (typeof this.onNoteOff === 'function') {
        this.onNoteOff(midi);
      }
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
