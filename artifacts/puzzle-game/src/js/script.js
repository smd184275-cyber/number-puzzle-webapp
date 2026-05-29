/**
 * script.js — PuzzleSlide Main Game Controller
 *
 * Entry point for the vanilla-JS sliding puzzle game.
 * Ties together Puzzle, AudioManager, and StorageManager to produce
 * the full playable experience.
 *
 * Responsibilities:
 *  • Screen transitions (splash → home → game)
 *  • Rendering tiles using absolute positioning + CSS transforms
 *  • Handling tap and swipe input
 *  • Timer, move counter, progress bar
 *  • Win detection, confetti, win popup
 *  • Pause / resume flow
 *  • Undo, hint, restart, new-puzzle actions
 *  • Daily challenge (seeded shuffle)
 *  • PWA install prompt
 *  • Auto-save (every move), load saved game
 *  • Settings application (sound, vibration, numbers, colors)
 *  • Coin / level progression
 */

import { Puzzle }         from './puzzle.js';
import { AudioManager }   from './audio.js';
import { StorageManager } from './storage.js';

/* ════════════════════════════════════════════
   CONFETTI — lightweight canvas particle system
════════════════════════════════════════════ */

class Confetti {
  constructor() {
    this.canvas    = document.getElementById('confetti-canvas');
    this.ctx       = this.canvas?.getContext('2d') ?? null;
    this.particles = [];
    this.animId    = null;
    this.colors    = [
      '#8b5cf6', '#06b6d4', '#f59e0b',
      '#10b981', '#f472b6', '#60a5fa',
    ];
  }

  start() {
    if (!this.ctx) return;
    this.stop(); // cancel any running animation first

    // Size canvas to viewport
    this.canvas.width  = window.innerWidth;
    this.canvas.height = window.innerHeight;

    // Spawn 55 particles (lightweight — won't choke low-end devices)
    this.particles = Array.from({ length: 55 }, () => ({
      x:     Math.random() * this.canvas.width,
      y:     -Math.random() * this.canvas.height * 0.4, // start above viewport
      vx:    (Math.random() - 0.5) * 3.5,
      vy:    Math.random() * 3 + 2,
      rot:   Math.random() * 360,
      rotV:  (Math.random() - 0.5) * 9,
      w:     Math.random() * 8 + 4,
      h:     Math.random() * 4 + 2,
      color: this.colors[Math.floor(Math.random() * this.colors.length)],
      alpha: 1,
    }));

    this._tick();
  }

  _tick() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    let alive = false;

    for (const p of this.particles) {
      p.x   += p.vx;
      p.y   += p.vy;
      p.rot += p.rotV;
      p.vy  += 0.07; // gravity

      // Fade out near the bottom
      if (p.y > this.canvas.height - 120) {
        p.alpha = Math.max(0, p.alpha - 0.025);
      }

      if (p.alpha > 0.01) alive = true;

      this.ctx.save();
      this.ctx.globalAlpha = p.alpha;
      this.ctx.fillStyle   = p.color;
      this.ctx.translate(p.x, p.y);
      this.ctx.rotate((p.rot * Math.PI) / 180);
      this.ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      this.ctx.restore();
    }

    if (alive) {
      this.animId = requestAnimationFrame(() => this._tick());
    } else {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  stop() {
    if (this.animId) {
      cancelAnimationFrame(this.animId);
      this.animId = null;
    }
    if (this.ctx) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }
}

/* ════════════════════════════════════════════
   GAME CLASS
════════════════════════════════════════════ */

class Game {
  constructor() {
    // Core modules
    this.puzzle   = null;
    this.audio    = new AudioManager();
    this.storage  = new StorageManager();
    this.confetti = new Confetti();

    // Game state
    this.size          = 3;    // current board size
    this.level         = 1;    // current level number
    this.moves         = 0;    // moves made this game
    this.timerSecs     = 0;    // elapsed seconds
    this.timerInterval = null; // setInterval handle
    this.isPaused      = false;
    this.isDaily       = false;
    this.hintsUsed     = 0;

    // Touch / swipe tracking
    this.touchStart    = null;

    // PWA install prompt (stored for later use)
    this._installPrompt = null;

    // Cached tile container size (recalculated on render)
    this._boardPx = 0;

    this._init();
  }

  /* ── Initialisation ──────────────────────── */

  _init() {
    this._applySettings();
    this._updateHomeStats();
    this._updateBestScores();
    this._checkSavedGame();
    this._registerServiceWorker();
    this._setupPWAInstall();
    this._bindEvents();

    // Show home after splash animation completes
    setTimeout(() => {
      this._showScreen('home');
      document.getElementById('splash-screen').style.display = 'none';
    }, 1600);
  }

  /* ── Screen Management ───────────────────── */

  /**
   * Transition to a named screen ('splash' | 'home' | 'game').
   * @param {string} name
   */
  _showScreen(name) {
    document.querySelectorAll('.screen').forEach(el => {
      el.classList.toggle('active', el.id === `${name}-screen`);
    });
  }

  /* ── Settings ────────────────────────────── */

  _applySettings() {
    const s = this.storage.getSettings();

    // Sync checkboxes
    document.getElementById('setting-sound').checked     = s.sound;
    document.getElementById('setting-vibration').checked = s.vibration;
    document.getElementById('setting-numbers').checked   = s.numbers;
    document.getElementById('setting-colors').checked    = s.colors;

    // Apply sound to audio manager
    this.audio.enabled = s.sound;

    // Sync home screen sound icon
    this._syncSoundIcon(s.sound);
  }

  _saveSettings() {
    const s = {
      sound:     document.getElementById('setting-sound').checked,
      vibration: document.getElementById('setting-vibration').checked,
      numbers:   document.getElementById('setting-numbers').checked,
      colors:    document.getElementById('setting-colors').checked,
    };
    this.storage.saveSettings(s);
    this.audio.enabled = s.sound;
    this._syncSoundIcon(s.sound);

    // Re-render tiles if numbers/colors changed
    if (this.puzzle) this._renderBoard();
  }

  _syncSoundIcon(on) {
    document.getElementById('sound-on-icon').style.display  = on ? '' : 'none';
    document.getElementById('sound-off-icon').style.display = on ? 'none' : '';
  }

  /* ── Home Screen Stats ───────────────────── */

  _updateHomeStats() {
    const p = this.storage.getProgress();
    document.getElementById('home-level').textContent  = p.level;
    document.getElementById('home-coins').textContent  = p.coins;
    document.getElementById('home-streak').textContent = p.streak;
    this.level = p.level;
  }

  _updateBestScores() {
    [3, 4, 5].forEach(size => {
      const best = this.storage.getBestScore(size);
      document.getElementById(`best-${size}`).textContent =
        best !== null ? String(best) : '—';
    });
  }

  _checkSavedGame() {
    const hasSave = this.storage.hasSavedGame();
    document.getElementById('continue-btn').style.display = hasSave ? '' : 'none';
  }

  /* ── Game Start ──────────────────────────── */

  /**
   * Start a brand-new game with the currently selected size/level.
   * @param {boolean} [isDaily]  true for the daily challenge mode
   */
  startGame(isDaily = false) {
    this.isDaily   = isDaily;
    this.moves     = 0;
    this.hintsUsed = 0;
    this.isPaused  = false;

    // Fetch size from the active mode button
    const activeMode = document.querySelector('.mode-btn.active');
    this.size = activeMode ? Number(activeMode.dataset.mode) : 3;

    this.puzzle = new Puzzle(this.size);

    if (isDaily) {
      // Use a seeded shuffle so all players get the same puzzle today
      const seed = Puzzle.getDailySeed();
      const rng  = Puzzle.createRng(seed);
      this.puzzle.shuffle(Puzzle.shuffleCount(1, this.size), rng);
    } else {
      this.puzzle.shuffle(Puzzle.shuffleCount(this.level, this.size));
    }

    // Show the best score for this size in the game screen
    const best = this.storage.getBestScore(this.size);
    document.getElementById('best-display').textContent = best !== null ? String(best) : '—';

    // Update header badges
    document.getElementById('game-mode-badge').textContent  = `${this.size}×${this.size}`;
    document.getElementById('game-level-text').textContent  =
      isDaily ? 'Daily Challenge' : `Level ${this.level}`;

    // Reset timer
    this._stopTimer();
    this.timerSecs = 0;
    this._renderTimer();
    this._startTimer();

    // Build / render the board
    this._initBoard();
    this._renderBoard();
    this._updateMoveCounter();
    this._updateProgress();

    this._showScreen('game');
    this._autoSave();
  }

  /** Continue a previously auto-saved game. */
  continueGame() {
    const save = this.storage.loadGameState();
    if (!save) return;

    this.size        = save.size;
    this.level       = save.level;
    this.moves       = save.moves;
    this.timerSecs   = save.timerSeconds ?? 0;
    this.isDaily     = save.isDaily ?? false;
    this.isPaused    = false;
    this.hintsUsed   = 0;
    this.puzzle      = new Puzzle(this.size);
    this.puzzle.board = save.board;

    const best = this.storage.getBestScore(this.size);
    document.getElementById('best-display').textContent     = best !== null ? String(best) : '—';
    document.getElementById('game-mode-badge').textContent  = `${this.size}×${this.size}`;
    document.getElementById('game-level-text').textContent  =
      this.isDaily ? 'Daily Challenge' : `Level ${this.level}`;

    this._stopTimer();
    this._renderTimer();
    this._startTimer();

    this._initBoard();
    this._renderBoard();
    this._updateMoveCounter();
    this._updateProgress();

    this._showScreen('game');
  }

  /* ── Board Rendering ─────────────────────── */

  /**
   * Build the tile DOM elements (only called when size changes or on init).
   * Tiles are absolutely positioned and animated via CSS transform.
   */
  _initBoard() {
    const board    = document.getElementById('puzzle-board');
    const settings = this.storage.getSettings();

    // Wipe existing tiles
    board.innerHTML = '';
    board.dataset.size = String(this.size);
    board.style.setProperty('--grid-size', this.size);

    // Create one div per non-blank tile (values 1 … size²-1)
    for (let val = 1; val < this.size * this.size; val++) {
      const tile         = document.createElement('div');
      tile.className     = 'tile';
      tile.dataset.val   = String(val);
      tile.dataset.size  = String(this.size);

      if (settings.numbers) tile.textContent = String(val);

      // Apply colour gradient if enabled
      if (settings.colors) {
        const hue  = 270 - (val / (this.size * this.size - 1)) * 80;
        tile.style.background =
          `linear-gradient(135deg, hsl(${hue},55%,22%), hsl(${hue - 20},65%,32%))`;
        tile.classList.add('colored');
      }

      // Click handler: attempt to move this tile
      tile.addEventListener('click', () => this._onTileClick(val));
      tile.addEventListener('touchend', e => {
        e.preventDefault(); // prevent ghost click
        this._onTileClick(val);
      }, { passive: false });

      board.appendChild(tile);
    }
  }

  /**
   * Update all tile positions using CSS transform translate.
   * CSS transition on .tile makes them slide smoothly with no JS animation loop.
   */
  _renderBoard() {
    const board    = document.getElementById('puzzle-board');
    const settings = this.storage.getSettings();
    const size     = this.size;
    const gap      = size === 5 ? 5 : 6; // px between tiles

    // Measure available width (DOMRect)
    const containerW = board.getBoundingClientRect().width || board.offsetWidth;
    const tileSize   = (containerW - gap * (size - 1)) / size;
    this._boardPx    = containerW;

    // Position each tile
    const tiles = board.querySelectorAll('.tile');
    tiles.forEach(tile => {
      const val = Number(tile.dataset.val);
      const idx = this.puzzle.board.indexOf(val);
      const row = Math.floor(idx / size);
      const col = idx % size;

      tile.style.width  = `${tileSize}px`;
      tile.style.height = `${tileSize}px`;
      tile.style.transform =
        `translate(${col * (tileSize + gap)}px, ${row * (tileSize + gap)}px)`;

      // Subtle green border if tile is in correct position
      if (settings.colors && this.puzzle.isInPlace(idx)) {
        tile.classList.add('in-place');
      } else {
        tile.classList.remove('in-place');
      }
    });
  }

  /* ── Tile Input ──────────────────────────── */

  /** Handle a click/tap on the tile with value `val`. */
  _onTileClick(val) {
    if (this.isPaused || !this.puzzle) return;

    const idx = this.puzzle.board.indexOf(val);
    if (!this.puzzle.canMove(idx)) {
      this.audio.playError();
      return;
    }

    this.puzzle.move(idx);
    this.moves++;
    this.audio.playTick();
    this._vibrate(30);
    this._renderBoard();
    this._updateMoveCounter();
    this._updateProgress();
    this._autoSave();

    if (this.puzzle.isSolved()) {
      this._onWin();
    }
  }

  /**
   * Handle a swipe gesture on the puzzle board.
   * Convention: swipe direction = direction tiles move.
   *   Swipe RIGHT → tile LEFT of blank slides right
   *   Swipe LEFT  → tile RIGHT of blank slides left
   *   Swipe DOWN  → tile ABOVE blank slides down
   *   Swipe UP    → tile BELOW blank slides up
   * @param {'up'|'down'|'left'|'right'} dir
   */
  _onSwipe(dir) {
    if (this.isPaused || !this.puzzle) return;
    const blank = this.puzzle.getBlank();
    const size  = this.size;
    let tileIdx = -1;

    // Find which tile to move based on swipe direction
    if (dir === 'right' && (blank % size) > 0)           tileIdx = blank - 1;
    if (dir === 'left'  && (blank % size) < size - 1)    tileIdx = blank + 1;
    if (dir === 'down'  && blank >= size)                 tileIdx = blank - size;
    if (dir === 'up'    && blank < size * (size - 1))     tileIdx = blank + size;

    if (tileIdx < 0 || tileIdx >= size * size) return;

    const val = this.puzzle.board[tileIdx];
    if (val > 0) this._onTileClick(val);
  }

  /* ── Timer ───────────────────────────────── */

  _startTimer() {
    if (this.timerInterval) return;
    this.timerInterval = setInterval(() => {
      if (!this.isPaused) {
        this.timerSecs++;
        this._renderTimer();
      }
    }, 1000);
  }

  _stopTimer() {
    clearInterval(this.timerInterval);
    this.timerInterval = null;
  }

  _renderTimer() {
    const m = Math.floor(this.timerSecs / 60);
    const s = this.timerSecs % 60;
    document.getElementById('timer-display').textContent =
      `${m}:${String(s).padStart(2, '0')}`;
  }

  /* ── UI Counters ─────────────────────────── */

  _updateMoveCounter() {
    document.getElementById('move-counter').textContent = String(this.moves);
  }

  _updateProgress() {
    const pct = this.puzzle ? this.puzzle.getProgress() : 0;
    document.getElementById('progress-fill').style.width = `${pct}%`;
    document.getElementById('progress-pct').textContent  = `${pct}%`;
  }

  /* ── Win Flow ────────────────────────────── */

  _onWin() {
    this._stopTimer();
    this.storage.clearGameState();

    // Check / update best score
    const isNewBest = this.storage.setBestScore(this.size, this.moves);

    // Update progress (level, coins)
    const progress  = this.storage.recordWin(this.size, this.moves, isNewBest);

    // Coin reward calculation (mirrors storage.recordWin logic for display)
    const base      = { 3: 10, 4: 20, 5: 35 }[this.size] ?? 10;
    const coinsEarned = base + (isNewBest ? 15 : 0);

    // Populate win popup
    const m = Math.floor(this.timerSecs / 60);
    const s = this.timerSecs % 60;
    document.getElementById('win-moves').textContent = String(this.moves);
    document.getElementById('win-time').textContent  = `${m}:${String(s).padStart(2, '0')}`;
    document.getElementById('win-coins').textContent = `+${coinsEarned}`;

    const badge = document.getElementById('win-best-badge');
    badge.style.display = isNewBest ? '' : 'none';

    // Mark daily complete if applicable
    if (this.isDaily) this.storage.markDailyComplete();

    // Refresh home-screen stats for when the player navigates back
    this._updateHomeStats();
    this._updateBestScores();

    // Sound → confetti → popup
    setTimeout(() => this.audio.playWin(), 80);
    setTimeout(() => {
      this.confetti.start();
      document.getElementById('win-popup').classList.remove('hidden');
    }, 300);
  }

  /* ── Pause / Resume ──────────────────────── */

  _pause() {
    if (!this.puzzle || this.isPaused) return;
    this.isPaused = true;
    document.getElementById('pause-popup').classList.remove('hidden');
  }

  _resume() {
    this.isPaused = false;
    document.getElementById('pause-popup').classList.add('hidden');
  }

  /* ── Undo ────────────────────────────────── */

  _undo() {
    if (!this.puzzle || this.isPaused) return;
    if (this.puzzle.undo()) {
      if (this.moves > 0) this.moves--;
      this._renderBoard();
      this._updateMoveCounter();
      this._updateProgress();
      this._autoSave();
      this.audio.playTick();
    }
  }

  /* ── Hint ────────────────────────────────── */

  _hint() {
    if (!this.puzzle || this.isPaused) return;
    this.hintsUsed++;
    this.audio.playHint();

    const hintIdx = this.puzzle.getHint();
    const val     = this.puzzle.board[hintIdx];
    const tile    = document.querySelector(`.tile[data-val="${val}"]`);
    if (!tile) return;

    // Flash the hint tile with the 'hint' CSS class
    tile.classList.add('hint');
    setTimeout(() => tile.classList.remove('hint'), 800);
  }

  /* ── Restart / New ───────────────────────── */

  _restart() {
    if (!this.puzzle) return;
    this.storage.clearGameState();
    this.startGame(this.isDaily);
  }

  _newPuzzle() {
    this.storage.clearGameState();
    this.level = this.storage.getProgress().level;
    this.startGame(false);
  }

  /* ── Auto-save ───────────────────────────── */

  _autoSave() {
    if (!this.puzzle) return;
    this.storage.saveGameState({
      board:        this.puzzle.board.slice(),
      size:         this.size,
      level:        this.level,
      moves:        this.moves,
      timerSeconds: this.timerSecs,
      isDaily:      this.isDaily,
    });
  }

  /* ── Haptic Feedback ─────────────────────── */

  /**
   * Fire a vibration pattern if the device supports it and
   * the vibration setting is enabled.
   * @param {number|number[]} pattern  ms or array of ms [on, off, on, ...]
   */
  _vibrate(pattern) {
    const settings = this.storage.getSettings();
    if (settings.vibration && navigator.vibrate) {
      navigator.vibrate(pattern);
    }
  }

  /* ── Service Worker (PWA) ────────────────── */

  _registerServiceWorker() {
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js').catch(() => {
          // SW registration failed — app works online only
        });
      });
    }
  }

  _setupPWAInstall() {
    window.addEventListener('beforeinstallprompt', e => {
      e.preventDefault();
      this._installPrompt = e;
      // Show the Install App button on the home screen
      document.getElementById('install-btn').style.display = '';
    });

    document.getElementById('install-btn').addEventListener('click', async () => {
      if (!this._installPrompt) return;
      this._installPrompt.prompt();
      const { outcome } = await this._installPrompt.userChoice;
      if (outcome === 'accepted') {
        document.getElementById('install-btn').style.display = 'none';
      }
    });
  }

  /* ── Event Binding ───────────────────────── */

  _bindEvents() {
    /* ─ HOME SCREEN ─ */

    // Mode selector
    document.querySelectorAll('.mode-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.mode-btn').forEach(b => {
          b.classList.remove('active');
          b.setAttribute('aria-checked', 'false');
        });
        btn.classList.add('active');
        btn.setAttribute('aria-checked', 'true');
        this.audio.playUiClick();
      });
    });

    document.getElementById('start-btn').addEventListener('click', () => {
      this.audio.playUiClick();
      this.startGame(false);
    });

    document.getElementById('daily-btn').addEventListener('click', () => {
      this.audio.playUiClick();
      this.startGame(true);
    });

    document.getElementById('continue-btn').addEventListener('click', () => {
      this.audio.playUiClick();
      this.continueGame();
    });

    document.getElementById('sound-toggle-btn').addEventListener('click', () => {
      const el = document.getElementById('setting-sound');
      el.checked = !el.checked;
      this._saveSettings();
    });

    document.getElementById('settings-btn').addEventListener('click', () => {
      this.audio.playUiClick();
      document.getElementById('settings-popup').classList.remove('hidden');
    });

    /* ─ GAME SCREEN ─ */

    document.getElementById('back-btn').addEventListener('click', () => {
      this._stopTimer();
      this._autoSave();
      this.confetti.stop();
      this._showScreen('home');
      this._updateHomeStats();
      this._updateBestScores();
      this._checkSavedGame();
    });

    document.getElementById('pause-btn').addEventListener('click', () => {
      this._pause();
    });

    document.getElementById('undo-btn').addEventListener('click', () => {
      this._undo();
    });

    document.getElementById('hint-btn').addEventListener('click', () => {
      this._hint();
    });

    document.getElementById('restart-btn').addEventListener('click', () => {
      this._restart();
    });

    document.getElementById('new-btn').addEventListener('click', () => {
      this._newPuzzle();
    });

    /* ─ WIN POPUP ─ */

    document.getElementById('win-next-btn').addEventListener('click', () => {
      this.confetti.stop();
      document.getElementById('win-popup').classList.add('hidden');
      this.level = this.storage.getProgress().level;
      this.startGame(false);
    });

    document.getElementById('win-home-btn').addEventListener('click', () => {
      this.confetti.stop();
      document.getElementById('win-popup').classList.add('hidden');
      this._stopTimer();
      this._showScreen('home');
      this._updateHomeStats();
      this._updateBestScores();
      this._checkSavedGame();
    });

    /* ─ PAUSE POPUP ─ */

    document.getElementById('resume-btn').addEventListener('click', () => {
      this._resume();
    });

    document.getElementById('pause-restart-btn').addEventListener('click', () => {
      document.getElementById('pause-popup').classList.add('hidden');
      this._restart();
    });

    document.getElementById('pause-home-btn').addEventListener('click', () => {
      document.getElementById('pause-popup').classList.add('hidden');
      this._stopTimer();
      this._autoSave();
      this._showScreen('home');
      this._updateHomeStats();
      this._updateBestScores();
      this._checkSavedGame();
    });

    /* ─ SETTINGS POPUP ─ */

    document.getElementById('settings-close-btn').addEventListener('click', () => {
      document.getElementById('settings-popup').classList.add('hidden');
    });

    // Auto-save settings whenever any toggle changes
    ['setting-sound', 'setting-vibration', 'setting-numbers', 'setting-colors'].forEach(id => {
      document.getElementById(id).addEventListener('change', () => this._saveSettings());
    });

    document.getElementById('reset-progress-btn').addEventListener('click', () => {
      if (!confirm('Reset all progress, scores, and coins? This cannot be undone.')) return;
      this.storage.resetAll();
      this._applySettings();
      this._updateHomeStats();
      this._updateBestScores();
      this._checkSavedGame();
      document.getElementById('settings-popup').classList.add('hidden');
    });

    /* ─ TOUCH / SWIPE ON PUZZLE BOARD ─ */

    const boardEl = document.getElementById('puzzle-board');

    boardEl.addEventListener('touchstart', e => {
      if (e.touches.length !== 1) return;
      this.touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
    }, { passive: true });

    boardEl.addEventListener('touchend', e => {
      if (!this.touchStart || e.changedTouches.length !== 1) return;
      const dx = e.changedTouches[0].clientX - this.touchStart.x;
      const dy = e.changedTouches[0].clientY - this.touchStart.y;
      this.touchStart = null;

      const absDx = Math.abs(dx);
      const absDy = Math.abs(dy);

      // Only register as swipe if displacement is meaningful (>20px)
      // and significantly more in one axis than the other
      if (Math.max(absDx, absDy) < 20) return;

      if (absDx > absDy * 1.2) {
        this._onSwipe(dx > 0 ? 'right' : 'left');
      } else if (absDy > absDx * 1.2) {
        this._onSwipe(dy > 0 ? 'down' : 'up');
      }
    }, { passive: true });

    /* ─ KEYBOARD SUPPORT (desktop) ─ */

    document.addEventListener('keydown', e => {
      if (!this.puzzle) return;
      const map = {
        ArrowRight: 'right', ArrowLeft: 'left',
        ArrowDown:  'down',  ArrowUp:   'up',
      };
      if (map[e.key]) {
        e.preventDefault();
        this._onSwipe(map[e.key]);
      }
      if (e.key === 'Escape') {
        if (!document.getElementById('pause-popup').classList.contains('hidden')) {
          this._resume();
        } else {
          this._pause();
        }
      }
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        this._undo();
      }
    });

    /* ─ RESIZE: re-render board on orientation change / resize ─ */

    window.addEventListener('resize', () => {
      if (this.puzzle && this._showingGame()) {
        // Small delay so layout re-flows before we measure
        setTimeout(() => this._renderBoard(), 100);
      }
    });
  }

  /** Check if the game screen is currently active. */
  _showingGame() {
    return document.getElementById('game-screen').classList.contains('active');
  }
}

/* ════════════════════════════════════════════
   BOOT
════════════════════════════════════════════ */

// Instantiate the game once the DOM is fully parsed
// (the script tag is at the end of <body>, so DOM is already ready)
const game = new Game(); // eslint-disable-line no-unused-vars
