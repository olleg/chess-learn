// «Дневник»: the daily task, the streak, medals and the parent's prize,
// persisted to localStorage under `diary.v1`. The rules are pure functions over
// plain state with dates passed in, tested in test/diary-store.test.js.
//
// A day's task is three parts: the coach's quiz (read from the quiz's own store,
// passed in as `quizDone(date)`), and ChessTempo tactics and endgames, entered by
// hand — ChessTempo has no API, so the numbers are his word, backed by a
// screenshot he attaches. The parent checks the screenshot behind a PIN and
// approves or rejects the day. The streak and medals count every complete day
// that was not rejected, so they move at once; the prize counts only approved
// days, so it is the parent who decides when it is earned.

import { todayKey, daysBetween } from '../openings/store.js';
import { addDays } from '../quiz/store.js';

export { todayKey, addDays, daysBetween };

const KEY = 'diary.v1';

export const TACTICS_GOAL = 3;
export const ENDGAMES_GOAL = 5;

/** Medals by best streak, in days. Chess pieces, pawn to king. */
export const MEDALS = [
  { days: 3, icon: '♟', name: 'Пешка' },
  { days: 7, icon: '♞', name: 'Конь' },
  { days: 14, icon: '♝', name: 'Слон' },
  { days: 30, icon: '♜', name: 'Ладья' },
  { days: 60, icon: '♛', name: 'Ферзь' },
  { days: 100, icon: '♚', name: 'Король' },
];

export function emptyState() {
  return { days: {}, pinHash: null, prize: null };
}

export function emptyDay() {
  return { tactics: 0, endgames: 0, shot: false, status: 'pending' };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (!saved || typeof saved.days !== 'object') return emptyState();
    return { ...emptyState(), ...saved };
  } catch {
    return emptyState();
  }
}

export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable: keep going in memory.
  }
}

export function day(state, date) {
  return { ...emptyDay(), ...(state.days[date] || {}) };
}

/**
 * Change a day's entry. A change by the child after the parent approved the
 * day sends it back to «ждёт проверки» — an approval covers the numbers it was
 * given for. A rejection stays: only the parent can lift it, or one tap on «+»
 * would undo it. The parent's own edits pass `byParent` and keep the status.
 */
export function updateDay(state, date, patch, { byParent = false } = {}) {
  const d = { ...day(state, date), ...patch };
  if (!byParent && d.status === 'verified') d.status = 'pending';
  state.days[date] = d;
  return d;
}

export function setStatus(state, date, status) {
  return updateDay(state, date, { status }, { byParent: true });
}

/** All three parts done (the quiz from its own store). */
export function isComplete(state, date, quizDone) {
  const d = day(state, date);
  return quizDone(date) && d.tactics >= TACTICS_GOAL && d.endgames >= ENDGAMES_GOAL;
}

/** Complete and not rejected: what the streak and medals count. */
export function counts(state, date, quizDone) {
  return isComplete(state, date, quizDone) && day(state, date).status !== 'rejected';
}

/**
 * Consecutive counting days ending today — or ending yesterday, while today is
 * still in progress, so the streak does not read 0 every morning.
 */
export function streak(state, today, quizDone) {
  let d = counts(state, today, quizDone) ? today : addDays(today, -1);
  let n = 0;
  while (counts(state, d, quizDone)) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

/** Longest run of counting days ever. */
export function bestStreak(state, today, quizDone) {
  const dates = new Set(Object.keys(state.days));
  let best = 0;
  for (const date of dates) {
    // Start only at the first day of a run.
    if (counts(state, addDays(date, -1), quizDone) || !counts(state, date, quizDone)) continue;
    let n = 0;
    for (let d = date; d <= today && counts(state, d, quizDone); d = addDays(d, 1)) n++;
    best = Math.max(best, n);
  }
  return best;
}

/** Medals earned (by best streak, so a broken streak never takes one away) and the next one. */
export function medals(best) {
  return {
    earned: MEDALS.filter(m => best >= m.days),
    next: MEDALS.find(m => best < m.days) || null,
  };
}

/** Approved complete days since the prize was set; `earned` once it reaches the goal. */
export function prizeProgress(state, today, quizDone) {
  const p = state.prize;
  if (!p) return null;
  let n = 0;
  for (const [date, d] of Object.entries(state.days)) {
    if (date >= p.setOn && date <= today && d.status === 'verified' && isComplete(state, date, quizDone)) n++;
  }
  return { text: p.text, goal: p.days, done: Math.min(n, p.days), earned: n >= p.days };
}

export function setPrize(state, text, days, today) {
  state.prize = { text, days, setOn: today };
  return state.prize;
}

/**
 * A PIN only has to keep a child out of the parent's screen, not resist an
 * attacker, and crypto.subtle is missing over plain http (the LAN dev address),
 * so a small non-cryptographic hash will do.
 */
export function hashPin(pin) {
  let h = 0x811c9dc5;
  for (const ch of `diary:${pin}`) {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16);
}

export function checkPin(state, pin) {
  return state.pinHash !== null && hashPin(pin) === state.pinHash;
}
