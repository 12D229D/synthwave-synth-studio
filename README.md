# 🎹 Synthwave Synth Studio — Sintetizador Modular Cyberpunk & Secuenciador 16 Pasos

Estación de trabajo de audio digital (DAW) y sintetizador analógico virtual en el navegador con estética Cyberpunk/Outrun de los años 80, construido exclusivamente con la **Web Audio API** nativa, HTML5 Semántico, Vanilla CSS y JavaScript ES6+ moderno.

---

## ✨ Características Principales

1. **Motor de Síntesis Polifónico Virtual Analógico:**
   - Asignación dinámica de hasta 8 voces polifónicas con sistema inteligente de robo de voces (*voice stealing*).
   - **Doble Oscilador (OSC 1 & OSC 2):** Selección de onda Senoidal, Diente de Sierra, Cuadrada y Triangular; control de octavas (-2 a +2), semitonos (-12 a +12) y desafinación analógica fina (*detune* en cents).
   - Mezcla de balance variable (*Mix*) entre OSC 1 y OSC 2.

2. **Filtro Resonante Multimodo & Modulación LFO:**
   - Filtro Biquad: Lowpass, Bandpass y Highpass con frecuencia de corte (50Hz a 15,000Hz) y Resonancia Q (0.1 a 20).
   - Envolvente de filtro dedicada (Attack, Decay, Sustain, Release) y profundidad de modulación (*Env Amount*).
   - Oscilador de Baja Frecuencia (LFO) con formas de onda seleccionables, velocidad (0.1 a 20 Hz) y ruteo asignable a Corte de Filtro (Wah-wah), Tono (Vibrato) o Amplitud (Trémolo).

3. **Envolvente de Volumen ADSR:**
   - Control de Attack, Decay, Sustain y Release con rampas exponenciales calibradas para evitar chasquidos (*pops/clicks*) al pulsar y liberar teclas.

4. **Rack de Efectos Vintage:**
   - **Overdrive / Saturación de Tubo:** Generación matemática de armónicos cálidos mediante curva de transferencia en `WaveShaperNode`.
   - **Tape Delay:** Línea de retardo con filtro de paso bajo en el lazo de retroalimentación para emular el decaimiento de cinta magnética.
   - **80s Reverb:** Convolución con respuesta a impulso sintética generada dinámicamente con colas densas de decaimiento exponencial.

5. **Visualizador Canvas 2D en Tiempo Real (60 FPS):**
   - **Modo Osciloscopio (Waveform):** Haz de fósforo cian con persistencia de brillo analógico y retícula retro.
   - **Modo Analizador FFT (Spectrum):** Ecualizador gráfico neón de 64 bandas con indicadores de pico.
   - Efecto CRT con líneas de escaneo (*scanlines*).

6. **Secuenciador de 16 Pasos & Drum Machine 80s:**
   - Reloj de audio de alta precisión basado en `audioContext.currentTime` sin jitter temporal.
   - 4 pistas de percusión sintetizadas en tiempo real: Kick (barrido de tono 808), Snare (ruido blanco + tono), Hi-Hat (metálico) y Tom.
   - Pistas melódicas de sintetizador sincronizadas.
   - Control de tempo BPM (60 a 180), botones de Play, Pausa, Stop, Limpieza y Generador de Patrones Aleatorios (*Random*).

7. **Teclado Visual & Control MIDI:**
   - Teclado de piano táctil e interactivo en pantalla (2 octavas) con selector de transposición de octavas.
   - Mapeo ergonómico para teclado de ordenador QWERTY.
   - Detección automática de controladores y teclados MIDI físicos vía **Web MIDI API**.

8. **Banco de Presets & Grabador de Audio:**
   - Presets de fábrica incluidos: *Blade Runner Lead*, *Cyberpunk Bass*, *Neon Dreams Pad*, *Outrun 1986 Brass*, *Chiptune Arcade Arp*.
   - Capacidad de guardar presets personalizados en `localStorage`.
   - Grabador de sesión integrado con descarga de archivo de audio.

---

## ⌨️ Mapeo del Teclado de Computadora (QWERTY)

### Octava Inferior:
| Tecla | Nota |
| :---: | :---: |
| **Z** | Do (C) |
| **S** | Do# (C#) |
| **X** | Re (D) |
| **D** | Re# (D#) |
| **C** | Mi (E) |
| **V** | Fa (F) |
| **G** | Fa# (F#) |
| **B** | Sol (G) |
| **H** | Sol# (G#) |
| **N** | La (A) |
| **J** | La# (A#) |
| **M** | Si (B) |

### Octava Superior:
| Tecla | Nota |
| :---: | :---: |
| **Q** | Do (C) |
| **2** | Do# (C#) |
| **W** | Re (D) |
| **3** | Re# (D#) |
| **E** | Mi (E) |
| **R** | Fa (F) |
| **5** | Fa# (F#) |
| **T** | Sol (G) |
| **6** | Sol# (G#) |
| **Y** | La (A) |
| **7** | La# (A#) |
| **U** | Si (B) |
| **I** | Do (C) |

### Atajos Globales:
* **Espacio:** Reproducir / Pausar el Secuenciador de 16 pasos.
* **Flecha Arriba / Abajo:** Subir o bajar una octava en el teclado.

---

## 🚀 Cómo Ejecutar

El proyecto no requiere dependencias externas ni compiladores; corre directamente en cualquier navegador moderno:

1. Abre `index.html` en tu navegador o levanta un servidor local:
   ```bash
   npx serve .
   # o
   python -m http.server 8000
   ```
2. Haz clic en la pantalla para activar el motor de audio y ¡empieza a crear música Synthwave!
