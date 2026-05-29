/**
 * storage.js — Persistent Storage Manager
 *
 * All game data is stored in localStorage under namespaced keys.
 * Falls back gracefully if localStorage is unavailable (private-mode browsers).
 *
 * Data model:
 *   puzzleslide_settings   → { sound, vibration, numbers, colors }
 *   puzzleslide_progress   → { level, coins, streak, totalWins, sessionsPlayed }
 *   puzzleslide_best_3     → number  (best move count for 3×3)
 *   puzzleslide_best_4     → number  (best move count for 4×4)
 *   puzzleslide_best_5     → number  (best move count for 5×5)
 *   puzzleslide_save       → { board, size, level, moves, timerSeconds, isDaily }
 *   puzzleslide_daily_YYYYMMDD → boolean  (true if today's daily is complete)
 */

const NS = 'puzzleslide_'; // namespace prefix to avoid collisions

/* ─── Low-level Helpers ──────────────────────── */

/**
 * Safely read from localStorage. Returns null if unavailable or parse fails.
 * @param {string} key
 * @returns {any}
 */
function lsGet(key) {
  try {
    const raw = localStorage.getItem(NS + key);
    return raw === null ? null : JSON.parse(raw);
  } catch {
    return null;
  }
}

/**
 * Safely write to localStorage. Fails silently if storage is full or blocked.
 * @param {string} key
 * @param {any}    value
 */
function lsSet(key, value) {
  try {
    localStorage.setItem(NS + key, JSON.stringify(value));
  } catch {
    // Storage full or not available — continue without saving
  }
}

/**
 * Safely remove a key from localStorage.
 * @param {string} key
 */
function lsRemove(key) {
  try {
    localStorage.removeItem(NS + key);
  } catch {}
}

/* ─── Storage Manager Class ──────────────────── */

export class StorageManager {

  /* ── Settings ──────────────────────────────── */

  /** @returns {{ sound: boolean, vibration: boolean, numbers: boolean, colors: boolean }} */
  getSettings() {
    return lsGet('settings') ?? {
      sound:     true,
      vibration: true,
      numbers:   true,
      colors:    true,
    };
  }

  /** @param {{ sound: boolean, vibration: boolean, numbers: boolean, colors: boolean }} settings */
  saveSettings(settings) {
    lsSet('settings', settings);
  }

  /* ── Player Progress ───────────────────────── */

  /**
   * @returns {{
   *   level: number,
   *   coins: number,
   *   streak: number,
   *   totalWins: number,
   *   sessionsPlayed: number
   * }}
   */
  getProgress() {
    return lsGet('progress') ?? {
      level:          1,
      coins:          0,
      streak:         0,
      totalWins:      0,
      sessionsPlayed: 0,
    };
  }

  /** @param {object} progress */
  saveProgress(progress) {
    lsSet('progress', progress);
  }

  /**
   * Convenience: increment level, coins, wins; update streak.
   * Called after each successful puzzle completion.
   *
   * @param {number} size          Board size (3, 4, 5)
   * @param {number} moves         Moves taken to solve
   * @param {boolean} isNewBest    Whether this was a new best score
   */
  recordWin(size, moves, isNewBest) {
    const p = this.getProgress();

    p.level          = Math.max(p.level, p.level + 1); // level always increases
    p.totalWins      += 1;
    p.streak         += 1;

    // Coin reward: base + size bonus + best bonus
    const base    = { 3: 10, 4: 20, 5: 35 }[size] ?? 10;
    const best    = isNewBest ? 15 : 0;
    p.coins       += base + best;

    this.saveProgress(p);
    return p;
  }

  /* ── Best Scores ───────────────────────────── */

  /**
   * Get the best (fewest) move count for a given board size.
   * Returns null if no score recorded yet.
   *
   * @param {number} size  Board size (3, 4, 5)
   * @returns {number|null}
   */
  getBestScore(size) {
    return lsGet(`best_${size}`);
  }

  /**
   * Update the best score for a board size if the new score is better.
   *
   * @param {number} size   Board size (3, 4, 5)
   * @param {number} moves  New move count to compare
   * @returns {boolean}  true if this is a new record
   */
  setBestScore(size, moves) {
    const current = this.getBestScore(size);
    if (current === null || moves < current) {
      lsSet(`best_${size}`, moves);
      return true; // new best!
    }
    return false;
  }

  /* ── Mid-game Save ─────────────────────────── */

  /**
   * Save the current in-progress game state so the player can resume
   * after closing the browser or app.
   *
   * @param {{
   *   board:        number[],
   *   size:         number,
   *   level:        number,
   *   moves:        number,
   *   timerSeconds: number,
   *   isDaily:      boolean
   * }} state
   */
  saveGameState(state) {
    lsSet('save', state);
  }

  /**
   * Load a previously saved in-progress game.
   * Returns null if no save exists.
   * @returns {object|null}
   */
  loadGameState() {
    return lsGet('save');
  }

  /** Delete the saved game (called on win, explicit restart, or reset). */
  clearGameState() {
    lsRemove('save');
  }

  /** Returns true if a saved in-progress game exists. */
  hasSavedGame() {
    const s = this.loadGameState();
    return s !== null && Array.isArray(s.board);
  }

  /* ── Daily Challenge ───────────────────────── */

  /** @returns {string}  Today's date key, e.g. "daily_20260529" */
  _dailyKey() {
    const d   = new Date();
    const ymd =
      d.getFullYear() * 10000 +
      (d.getMonth() + 1) * 100 +
      d.getDate();
    return `daily_${ymd}`;
  }

  /** Check whether today's daily challenge has been completed. */
  isDailyComplete() {
    return lsGet(this._dailyKey()) === true;
  }

  /** Mark today's daily challenge as complete. */
  markDailyComplete() {
    lsSet(this._dailyKey(), true);
  }

  /* ── Full Reset ────────────────────────────── */

  /**
   * Wipe all game data. Used by the "Reset All Progress" button.
   * Preserves nothing.
   */
  resetAll() {
    const keys = ['settings', 'progress', 'best_3', 'best_4', 'best_5', 'save'];
    keys.forEach(k => lsRemove(k));
    // Also clear today's daily key
    lsRemove(this._dailyKey());
  }
}
