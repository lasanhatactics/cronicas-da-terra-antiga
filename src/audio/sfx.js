// ============================================================================
// src/audio/sfx.js
// VFX/SFX APPROACH (v3):
// - SFX are 100% synthesized WebAudio (no audio files): the Foley engine
//   pre-bakes short PCM buffers (bow twang via Karplus-Strong string, sword
//   swoosh + thud, arcane zap, hit thud, death) and plays them in two phases
//   synced to the board animation (~0.00s launch/swing -> ~0.40s impact, the
//   moment the projectile/slash visually lands at p>=0.50 of the anim).
// - Generic wrappers (playRanged/playMelee/playMagic/playHit/playDeath) map
//   an attack TYPE to its sound, so the engine/UI never pick buffers by name.
// - MUSIC is licensed MP3 files (assets/audio/, see MUSIC.md): the menu
//   track ("Darkness is Coming", Kevin MacLeod, CC-BY) and the combat track
//   ("Volatile Reaction", Kevin MacLeod, CC-BY) play through HTMLAudio,
//   looped. If a file fails to load (or the browser blocks autoplay), the
//   old synthesized WebAudio loop below takes over as a fallback, so the
//   game never goes silent by accident: Menu track: slow A-minor arpeggio
//   (~76 BPM). Combat track: faster D-minor drive (~132 BPM, bass pulse +
//   lead). Mute via the 🎵 Music button (setMusicEnabled/toggleMusic);
//   SFX mute is separate (setEnabled). Victory/defeat stingers are short
//   MP3 excerpts (same CC-BY tracks) with the synthesized fanfare as fallback.
// - VOLUME (2026-12-06): two user sliders (Music, SFX), 0-100, persisted by
//   the UI. Music volume scales every music source live (MP3 element, synth
//   fallback gain, stingers). SFX volume scales a dedicated Foley bus
//   (sfxGain) so it never touches the music. Per-track base volumes are
//   measured, not guessed: ffmpeg volumedetect mean dB — menu -18.4 dB,
//   combat -9.4 dB, victory stinger -13.0 dB, defeat stinger -17.2 dB. The
//   combat track is 9 dB hotter than the menu track, so at the same element
//   volume it sounds ~2.8x louder. Menu at 0.4 is the reference Renato
//   likes; combat at 0.14 matches it (0.4 * 10^(-9/20) = 0.142). The
//   stingers are one-shots but just as hot: victory excerpt mean -13.0 dB
//   -> base 0.21 (0.4 * 10^(-5.4/20)), defeat excerpt mean -17.2 dB ->
//   base 0.35 (0.4 * 10^(-1.2/20)). Mute is separate from volume: muting
// - ROBUSTNESS: every audio call is guarded — if AudioContext is unavailable
//   (or the browser blocks autoplay), _init() returns null, all play methods
//   no-op, and the game keeps working silently.
// - Original Foley engine below (Portuguese comments kept as-is).
// ============================================================================
// src/audio/sfx.js
// Motor de Áudio Foley Acústico & Modelagem Física (44.1kHz Stereo PCM + Reverb):
// - Zero ondas quadradas/triangulares "8-bit Atari"!
// - Sincronizado em 2 fases com a animação do tabuleiro (0.00s Lançamento/Golpe
//   -> ~0.40s Impacto Real ou Esquiva/Bloqueio, cravado com o shake visual!).
// - Each weapon and magic type has its own acoustics: steel, hammer/rock, string of
//   bow (Karplus-Strong), arrow impact, crackling fire, roots/wood,
//   abyssal vacuum, arcane discharge, water + healing harp, shadow cloak and pact!
// ============================================================================
(function (global) {
  'use strict';

  class RealisticFoleyEngine {
    constructor() {
      this.ctx = null;
      this.reverbNode = null;
      this.masterGain = null;
      this.enabled = true;
      this.buffers = {};
      // v3 music state: licensed MP3 files first (see MUSIC.md), with the
      // synthesized loop below as fallback if a file fails to load.
      this.musicEnabled = true;
      this.musicTrack = null;
      this.musicTimer = null;
      this.musicGain = null;
      // v3 volume sliders (2026-12-06): user level 0..1, default 100%.
      // musicVolume scales every music source live; sfxVolume scales the
      // dedicated Foley bus (sfxGain) created in _init().
      this.musicVolume = 1.0;
      this.sfxVolume = 1.0;
      this.sfxGain = null;       // dedicated gain node for SFX only
      this._musicStep = 0;
      this._musicNextTime = 0;
      this._fileMusic = null;        // HTMLAudio element for the current track
      this._fileMusicFailed = {};    // track -> true once a file has failed
      this._musicResumeArmed = false; // retry file music on next user gesture
    }

    _init() {
      if (!this.enabled) return null;
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return null;
        this.ctx = new AudioCtx();

        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = 0.72;
        this.masterGain.connect(this.ctx.destination);

        // Dedicated SFX bus: the volume slider scales this node live, so
        // SFX never touch the music (the synth musicGain stays on masterGain).
        this.sfxGain = this.ctx.createGain();
        this.sfxGain.gain.value = this.sfxVolume;
        this.sfxGain.connect(this.masterGain);

        // Acoustic reverb of a Stone Arena (short reflections + diffuse stereo tail)
        this.reverbNode = this.ctx.createConvolver();
        this.reverbNode.buffer = this._buildStoneArenaImpulse(1.25);
        this.reverbGain = this.ctx.createGain();
        this.reverbGain.gain.value = 0.26;
        this.reverbNode.connect(this.reverbGain);
        this.reverbGain.connect(this.sfxGain);

        this._prebakeAllFoleyBuffers();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return this.ctx;
    }

    setEnabled(flag) {
      this.enabled = !!flag;
    }

    toggle() {
      this.enabled = !this.enabled;
      if (this.enabled) this.playUiClick();
      return this.enabled;
    }

    _buildStoneArenaImpulse(seconds) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * seconds);
      const buf = this.ctx.createBuffer(2, len, sr);
      for (let ch = 0; ch < 2; ch++) {
        const d = buf.getChannelData(ch);
        let lp = 0;
        const earlyMs = ch === 0 ? [11, 24, 41, 63] : [14, 28, 46, 68];
        for (let e = 0; e < earlyMs.length; e++) {
          const idx = Math.floor((earlyMs[e] / 1000) * sr);
          if (idx < len) d[idx] += 0.32 * Math.pow(0.74, e);
        }
        for (let i = 0; i < len; i++) {
          const norm = i / len;
          const env = Math.exp(-norm * 5.4);
          const white = Math.random() * 2 - 1;
          lp += 0.16 * (white - lp);
          d[i] += lp * env * 0.42;
        }
      }
      return buf;
    }

    _playBuffer(name, rateJitter = 0.05, gainScale = 1.0, reverbSend = 0.32, delaySec = 0) {
      const ctx = this._init();
      if (!ctx || !this.buffers[name]) return;

      const src = ctx.createBufferSource();
      src.buffer = this.buffers[name];
      src.playbackRate.value = 1 + (Math.random() * 2 - 1) * rateJitter;

      const dry = ctx.createGain();
      dry.gain.value = gainScale;
      src.connect(dry);
      dry.connect(this.sfxGain || this.masterGain);

      if (reverbSend > 0.01 && this.reverbNode) {
        const wet = ctx.createGain();
        wet.gain.value = gainScale * reverbSend;
        src.connect(wet);
        wet.connect(this.reverbNode);
      }

      src.start(ctx.currentTime + Math.max(0, delaySec));
    }

    // Digital Biquad filter to sculpt wood, leather, air, stone and water
    _biquadProcess(input, sr, type, freq, q) {
      const out = new Float32Array(input.length);
      const w0 = (2 * Math.PI * Math.min(sr * 0.45, Math.max(20, freq))) / sr;
      const cosw = Math.cos(w0);
      const sinw = Math.sin(w0);
      const alpha = sinw / (2 * q);

      let b0, b1, b2, a0, a1, a2;
      if (type === 'lowpass') {
        b0 = (1 - cosw) / 2;
        b1 = 1 - cosw;
        b2 = (1 - cosw) / 2;
        a0 = 1 + alpha;
        a1 = -2 * cosw;
        a2 = 1 - alpha;
      } else if (type === 'highpass') {
        b0 = (1 + cosw) / 2;
        b1 = -(1 + cosw);
        b2 = (1 + cosw) / 2;
        a0 = 1 + alpha;
        a1 = -2 * cosw;
        a2 = 1 - alpha;
      } else {
        b0 = alpha;
        b1 = 0;
        b2 = -alpha;
        a0 = 1 + alpha;
        a1 = -2 * cosw;
        a2 = 1 - alpha;
      }

      b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
      let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < input.length; i++) {
        const x0 = input[i];
        const y0 = b0 * x0 + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
        x2 = x1; x1 = x0; y2 = y1; y1 = y0;
        out[i] = y0;
      }
      return out;
    }

    _makeBuffer(durationSec, generatorFn) {
      const sr = this.ctx.sampleRate;
      const len = Math.floor(sr * durationSec);
      const buf = this.ctx.createBuffer(2, len, sr);
      const L = buf.getChannelData(0);
      const R = buf.getChannelData(1);
      generatorFn(L, R, sr, len);

      for (let i = 0; i < len; i++) {
        L[i] = Math.tanh(L[i]);
        R[i] = Math.tanh(R[i]);
      }
      return buf;
    }

    _prebakeAllFoleyBuffers() {
      // ======================================================================
      // TABLE INTERACTION / UI / EQUIPMENT / FOOTSTEPS
      // ======================================================================

      // 1. Toque seco em peça de madeira/ardósia (estilo tabuleiro físico / BG3)
      this.buffers.ui_click = this._makeBuffer(0.06, (L, R, sr, len) => {
        const noise = new Float32Array(len);
        for (let i = 0; i < len; i++) noise[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.007));
        const wood = this._biquadProcess(noise, sr, 'bandpass', 740, 3.4);
        const slate = this._biquadProcess(noise, sr, 'bandpass', 2100, 4.8);
        for (let i = 0; i < len; i++) {
          const v = wood[i] * 1.5 + slate[i] * 0.75;
          L[i] = v; R[i] = v * 0.94;
        }
      });

      // 2. Boot step on a stone slab with grains of sand/gravel
      this.buffers.footstep = this._makeBuffer(0.17, (L, R, sr, len) => {
        const raw = new Float32Array(len);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const heel = Math.sin(2 * Math.PI * 88 * t * Math.exp(-t * 18)) * Math.exp(-t * 38) * 0.62;
          const grit = (Math.random() < 0.13 ? (Math.random() * 2 - 1) : 0) * Math.exp(-t * 25) * 0.75;
          raw[i] = heel + grit;
        }
        const stone = this._biquadProcess(raw, sr, 'lowpass', 1850, 0.9);
        for (let i = 0; i < len; i++) {
          L[i] = stone[i] * 1.25;
          R[i] = stone[i] * 1.18;
        }
      });

      // 3. Equipar item (couro esticando + fivela metálica inarmônica)
      this.buffers.equip = this._makeBuffer(0.36, (L, R, sr, len) => {
        const leather = new Float32Array(len);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          leather[i] = (Math.random() * 2 - 1) * Math.sin(Math.min(Math.PI, t * 22)) * Math.exp(-t * 9.5) * 0.38;
        }
        const softLeather = this._biquadProcess(leather, sr, 'bandpass', 590, 1.4);
        const modes = [2280, 3790, 5480, 7610];
        const latchIdx = Math.floor(sr * 0.08);
        for (let i = 0; i < len; i++) {
          let buckle = 0;
          if (i >= latchIdx) {
            const lt = (i - latchIdx) / sr;
            for (let m = 0; m < modes.length; m++) {
              buckle += Math.sin(2 * Math.PI * modes[m] * lt) * Math.exp(-lt * (30 + m * 9)) * (0.15 / (m + 1));
            }
          }
          L[i] = softLeather[i] + buckle;
          R[i] = softLeather[i] * 0.96 + buckle;
        }
      });

      // ======================================================================
      // FASE 1 (0.00s): GOLPES NO AR, DISPAROS E CONJURAÇÕES
      // ======================================================================

      // 4. Blade cut slicing the air (fast, sharp, with a light steel scrape)
      this.buffers.swing_blade = this._makeBuffer(0.30, (L, R, sr, len) => {
        let lp1 = 0, lp2 = 0;
        const steelModes = [2650, 4310, 6190];
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const w = Math.random() * 2 - 1;
          const env = Math.pow(Math.min(1, t / 0.085), 2.2) * Math.exp(-Math.max(0, t - 0.075) * 19);
          lp1 += (0.09 + 0.36 * env) * (w - lp1);
          lp2 += 0.045 * (lp1 - lp2);
          let sheen = 0;
          for (let m = 0; m < steelModes.length; m++) {
            sheen += Math.sin(2 * Math.PI * steelModes[m] * t) * Math.exp(-t * 28) * 0.022;
          }
          const s = (lp1 - lp2) * env * 1.55 + sheen;
          L[i] = s * 1.05;
          R[i] = s * 0.9;
        }
      });

      // 5. Steel whirlwind / Multiple burst (3 fast spinning cuts)
      this.buffers.swing_whirlwind = this._makeBuffer(0.44, (L, R, sr, len) => {
        const offsets = [0.0, 0.12, 0.24];
        for (let o = 0; o < offsets.length; o++) {
          const start = Math.floor(offsets[o] * sr);
          let lp1 = 0, lp2 = 0;
          const panL = o % 2 === 0 ? 1.05 : 0.7;
          const panR = o % 2 === 0 ? 0.7 : 1.05;
          for (let i = start; i < len; i++) {
            const t = (i - start) / sr;
            if (t > 0.22) break;
            const w = Math.random() * 2 - 1;
            const env = Math.pow(Math.min(1, t / 0.06), 2) * Math.exp(-Math.max(0, t - 0.05) * 22);
            lp1 += (0.08 + 0.34 * env) * (w - lp1);
            lp2 += 0.04 * (lp1 - lp2);
            const whoosh = (lp1 - lp2) * env * 1.25;
            L[i] += whoosh * panL;
            R[i] += whoosh * panR;
          }
        }
      });

      // 6. Heavy weapon swing (hammer / mace / shield displacing low air)
      this.buffers.swing_heavy = this._makeBuffer(0.36, (L, R, sr, len) => {
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const w = Math.random() * 2 - 1;
          const env = Math.pow(Math.min(1, t / 0.14), 2) * Math.exp(-Math.max(0, t - 0.12) * 14);
          lp += (0.04 + 0.14 * env) * (w - lp);
          L[i] = lp * env * 2.1;
          R[i] = lp * env * 1.95;
        }
      });

      // 7. Bow/Crossbow Shot (Plucked Karplus-Strong string + arrow feathers tearing the air)
      this.buffers.bow_release = this._makeBuffer(0.34, (L, R, sr, len) => {
        const period = Math.floor(sr / 142);
        const delayLine = new Float32Array(period);
        for (let i = 0; i < period; i++) delayLine[i] = (Math.random() * 2 - 1) * 0.75;
        let ptr = 0, prev = 0, airLp = 0;

        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const cur = delayLine[ptr];
          delayLine[ptr] = (cur + prev) * 0.491;
          prev = cur;
          ptr = (ptr + 1) % period;

          const w = Math.random() * 2 - 1;
          airLp += 0.34 * (w - airLp);
          const arrowZip = (w - airLp) * Math.sin(Math.min(Math.PI, t * 14)) * Math.exp(-t * 9.5) * 0.42;
          const woodFlex = Math.sin(2 * Math.PI * 195 * t) * Math.exp(-t * 35) * 0.25;

          const s = cur * Math.exp(-t * 7.5) + arrowZip + woodFlex;
          L[i] = s;
          R[i] = s * 0.93;
        }
      });

      // 8. Fire Conjuration (Hot air ignition + crackling flame)
      this.buffers.cast_fire = this._makeBuffer(0.45, (L, R, sr, len) => {
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const w = Math.random() * 2 - 1;
          lp += 0.055 * (w - lp);
          const env = Math.min(1, t / 0.11) * Math.exp(-Math.max(0, t - 0.12) * 5.5);
          const crackle = Math.random() < 0.005 ? (Math.random() * 2 - 1) * 0.5 * env : 0;
          L[i] = lp * env * 2.2 + crackle;
          R[i] = lp * env * 2.05 - crackle * 0.8;
        }
      });

      // 9. Conjuração Arcana / Mental (Pulso cristalino + faíscas de éter)
      this.buffers.cast_arcane = this._makeBuffer(0.42, (L, R, sr, len) => {
        const partials = [329.63, 493.88, 739.99, 1108.73];
        let hpLp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const env = Math.min(1, t / 0.05) * Math.exp(-t * 6.5);
          let glass = 0;
          for (let p = 0; p < partials.length; p++) {
            glass += Math.sin(2 * Math.PI * partials[p] * (1 + t * 0.08) * t) * (0.18 / (p + 1));
          }
          const w = Math.random() * 2 - 1;
          hpLp += 0.25 * (w - hpLp);
          const spark = Math.random() < 0.006 ? (w - hpLp) * 0.55 * env : 0;
          L[i] = glass * env * 1.4 + spark;
          R[i] = glass * env * 1.35 - spark;
        }
      });

      // 10. Conjuração Abissal / Vácuo (Implosão gravitacional grave puxando o ar)
      this.buffers.cast_void = this._makeBuffer(0.46, (L, R, sr, len) => {
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const revEnv = Math.pow(Math.min(1, t / 0.34), 2.4) * Math.exp(-Math.max(0, t - 0.34) * 18);
          const w = Math.random() * 2 - 1;
          lp += 0.04 * (w - lp);
          const subInhale = Math.sin(2 * Math.PI * (92 - 44 * (t / 0.46)) * t) * revEnv * 0.75;
          L[i] = subInhale + lp * revEnv * 1.6;
          R[i] = subInhale + lp * revEnv * 1.5;
        }
      });

      // 11. Roots / Nature Conjuration (Creaking wood + leaves and earth opening)
      this.buffers.cast_roots = this._makeBuffer(0.45, (L, R, sr, len) => {
        const creaks = [0.02, 0.09, 0.17, 0.26];
        const rawLeaves = new Float32Array(len);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          rawLeaves[i] = (Math.random() * 2 - 1) * Math.sin(Math.min(Math.PI, t * 9)) * Math.exp(-t * 4.5) * 0.32;
        }
        const leaves = this._biquadProcess(rawLeaves, sr, 'bandpass', 2400, 1.8);
        for (let i = 0; i < len; i++) {
          L[i] = leaves[i];
          R[i] = leaves[i] * 0.92;
        }
        for (const cStart of creaks) {
          const sIdx = Math.floor(cStart * sr);
          const dur = Math.floor(0.065 * sr);
          const baseF = 155 + Math.random() * 95;
          for (let k = 0; k < dur && sIdx + k < len; k++) {
            const kt = k / sr;
            const woodCreak = Math.sin(2 * Math.PI * baseF * kt + Math.sin(kt * 210) * 1.2) * Math.exp(-kt * 42) * 0.36;
            L[sIdx + k] += woodCreak;
            R[sIdx + k] += woodCreak * 0.95;
          }
        }
      });

      // 12. Teleport / Agile Leap (Sudden wind / short vacuum displacement)
      this.buffers.teleport_whoosh = this._makeBuffer(0.32, (L, R, sr, len) => {
        const raw = new Float32Array(len);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const env = Math.sin(Math.min(Math.PI, (t / 0.26) * Math.PI)) * Math.exp(-t * 5);
          raw[i] = (Math.random() * 2 - 1) * env;
        }
        const wind = this._biquadProcess(raw, sr, 'bandpass', 540, 1.2);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const sub = Math.sin(2 * Math.PI * (140 * Math.exp(-t * 9)) * t) * Math.exp(-t * 14) * 0.45;
          L[i] = wind[i] * 1.6 + sub;
          R[i] = wind[i] * 1.45 + sub;
        }
      });

      // 13. Healing / Restorative Waters (Organic water drops + soft acoustic harp)
      this.buffers.heal_water = this._makeBuffer(0.85, (L, R, sr, len) => {
        const notes = [
          { f: 392.00, start: 0.02 },
          { f: 493.88, start: 0.10 },
          { f: 587.33, start: 0.18 },
          { f: 783.99, start: 0.26 }
        ];
        const drops = [0.01, 0.08, 0.16, 0.25, 0.36];
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          let sumL = 0, sumR = 0;
          for (let n = 0; n < notes.length; n++) {
            const nt = t - notes[n].start;
            if (nt >= 0) {
              const f = notes[n].f;
              const harp =
                Math.sin(2 * Math.PI * f * nt) * Math.exp(-nt * 4.4) * 0.22 +
                Math.sin(2 * Math.PI * f * 2 * nt) * Math.exp(-nt * 10.0) * 0.07 +
                Math.sin(2 * Math.PI * f * 3 * nt) * Math.exp(-nt * 17.0) * 0.025;
              sumL += harp * (n % 2 === 0 ? 1.0 : 0.78);
              sumR += harp * (n % 2 === 0 ? 0.78 : 1.0);
            }
          }
          L[i] = sumL;
          R[i] = sumR;
        }
        // Gotas reais de água subindo levemente de tom (bolha acústica)
        for (const dStart of drops) {
          const sIdx = Math.floor(dStart * sr);
          const dur = Math.floor(0.035 * sr);
          const f0 = 650 + Math.random() * 550;
          for (let k = 0; k < dur && sIdx + k < len; k++) {
            const kt = k / sr;
            const drop = Math.sin(2 * Math.PI * (f0 + kt * 4200) * kt) * Math.exp(-kt * 95) * 0.18;
            L[sIdx + k] += drop;
            R[sIdx + k] += drop * 0.9;
          }
        }
      });

      // 14. Stance / Aegis / Golden Buff (Warm bronze/light shield resonance)
      this.buffers.buff_gold = this._makeBuffer(0.68, (L, R, sr, len) => {
        const chord = [220.0, 329.63, 440.0, 659.25];
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const env = Math.min(1, t / 0.08) * Math.exp(-t * 4.2);
          const shieldTap = Math.sin(2 * Math.PI * 135 * t) * Math.exp(-t * 28) * 0.55;
          let warm = 0;
          for (let c = 0; c < chord.length; c++) {
            warm += Math.sin(2 * Math.PI * chord[c] * t) * (0.16 / (c + 1));
          }
          L[i] = shieldTap + warm * env * 1.5;
          R[i] = shieldTap + warm * env * 1.45;
        }
      });

      // 15. Shadow Cloak / Stealth (Heavy cloth + dark stealthy breath)
      this.buffers.buff_shadow = this._makeBuffer(0.48, (L, R, sr, len) => {
        const raw = new Float32Array(len);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          raw[i] = (Math.random() * 2 - 1) * Math.sin(Math.min(Math.PI, t * 11)) * Math.exp(-t * 6.5);
        }
        const cloth = this._biquadProcess(raw, sr, 'bandpass', 420, 1.5);
        const whisper = this._biquadProcess(raw, sr, 'bandpass', 1650, 3.0);
        for (let i = 0; i < len; i++) {
          L[i] = cloth[i] * 1.4 + whisper[i] * 0.45;
          R[i] = cloth[i] * 1.3 - whisper[i] * 0.45;
        }
      });

      // 16. Blood Pact (Double visceral heartbeat + runic hiss)
      this.buffers.blood_pact = this._makeBuffer(0.62, (L, R, sr, len) => {
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const beat1 = Math.sin(2 * Math.PI * 58 * t) * Math.exp(-t * 24) * 0.95;
          const beat2 = t >= 0.16 ? Math.sin(2 * Math.PI * 66 * (t - 0.16)) * Math.exp(-(t - 0.16) * 20) * 0.85 : 0;
          const w = Math.random() * 2 - 1;
          lp += 0.14 * (w - lp);
          const sizzle = (w - lp) * Math.exp(-t * 6.5) * 0.22;
          L[i] = beat1 + beat2 + sizzle;
          R[i] = beat1 + beat2 + sizzle * 0.9;
        }
      });

      // ======================================================================
      // FASE 2 (~0.40s): IMPACTOS REAIS NO ALVO OU ESQUIVA / BLOQUEIO
      // ======================================================================

      // 17. Blade Impact on Armor/Flesh
      this.buffers.impact_blade = this._makeBuffer(0.36, (L, R, sr, len) => {
        const bladeModes = [1890, 3340, 5120];
        const rawCrunch = new Float32Array(len);
        for (let i = 0; i < len; i++) {
          rawCrunch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.032));
        }
        const crunch = this._biquadProcess(rawCrunch, sr, 'bandpass', 950, 1.3);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const thud = Math.sin(2 * Math.PI * (112 * Math.exp(-t * 14) + 42) * t) * Math.exp(-t * 22) * 0.95;
          let ring = 0;
          for (let m = 0; m < bladeModes.length; m++) {
            ring += Math.sin(2 * Math.PI * bladeModes[m] * t) * Math.exp(-t * (20 + m * 7)) * 0.06;
          }
          const s = thud + crunch[i] * 1.35 + ring;
          L[i] = s;
          R[i] = s * 0.96;
        }
      });

      // 18. Blunt Impact / Crushing with Stone Debris
      this.buffers.impact_smash = this._makeBuffer(0.58, (L, R, sr, len) => {
        const debrisTimes = Array.from({ length: 18 }, () => Math.floor(Math.random() * sr * 0.34));
        let rumbleLp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const subDrop = Math.sin(2 * Math.PI * (82 * Math.exp(-t * 9) + 34) * t) * Math.exp(-t * 9.5) * 1.15;
          const w = Math.random() * 2 - 1;
          rumbleLp += 0.085 * (w - rumbleLp);
          const rockCrack = w * Math.exp(-t * 42) * 0.7;
          const v = subDrop + rumbleLp * Math.exp(-t * 7.5) * 1.1 + rockCrack;
          L[i] = v;
          R[i] = v * 0.95;
        }
        for (const dIdx of debrisTimes) {
          const rockFreq = 440 + Math.random() * 1050;
          const dur = Math.floor(sr * 0.024);
          const pan = 0.3 + Math.random() * 0.7;
          for (let k = 0; k < dur && dIdx + k < len; k++) {
            const kt = k / sr;
            const clack = Math.sin(2 * Math.PI * rockFreq * kt) * Math.exp(-kt * 135) * 0.22;
            L[dIdx + k] += clack * pan;
            R[dIdx + k] += clack * (1 - pan * 0.5);
          }
        }
      });

      // 19. Arrow Impact Embedding in Leather/Wood (dry "Thunk!")
      this.buffers.impact_arrow = this._makeBuffer(0.24, (L, R, sr, len) => {
        const raw = new Float32Array(len);
        for (let i = 0; i < len; i++) raw[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.014));
        const leather = this._biquadProcess(raw, sr, 'bandpass', 720, 2.0);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const shaftVibration = Math.sin(2 * Math.PI * 156 * t) * Math.exp(-t * 36) * 0.85;
          const s = shaftVibration + leather[i] * 1.5;
          L[i] = s;
          R[i] = s * 0.95;
        }
      });

      // 20. Explosão de Fogo no Impacto (Estrondo de combustão + brasas estalando)
      this.buffers.impact_fire = this._makeBuffer(0.68, (L, R, sr, len) => {
        let lp = 0;
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const boom = Math.sin(2 * Math.PI * (74 * Math.exp(-t * 6) + 31) * t) * Math.exp(-t * 6.8) * 0.95;
          const w = Math.random() * 2 - 1;
          lp += 0.045 * (w - lp);
          const roar = lp * Math.exp(-t * 4.2) * 2.3;
          const crackle = Math.random() < 0.0055 ? (Math.random() * 2 - 1) * Math.exp(-t * 3.5) * 0.55 : 0;
          L[i] = boom + roar + crackle;
          R[i] = boom + roar * 0.94 - crackle * 0.8;
        }
      });

      // 21. Impacto Arcano / Vácuo / Raízes
      this.buffers.impact_arcane = this._makeBuffer(0.42, (L, R, sr, len) => {
        const modes = [620, 1280, 2490, 3920];
        const raw = new Float32Array(len);
        for (let i = 0; i < len; i++) raw[i] = (Math.random() * 2 - 1) * Math.exp(-i / (sr * 0.028));
        const snap = this._biquadProcess(raw, sr, 'bandpass', 1550, 1.8);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const pulse = Math.sin(2 * Math.PI * 96 * t) * Math.exp(-t * 18) * 0.75;
          let crystal = 0;
          for (let m = 0; m < modes.length; m++) {
            crystal += Math.sin(2 * Math.PI * modes[m] * t) * Math.exp(-t * (16 + m * 5)) * 0.09;
          }
          L[i] = pulse + snap[i] * 1.2 + crystal;
          R[i] = pulse + snap[i] * 1.1 + crystal * 0.9;
        }
      });

      // 22. Extra CRITICAL HIT Layer (Visceral impact + anvil/forged-steel resonance)
      this.buffers.impact_crit = this._makeBuffer(0.52, (L, R, sr, len) => {
        const anvilModes = [1520, 2840, 4190, 6280];
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const heavyPunch = Math.sin(2 * Math.PI * (98 * Math.exp(-t * 11) + 38) * t) * Math.exp(-t * 11) * 0.85;
          let ring = 0;
          for (let m = 0; m < anvilModes.length; m++) {
            ring += Math.sin(2 * Math.PI * anvilModes[m] * t) * Math.exp(-t * (8.5 + m * 3.5)) * (0.14 / (m + 1));
          }
          L[i] = heavyPunch + ring;
          R[i] = heavyPunch + ring * 0.92;
        }
      });

      // 23. DODGE / SHIELD BLOCK (Dodge wind + dry hit on shield/stone, NO flesh sound!)
      this.buffers.impact_miss = this._makeBuffer(0.24, (L, R, sr, len) => {
        const raw = new Float32Array(len);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          raw[i] = (Math.random() * 2 - 1) * Math.sin(Math.min(Math.PI, t * 20)) * Math.exp(-t * 13);
        }
        const dodgeAir = this._biquadProcess(raw, sr, 'bandpass', 1100, 1.6);
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          const shieldKnock = Math.sin(2 * Math.PI * 235 * t) * Math.exp(-t * 48) * 0.42;
          const deflectClink = Math.sin(2 * Math.PI * 2920 * t) * Math.exp(-t * 65) * 0.08;
          L[i] = dodgeAir[i] * 1.1 + shieldKnock + deflectClink;
          R[i] = dodgeAir[i] * 0.95 + shieldKnock + deflectClink;
        }
      });

      // 24. Arena Victory (Deep Taiko war drum + warm heraldic horn chord)
      this.buffers.victory = this._makeBuffer(1.45, (L, R, sr, len) => {
        const chord = [146.83, 220.00, 293.66, 369.99];
        for (let i = 0; i < len; i++) {
          const t = i / sr;
          let drum = Math.sin(2 * Math.PI * (76 * Math.exp(-t * 12) + 42) * t) * Math.exp(-t * 8) * 0.85;
          if (t >= 0.26) {
            const dt = t - 0.26;
            drum += Math.sin(2 * Math.PI * (82 * Math.exp(-dt * 10) + 45) * dt) * Math.exp(-dt * 5.5) * 0.9;
          }

          let brassL = 0, brassR = 0;
          const brassAttack = Math.min(1, Math.pow(t / 0.28, 1.8)) * Math.exp(-Math.max(0, t - 0.45) * 2.4);
          for (let c = 0; c < chord.length; c++) {
            const f = chord[c];
            const horn =
              Math.sin(2 * Math.PI * f * t) * 0.14 +
              Math.sin(2 * Math.PI * f * 2 * t) * 0.07 +
              Math.sin(2 * Math.PI * f * 3 * t) * 0.03;
            brassL += horn * (c % 2 === 0 ? 1.0 : 0.8);
            brassR += horn * (c % 2 === 0 ? 0.8 : 1.0);
          }

          L[i] = drum * 0.8 + brassL * brassAttack;
          R[i] = drum * 0.8 + brassR * brassAttack;
        }
      });
    }

    playUiClick() {
      this._playBuffer('ui_click', 0.06, 0.72, 0.06);
    }

    playEquip() {
      this._playBuffer('equip', 0.04, 0.92, 0.2);
    }

    playStep(stepCount = 2) {
      const steps = Math.max(1, Math.min(5, stepCount));
      const totalDur = Math.max(0.32, Math.min(0.75, steps * 0.16));
      const interval = totalDur / steps;
      for (let i = 0; i < steps; i++) {
        this._playBuffer('footstep', 0.12, 0.85, 0.22, i * interval);
      }
    }

    // One-shot stinger from an MP3 file; returns true if the file started
    // playing, false if there is no Audio support or the file failed (the
    // caller then plays the synthesized fallback instead).
    // `baseVolume` is the element volume at slider 100% (measured against
    // the menu reference); the Music slider scales it live.
    _playFileStinger(src, baseVolume) {
      try {
        if (typeof Audio === 'undefined' || !this.enabled) return false;
        const a = new Audio(src);
        a.volume = (baseVolume == null ? 0.5 : baseVolume) * this.musicVolume;
        const p = a.play();
        if (p && p.catch) p.catch(() => { /* autoplay blocked: stay silent */ });
        return true;
      } catch (_) { return false; }
    }

    playVictoryFanfare() {
      // Licensed stinger first (20s excerpt of "Strength of the Titans",
      // base 0.21 — measured 5.4 dB hotter than the menu reference);
      // the synthesized fanfare is the fallback if the file cannot play.
      if (!this._playFileStinger('assets/audio/stinger_victory.mp3', 0.21)) {
        this._playBuffer('victory', 0.0, 0.95, 0.55);
      }
    }

    playDefeatStinger() {
      // Licensed stinger (20s excerpt of "Hero Down", base 0.35 —
      // measured 1.2 dB hotter than the menu reference); silent fallback.
      this._playFileStinger('assets/audio/stinger_defeat.mp3', 0.35);
    }

    // ---------------- v3 MUSIC (synthesized WebAudio loop) ----------------
    setMusicEnabled(flag) {
      this.musicEnabled = !!flag;
      if (!this.musicEnabled) this.stopMusic();
    }

    toggleMusic() {
      this.musicEnabled = !this.musicEnabled;
      if (!this.musicEnabled) this.stopMusic();
      else if (this.musicTrack) this._startMusicLoop(this.musicTrack);
      return this.musicEnabled;
    }

    // ---------------- v3 VOLUME SLIDERS (2026-12-06) ----------------
    // Music volume (0..1, default 1 = slider 100%) scales every music
    // source LIVE: the playing MP3 element, the synth-loop musicGain, and
    // stingers (base * slider). SFX volume scales the Foley bus (sfxGain)
    // live. Mute (musicEnabled / enabled) is separate from volume: muting
    // stops the music and remembers the slider level; slider at 0 is
    // silent but keeps the track "on".
    _clamp01(v) {
      v = Number(v);
      if (!isFinite(v)) return 1;
      return Math.max(0, Math.min(1, v));
    }

    // Per-track MP3 base volume (element volume at slider 100%). Menu is
    // the reference Renato likes (0.4); combat is measured 9 dB hotter,
    // so 0.14 matches it. Stinger bases live at the call sites.
    _fileMusicBaseVolume(track) {
      return track === 'combat' ? 0.14 : 0.4;
    }

    _applyMusicVolume() {
      if (this._fileMusic) {
        try { this._fileMusic.volume = this._fileMusicBaseVolume(this.musicTrack) * this.musicVolume; } catch (_) {}
      }
      if (this.musicGain) {
        try { this.musicGain.gain.value = 0.16 * this.musicVolume; } catch (_) {}
      }
    }

    setMusicVolume(v) {
      v = this._clamp01(v);
      this.musicVolume = v;
      this._applyMusicVolume();
      return this.musicVolume;
    }

    getMusicVolume() { return this.musicVolume; }

    setSfxVolume(v) {
      v = this._clamp01(v);
      this.sfxVolume = v;
      if (this.sfxGain) {
        try { this.sfxGain.gain.value = v; } catch (_) {}
      }
      return this.sfxVolume;
    }

    getSfxVolume() { return this.sfxVolume; }

    startMenuMusic() { this._startMusicLoop('menu'); }
    startCombatMusic() { this._startMusicLoop('combat'); }

    stopMusic() {
      if (this.musicTimer) { clearInterval(this.musicTimer); this.musicTimer = null; }
      if (this._fileMusic) {
        try { this._fileMusic.pause(); } catch (_) {}
        this._fileMusic = null;
      }
      this.musicTrack = null;
    }

    // Licensed track files (relative paths: works on http:// and file://,
    // like every other asset). See MUSIC.md for licenses + attribution.
    _musicFileFor(track) {
      return track === 'combat'
        ? 'assets/audio/combat_volatile_reaction.mp3'
        : 'assets/audio/menu_darkness_is_coming.mp3';
    }

    // Try the licensed MP3 for this track. Returns true if file playback
    // started (or is pending on a user gesture), false if the file cannot
    // be used at all — the caller then falls back to the synth loop.
    _startFileMusic(track) {
      try {
        if (typeof Audio === 'undefined' || this._fileMusicFailed[track]) return false;
        if (this._fileMusic) { try { this._fileMusic.pause(); } catch (_) {} }
        const a = new Audio(this._musicFileFor(track));
        a.loop = true;
        a.volume = this._fileMusicBaseVolume(track) * this.musicVolume;
        a.onerror = () => {
          // File missing/corrupt: remember it and fall back to the synth
          // loop so the game never goes silent.
          this._fileMusicFailed[track] = true;
          if (this._fileMusic === a) this._fileMusic = null;
          if (this.musicEnabled && this.musicTrack === track) this._startSynthLoop(track);
        };
        this._fileMusic = a;
        const p = a.play();
        if (p && p.catch) {
          p.catch(() => {
            // Autoplay blocked before any user gesture: keep the track
            // armed and retry on the next pointer/key gesture.
            if (this._fileMusic === a) this._armMusicResumeOnGesture();
          });
        }
        return true;
      } catch (_) { return false; }
    }

    _armMusicResumeOnGesture() {
      if (this._musicResumeArmed || typeof document === 'undefined') return;
      this._musicResumeArmed = true;
      const resume = () => {
        this._musicResumeArmed = false;
        try { document.removeEventListener('pointerdown', resume); } catch (_) {}
        try { document.removeEventListener('keydown', resume); } catch (_) {}
        if (this.musicEnabled && this.musicTrack && this._fileMusic) {
          const p = this._fileMusic.play();
          if (p && p.catch) p.catch(() => {});
        }
      };
      try {
        document.addEventListener('pointerdown', resume);
        document.addEventListener('keydown', resume);
      } catch (_) { this._musicResumeArmed = false; }
    }

    _ensureMusicCtx() {
      if (!this.musicEnabled) return null;
      // _init() refuses when SFX are muted; music has its own toggle, so
      // briefly allow init, then restore the SFX flag.
      const wasEnabled = this.enabled;
      this.enabled = true;
      let ctx = null;
      try { ctx = this._init(); } catch (_) { ctx = null; }
      this.enabled = wasEnabled;
      return ctx;
    }

    _midiToFreq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

    _playMusicNote(freq, time, dur, type, vol) {
      try {
        const ctx = this.ctx;
        if (!ctx || !this.musicGain) return;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = type;
        osc.frequency.value = freq;
        g.gain.setValueAtTime(0.0001, time);
        g.gain.linearRampToValueAtTime(vol, time + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(time);
        osc.stop(time + dur + 0.05);
      } catch (_) { /* silent: music must never break the game */ }
    }

    _startMusicLoop(track) {
      if (!this.musicEnabled) return;
      if (this.musicTrack === track && (this.musicTimer || this._fileMusic)) return;
      this.stopMusic();
      this.musicTrack = track;
      // Licensed MP3 first; the synthesized loop below is the fallback.
      if (this._startFileMusic(track)) return;
      this._startSynthLoop(track);
    }

    // Synthesized WebAudio loop — fallback when the licensed file cannot
    // play (missing file, no Audio support, autoplay blocked and no gesture
    // yet). Kept from v3: menu A-minor arpeggio, combat D-minor drive.
    _startSynthLoop(track) {
      const ctx = this._ensureMusicCtx();
      if (!ctx) return; // no AudioContext: game continues silently
      try {
        if (!this.musicGain) {
          this.musicGain = ctx.createGain();
          this.musicGain.connect(this.masterGain);
        }
        this.musicGain.gain.value = 0.16 * this.musicVolume;
      } catch (_) { return; }
      this.musicTrack = track;
      this._musicStep = 0;
      this._musicNextTime = ctx.currentTime + 0.1;
      // Menu: slow A-minor arpeggio (76 BPM). Combat: faster D-minor drive
      // (132 BPM) with a bass pulse under the lead. [midi, beats]; 0 = rest.
      const patterns = {
        menu: { bpm: 76, lead: [[69,1],[0,1],[72,1],[76,1],[74,1],[72,1],[69,1],[67,1]], bass: [[45,2],[41,2],[48,2],[43,2]] },
        combat: { bpm: 132, lead: [[74,0.5],[77,0.5],[81,0.5],[77,0.5],[74,0.5],[72,0.5],[74,1],[0,1]], bass: [[50,1],[50,1],[53,1],[50,1],[48,1],[48,1],[55,1],[50,1]] }
      };
      const pat = patterns[track] || patterns.menu;
      const beatSec = 60 / pat.bpm;
      const totalBeats = pat.lead.reduce((a, n) => a + n[1], 0);
      this.musicTimer = setInterval(() => {
        try {
          if (!this.musicEnabled || this.musicTrack !== track) { this.stopMusic(); return; }
          while (this._musicNextTime < ctx.currentTime + 0.3) {
            const stepBeats = this._musicStep % totalBeats;
            let acc = 0;
            for (const [midi, beats] of pat.lead) {
              if (stepBeats >= acc && stepBeats < acc + beats && midi > 0) {
                this._playMusicNote(this._midiToFreq(midi), this._musicNextTime, beatSec * beats * 0.95, 'triangle', 0.5);
              }
              acc += beats;
            }
            acc = 0;
            for (const [midi, beats] of pat.bass) {
              if (stepBeats >= acc && stepBeats < acc + beats && midi > 0) {
                this._playMusicNote(this._midiToFreq(midi), this._musicNextTime, beatSec * beats * 0.95, 'sine', 0.7);
              }
              acc += beats;
            }
            this._musicNextTime += beatSec * 0.5;
            this._musicStep += 0.5;
          }
        } catch (_) { this.stopMusic(); }
      }, 120);
    }

    // ---------------- v3 GENERIC SFX (by attack type, not buffer name) ----------------
    playRanged() { // bow twang / whoosh, then arrow impact ~300ms later
      this._playBuffer('bow_release', 0.05, 0.95, 0.25, 0);
      this._playBuffer('impact_arrow', 0.06, 0.96, 0.38, 0.3);
    }
    playMelee() { // sword swoosh + thud
      this._playBuffer('swing_blade', 0.07, 0.95, 0.24, 0);
      this._playBuffer('impact_blade', 0.06, 0.96, 0.38, 0.25);
    }
    playMagic() { // arcane zap / burst
      this._playBuffer('cast_arcane', 0.05, 0.9, 0.38, 0);
      this._playBuffer('impact_arcane', 0.06, 0.96, 0.38, 0.3);
    }
    playHit() { this._playBuffer('impact_blade', 0.06, 0.96, 0.38, 0); }
    playDeath() { // heavy thud + low pact tone
      this._playBuffer('impact_smash', 0.06, 0.95, 0.4, 0);
      this._playBuffer('blood_pact', 0.04, 0.7, 0.35, 0.05);
    }

    playForActionAnim(anim) {
      if (!anim || !this.enabled) return;

      if (anim.kind === 'move') {
        this.playStep(anim.path?.length || 2);
        return;
      }

      const style = anim.vfxStyle || 'slash';

      // Abilities without offensive impact (Heals, Shields, Stealth, Teleport, Pact)
      if (style === 'teleport') {
        this._playBuffer('teleport_whoosh', 0.06, 0.92, 0.35);
        return;
      }
      if (style === 'heal_water') {
        this._playBuffer('heal_water', 0.02, 0.92, 0.5);
        return;
      }
      if (style === 'buff_gold') {
        this._playBuffer('buff_gold', 0.03, 0.88, 0.45);
        return;
      }
      if (style === 'buff_shadow') {
        this._playBuffer('buff_shadow', 0.05, 0.95, 0.3);
        return;
      }
      if (style === 'blood_pact') {
        this._playBuffer('blood_pact', 0.04, 0.95, 0.35);
        return;
      }

      // FASE 1 (0.00s): Golpe no ar / Disparo de corda / Conjuração elemental
      let impactSound = 'impact_blade';
      if (style === 'slash' || style === 'slash_bleed') {
        this._playBuffer('swing_blade', 0.07, 0.95, 0.24, 0);
        impactSound = 'impact_blade';
      } else if (style === 'aoe_steel') {
        this._playBuffer('swing_whirlwind', 0.05, 0.95, 0.3, 0);
        impactSound = 'impact_blade';
      } else if (style === 'smash') {
        this._playBuffer('swing_heavy', 0.06, 0.95, 0.25, 0);
        impactSound = 'impact_smash';
      } else if (style === 'projectile') {
        this._playBuffer('bow_release', 0.05, 0.95, 0.25, 0);
        impactSound = 'impact_arrow';
      } else if (style === 'aoe_fire' || style === 'spirit_fire') {
        this._playBuffer('cast_fire', 0.05, 0.9, 0.35, 0);
        impactSound = 'impact_fire';
      } else if (style === 'aoe_void') {
        this._playBuffer('cast_void', 0.05, 0.92, 0.42, 0);
        impactSound = 'impact_smash';
      } else if (style === 'aoe_roots') {
        this._playBuffer('cast_roots', 0.06, 0.95, 0.32, 0);
        impactSound = 'impact_arcane';
      } else {
        // arcane_bolt / arcane_beam
        this._playBuffer('cast_arcane', 0.05, 0.9, 0.38, 0);
        impactSound = 'impact_arcane';
      }

      // FASE 2 (~0.40s): Sincronizada com o momento exato (p >= 0.50 de 0.88s = 0.44s)
      // em que o golpe/projétil acerta ou erra visualmente no tabuleiro!
      const impactDelay = 0.40;
      const impacts = anim.impacts || [];

      if (impacts.length > 0) {
        const allMissed = impacts.every(i => i.isMiss);
        const anyCrit = impacts.some(i => i.isCrit);

        if (allMissed) {
          this._playBuffer('impact_miss', 0.07, 0.9, 0.22, impactDelay);
        } else {
          this._playBuffer(impactSound, 0.06, 0.96, 0.38, impactDelay);
          if (anyCrit) {
            this._playBuffer('impact_crit', 0.03, 0.95, 0.45, impactDelay + 0.02);
          }
        }
      }
    }
  }

  global.TacticsSFX = new RealisticFoleyEngine();
})(window);
