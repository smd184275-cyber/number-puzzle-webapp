/**
 * audio.js — Lightweight Audio Manager
 *
 * Synthesises all game sounds using the Web Audio API.
 * No audio files required — zero additional download weight.
 *
 * Sounds:
 *  playTick()  — short click when a tile slides
 *  playWin()   — short fanfare when the puzzle is solved
 *  playHint()  — gentle chime when showing a hint
 *  playError() — soft thud for an invalid move attempt
 */

export class AudioManager {
  constructor() {
    /** @type {AudioContext|null} */
    this._ctx    = null;
    /** Whether sound effects are enabled */
    this.enabled = true;
  }

  /* ─── AudioContext Lazy Init ───────────────────
     We only create the AudioContext on the first user
     interaction to comply with browser autoplay policies.
  ─────────────────────────────────────────────── */

  /**
   * Get (or create) the shared AudioContext.
   * Safe to call on every sound event.
   * @returns {AudioContext}
   */
  _getCtx() {
    if (!this._ctx) {
      // Standard or webkit prefix for older WebViews
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null; // unsupported — fail silently
      this._ctx = new AC();
    }
    // Resume if suspended (browsers suspend after inactivity)
    if (this._ctx.state === 'suspended') {
      this._ctx.resume().catch(() => {});
    }
    return this._ctx;
  }

  /* ─── Internal Helpers ─────────────────────── */

  /**
   * Play a single oscillator tone.
   *
   * @param {number}  freq       Frequency in Hz
   * @param {number}  duration   Duration in seconds
   * @param {string}  [type]     OscillatorType ('sine'|'square'|'triangle'|'sawtooth')
   * @param {number}  [gain]     Peak gain (volume) 0–1
   * @param {number}  [startAt]  AudioContext time offset (for sequencing)
   */
  _tone(freq, duration, type = 'sine', gain = 0.18, startAt = 0) {
    const ctx = this._getCtx();
    if (!ctx) return;

    const now = ctx.currentTime + startAt;

    // Gain node with quick attack and release (avoids clicking artefacts)
    const g  = ctx.createGain();
    g.gain.setValueAtTime(0, now);
    g.gain.linearRampToValueAtTime(gain, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    const osc   = ctx.createOscillator();
    osc.type    = type;
    osc.frequency.setValueAtTime(freq, now);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.01);
  }

  /* ─── Public Sound API ─────────────────────── */

  /**
   * Subtle click when a tile slides.
   * Short, low-key, non-distracting.
   */
  playTick() {
    if (!this.enabled) return;
    // Quick high-pitched triangle wave click
    this._tone(700, 0.06, 'triangle', 0.14);
  }

  /**
   * Short 3-note ascending fanfare when the puzzle is solved.
   */
  playWin() {
    if (!this.enabled) return;
    // C5 → E5 → G5 → C6 ascending arpeggio
    const notes = [523, 659, 784, 1047];
    notes.forEach((freq, i) => {
      this._tone(freq, 0.25, 'sine', 0.22, i * 0.12);
    });
  }

  /**
   * Gentle dual-tone chime for the hint button.
   */
  playHint() {
    if (!this.enabled) return;
    this._tone(880, 0.15, 'sine', 0.12, 0);
    this._tone(1100, 0.18, 'sine', 0.10, 0.1);
  }

  /**
   * Soft dull thud when the player tries an invalid move.
   * Very subtle — keeps the experience non-annoying.
   */
  playError() {
    if (!this.enabled) return;
    // Low frequency, square wave, very short
    this._tone(160, 0.08, 'square', 0.08);
  }

  /**
   * Soft UI click for buttons on the home and settings screens.
   */
  playUiClick() {
    if (!this.enabled) return;
    this._tone(440, 0.05, 'sine', 0.10);
  }
}
