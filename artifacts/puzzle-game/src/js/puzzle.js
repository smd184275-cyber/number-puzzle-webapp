/**
 * puzzle.js — Core Sliding Puzzle Logic
 *
 * Handles board state, shuffle (always solvable), move validation,
 * win detection, undo stack, progress tracking, and move hints.
 *
 * Board representation: flat array of integers, 0 = blank tile.
 * Example 3×3 solved: [1, 2, 3, 4, 5, 6, 7, 8, 0]
 */

export class Puzzle {
  /**
   * @param {number} size  Grid dimension (3, 4, or 5)
   */
  constructor(size) {
    this.size  = size;
    this.total = size * size;
    /** @type {number[]} Current board */
    this.board   = [];
    /** @type {number[][]} Move history for undo (each entry is a board snapshot) */
    this.history = [];
    this.reset();
  }

  /* ─── Board Initialisation ─────────────────────── */

  /**
   * Set board to the solved state: [1, 2, ..., N²-1, 0].
   * Called internally before every shuffle.
   */
  reset() {
    // Tile values 1…N²-1 followed by 0 (blank)
    this.board   = Array.from({ length: this.total }, (_, i) => (i + 1) % this.total);
    this.history = [];
  }

  /* ─── Blank & Move Queries ─────────────────────── */

  /** Return the flat index of the blank tile (value 0). */
  getBlank() {
    return this.board.indexOf(0);
  }

  /**
   * Return the flat indices of tiles that are adjacent to the blank
   * and therefore eligible to slide into it.
   * @returns {number[]}
   */
  getMovable() {
    const blank = this.getBlank();
    const row   = Math.floor(blank / this.size);
    const col   = blank % this.size;
    const moves = [];

    if (row > 0)              moves.push(blank - this.size); // tile above slides down
    if (row < this.size - 1)  moves.push(blank + this.size); // tile below slides up
    if (col > 0)              moves.push(blank - 1);          // tile left slides right
    if (col < this.size - 1)  moves.push(blank + 1);          // tile right slides left

    return moves;
  }

  /** Check whether the tile at flat index `idx` can move. */
  canMove(idx) {
    return this.getMovable().includes(idx);
  }

  /* ─── Performing Moves ─────────────────────────── */

  /**
   * Move the tile at `idx` into the blank space.
   * Saves the old board to history for undo.
   * @param {number} idx  Flat board index of the tile to move
   * @returns {boolean}   true if the move was valid and applied
   */
  move(idx) {
    if (!this.canMove(idx)) return false;

    // Save current state for undo (copy the array)
    this.history.push(this.board.slice());

    const blank = this.getBlank();
    this.board[blank] = this.board[idx];
    this.board[idx]   = 0;
    return true;
  }

  /**
   * Revert the last move by restoring the previous board state.
   * @returns {boolean}  true if there was a move to undo
   */
  undo() {
    if (!this.history.length) return false;
    this.board = this.history.pop();
    return true;
  }

  /* ─── Win Detection ────────────────────────────── */

  /**
   * Returns true when the board is in the solved configuration.
   * Solved = tiles in ascending order, blank at the last position.
   */
  isSolved() {
    for (let i = 0; i < this.total - 1; i++) {
      if (this.board[i] !== i + 1) return false;
    }
    return this.board[this.total - 1] === 0;
  }

  /* ─── Shuffle (Guaranteed Solvable) ───────────── */

  /**
   * Scramble the board by performing `numMoves` random legal moves
   * from the solved state. Because we only make legal moves, the
   * resulting board is always reachable — and therefore always solvable.
   *
   * We avoid immediately reversing the last move (back-and-forth) to
   * produce a more genuinely mixed board.
   *
   * @param {number}   numMoves   How many random moves to apply
   * @param {Function} [rng]      Optional seeded RNG (default: Math.random)
   *                              Must return a float in [0, 1).
   */
  shuffle(numMoves, rng = Math.random) {
    this.reset();
    let lastMovedFrom = -1; // index blank was at before last swap

    for (let i = 0; i < numMoves; i++) {
      // Don't allow the move that would immediately reverse the previous one
      const candidates = this.getMovable().filter(m => m !== lastMovedFrom);
      const pick       = candidates[Math.floor(rng() * candidates.length)];

      lastMovedFrom = this.getBlank();

      // Inline swap (no history saved during shuffle)
      this.board[lastMovedFrom] = this.board[pick];
      this.board[pick]          = 0;
    }

    this.history = []; // Clear undo history — fresh start after shuffle
  }

  /* ─── Progress Tracking ────────────────────────── */

  /**
   * Manhattan distance: the sum of how far each tile is from its
   * goal position. 0 = solved, higher = more scrambled.
   * Used both for progress display and hint calculation.
   * @returns {number}
   */
  getManhattan() {
    let dist = 0;
    for (let i = 0; i < this.total; i++) {
      const val = this.board[i];
      if (val === 0) continue; // blank has no goal penalty

      // Tile `val` belongs at index val-1 in the solved board
      const goalIdx = val - 1;
      dist +=
        Math.abs(Math.floor(i / this.size) - Math.floor(goalIdx / this.size)) +
        Math.abs((i % this.size)           - (goalIdx % this.size));
    }
    return dist;
  }

  /**
   * Compute a rough upper bound on the Manhattan distance for this
   * board size, used to normalise progress to 0–100%.
   * @returns {number}
   */
  _maxManhattan() {
    // Empirical estimates: 3×3≈20, 4×4≈56, 5×5≈120
    return Math.round((this.size * this.size * this.size) / 3);
  }

  /**
   * Returns puzzle completion as a percentage (0–100).
   * 0% = just shuffled, 100% = solved.
   */
  getProgress() {
    const max = this._maxManhattan();
    const cur = this.getManhattan();
    if (max === 0) return 100;
    return Math.max(0, Math.min(100, Math.round((1 - cur / max) * 100)));
  }

  /**
   * Check if the tile at `idx` is already in its correct (goal) position.
   * @param {number} idx
   * @returns {boolean}
   */
  isInPlace(idx) {
    const val = this.board[idx];
    if (val === 0) return idx === this.total - 1;
    return val === idx + 1;
  }

  /* ─── Hint ─────────────────────────────────────── */

  /**
   * Find the best tile to move next using a greedy 1-step look-ahead:
   * choose the move that reduces Manhattan distance the most.
   *
   * For harder puzzles a proper A* would be ideal, but this greedy
   * approach is fast (O(4) evaluations) and good enough for hints.
   *
   * @returns {number}  Flat board index of the tile to move
   */
  getHint() {
    const movable = this.getMovable();
    const blank   = this.getBlank();
    let bestIdx   = movable[0];
    let bestDist  = Infinity;

    for (const idx of movable) {
      // Simulate the move without calling this.move() (no history)
      this.board[blank] = this.board[idx];
      this.board[idx]   = 0;

      const dist = this.getManhattan();
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx  = idx;
      }

      // Restore
      this.board[idx]   = this.board[blank];
      this.board[blank] = 0;
    }

    return bestIdx;
  }

  /* ─── Difficulty Scaling ───────────────────────── */

  /**
   * How many shuffle moves to make based on level and board size.
   * Higher levels and larger grids get more scrambling.
   *
   * @param {number} level  Current level (1-based)
   * @param {number} size   Board size (3, 4, or 5)
   * @returns {number}
   */
  static shuffleCount(level, size) {
    const base  = { 3: 30, 4: 60, 5: 100 }[size] ?? 30;
    const extra = { 3: 4,  4: 7,  5: 12  }[size] ?? 4;
    // Cap shuffle count at a reasonable maximum to keep runtime fast
    return Math.min(base + (level - 1) * extra, { 3: 150, 4: 300, 5: 500 }[size] ?? 150);
  }

  /* ─── Seeded RNG for Daily Challenge ───────────── */

  /**
   * Create a Mulberry32 seeded pseudo-random number generator.
   * Returns a function () => float in [0, 1).
   * Same seed → same sequence → same daily puzzle for all players.
   *
   * @param {number} seed  Integer seed value
   * @returns {Function}
   */
  static createRng(seed) {
    let s = seed >>> 0;
    return function () {
      s = (s + 0x6D2B79F5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  /**
   * Return a numeric seed for today's date so everyone gets the
   * same daily challenge on the same calendar day.
   * @returns {number}
   */
  static getDailySeed() {
    const d = new Date();
    // YYYYMMDD as an integer
    return d.getFullYear() * 10000 + (d.getMonth() + 1) * 100 + d.getDate();
  }
}
