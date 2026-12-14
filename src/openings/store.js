// Progress in the opening trainer, persisted to localStorage under one key.
// The rules are pure functions over a plain state object with the date passed
// in, so they are unit-tested in test/openings-store.test.js.
//
// A completed run is always mistake-free: after a mistake only a run from move 1
// counts (the shorter «Повторить с хода N» retry is partial and records no
// completion). So "clean" has to mean the line was completed with no mistake
// and no hint since practice on it began — the mistakes along the way count
// against it.

const KEY = 'openings.v1';

/** Clean completions in a row that mark a line «выучено». */
export const LEARNED_STREAK = 3;

/**
 * Days to wait before a line is due again, by clean streak. A streak of 0
 * (the last attempt had mistakes) means it is due right away; each clean
 * completion pushes the next review further out.
 */
export const INTERVALS = [0, 1, 2, 4, 7, 14];

export function emptyLine() {
  return {
    completed: 0,      // runs that reached the end of the line
    clean: 0,          // of those, with no mistake or hint since practice began
    streak: 0,         // clean completions in a row; a mistake resets it
    bestStreak: 0,
    mistakes: 0,       // wrong moves in total
    hints: 0,          // hint presses in total
    mistakesAt: {},    // move key → { n, label }: where the mistakes happen
    lastPracticed: null, // 'YYYY-MM-DD' of the last completion or mistake
  };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (!saved || typeof saved.lines !== 'object') return { lines: {} };
    const lines = {};
    for (const [id, s] of Object.entries(saved.lines)) lines[id] = { ...emptyLine(), ...s };
    return { lines };
  } catch {
    return { lines: {} };
  }
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable (private mode, quota): keep going in memory.
  }
}

/** Local calendar date, 'YYYY-MM-DD' — "today" is the child's day, not UTC's. */
export function todayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Whole days from date key a to date key b (b later → positive). */
export function daysBetween(a, b) {
  const t = (k) => Date.UTC(+k.slice(0, 4), +k.slice(5, 7) - 1, +k.slice(8, 10));
  return Math.round((t(b) - t(a)) / 86400000);
}

export function lineStats(state, id) {
  return state.lines[id] || emptyLine();
}

function ensure(state, id) {
  if (!state.lines[id]) state.lines[id] = emptyLine();
  return state.lines[id];
}

/** A wrong move: counted against the move, and the clean streak is broken. */
export function recordMistake(state, id, { key, label }, today) {
  const s = ensure(state, id);
  s.mistakes++;
  s.streak = 0;
  const at = s.mistakesAt[key] || { n: 0, label };
  at.n++;
  at.label = label;
  s.mistakesAt[key] = at;
  s.lastPracticed = today;
  return s;
}

export function recordHint(state, id) {
  const s = ensure(state, id);
  s.hints++;
  return s;
}

/** The end of the line was reached; `clean` per the definition at the top. */
export function recordCompletion(state, id, { clean }, today) {
  const s = ensure(state, id);
  s.completed++;
  if (clean) {
    s.clean++;
    s.streak++;
    s.bestStreak = Math.max(s.bestStreak, s.streak);
  } else {
    s.streak = 0;
  }
  s.lastPracticed = today;
  return s;
}

export function isStarted(s) {
  return Boolean(s && s.lastPracticed);
}

export function isLearned(s) {
  return Boolean(s && s.streak >= LEARNED_STREAK);
}

/** Days past due (0 = due today), or null if not due or never started. */
export function overdue(s, today) {
  if (!isStarted(s)) return null;
  const interval = INTERVALS[Math.min(s.streak, INTERVALS.length - 1)];
  const late = daysBetween(s.lastPracticed, today) - interval;
  return late >= 0 ? late : null;
}

/** 'new' | 'due' | 'learned' | 'progress' — due wins over learned. */
export function status(s, today) {
  if (!isStarted(s)) return 'new';
  if (overdue(s, today) !== null) return 'due';
  if (isLearned(s)) return 'learned';
  return 'progress';
}

/** Lines due today, most overdue first; ties keep display order. */
export function dueLines(state, lines, today) {
  return lines
    .map((line, i) => ({ line, i, late: overdue(lineStats(state, line.id), today) }))
    .filter(x => x.late !== null)
    .sort((a, b) => b.late - a.late || a.i - b.i)
    .map(x => x.line);
}

/** The move most often got wrong, or null. */
export function topMistake(s) {
  let best = null;
  for (const at of Object.values(s.mistakesAt || {})) {
    if (!best || at.n > best.n) best = at;
  }
  return best;
}
