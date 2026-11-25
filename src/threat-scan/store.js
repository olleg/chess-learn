// Persistence for the Threat Scan trainer: settings, adaptive difficulty, the
// set of positions already seen, and lifetime stats. One localStorage key.
// Every access is wrapped: a private window or blocked storage must not break
// the trainer, it only forgets between visits.

const KEY = 'threatScan.v1';

export const DIFFICULTY = { start: 900, min: 800, max: 1500, up: 50, down: 50 };

// Mistake categories, in the order the stats screen lists them.
export const CATEGORIES = {
  ownHanging: 'свои висячие фигуры',
  oppHanging: 'висячие фигуры соперника',
  check: 'шахи соперника',
  capture: 'взятия соперника',
};

export function emptyAgg() {
  return {
    positions: 0,
    clean: 0,
    stepTime: [0, 0, 0],  // ms, summed
    stepCount: [0, 0, 0], // positions where the step ran (Step 2 can be skipped)
    mistakes: [0, 0, 0],
    hints: 0,
    missed: { ownHanging: 0, oppHanging: 0, check: 0, capture: 0 },
  };
}

function defaults() {
  return {
    settings: { sessionLength: 10, timerSec: 0 },
    difficulty: DIFFICULTY.start,
    seen: [],
    current: null, // id of the position in progress, reopened after the app is killed
    session: emptySession(),
    overall: emptyAgg(),
  };
}

export function emptySession() {
  return { count: 0, done: [], agg: emptyAgg() };
}

export function load() {
  const d = defaults();
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return d;
    const saved = JSON.parse(raw);
    return {
      settings: { ...d.settings, ...saved.settings },
      difficulty: Number.isFinite(saved.difficulty) ? saved.difficulty : d.difficulty,
      seen: Array.isArray(saved.seen) ? saved.seen : [],
      current: typeof saved.current === 'string' ? saved.current : null,
      session: saved.session
        ? {
            count: Number(saved.session.count) || 0,
            done: Array.isArray(saved.session.done) ? saved.session.done : [],
            agg: mergeAgg(emptyAgg(), saved.session.agg),
          }
        : emptySession(),
      overall: mergeAgg(emptyAgg(), saved.overall),
    };
  } catch {
    return d;
  }
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable — keep going in memory.
  }
}

function mergeAgg(base, saved) {
  if (!saved) return base;
  for (const k of Object.keys(base)) {
    if (saved[k] === undefined) continue;
    base[k] = typeof base[k] === 'object' && !Array.isArray(base[k]) ? { ...base[k], ...saved[k] } : saved[k];
  }
  return base;
}

/**
 * Fold one finished position into an aggregate.
 * result = { stepTime: [ms|null ×3], mistakes: [n ×3], hints, missed: {cat: n} }
 */
export function record(agg, result) {
  agg.positions++;
  if (isClean(result)) agg.clean++;
  result.stepTime.forEach((t, i) => {
    if (t == null) return;
    agg.stepTime[i] += t;
    agg.stepCount[i]++;
  });
  result.mistakes.forEach((n, i) => { agg.mistakes[i] += n; });
  agg.hints += result.hints;
  for (const [k, n] of Object.entries(result.missed)) agg.missed[k] += n;
}

export function isClean(result) {
  return result.hints === 0 && result.mistakes.every(n => n === 0);
}

export function totalMistakes(result) {
  return result.mistakes.reduce((a, b) => a + b, 0);
}

/** +50 after a clean position, −50 after 3+ mistakes, clamped to the dataset range. */
export function adjustDifficulty(current, result) {
  let next = current;
  if (isClean(result)) next += DIFFICULTY.up;
  else if (totalMistakes(result) >= 3) next -= DIFFICULTY.down;
  return Math.max(DIFFICULTY.min, Math.min(DIFFICULTY.max, next));
}

/** The category missed most often, or null if nothing has been missed. */
export function mostMissed(agg) {
  let best = null;
  for (const [k, n] of Object.entries(agg.missed)) {
    if (n > 0 && (!best || n > agg.missed[best])) best = k;
  }
  return best;
}

/**
 * Next position: unseen, rating nearest the difficulty, a random pick among
 * the closest few so a session at one level does not always replay in the
 * same order. When everything has been seen the history is cleared.
 */
export function pickPosition(positions, difficulty, seen, exclude = []) {
  let pool = positions.filter(p => !seen.includes(p.id) && !exclude.includes(p.id));
  if (!pool.length) {
    seen.length = 0;
    pool = positions.filter(p => !exclude.includes(p.id));
  }
  const nearest = [...pool]
    .sort((a, b) => Math.abs(a.rating - difficulty) - Math.abs(b.rating - difficulty))
    .slice(0, 6);
  return nearest[Math.floor(Math.random() * nearest.length)];
}
