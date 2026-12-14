// «Дневник»: the daily task, the streak, medals and the parent's prize,
// persisted to localStorage under `diary.v1`. The rules are pure functions over
// plain state with dates passed in, tested in test/diary-store.test.js.
//
// A day's task is three parts: the coach's quiz (read from the quiz's own store,
// passed in as `quizDone(date)`), and ChessTempo tactics and endgames, entered by
// hand — ChessTempo has no API, so the numbers are his word. The parent exports
// them (a base64 string, `exportDays`), checks them against the ChessTempo
// account, and approves or rejects each day behind a PIN. The streak and
// medals count every complete day that was not rejected, so they move at once;
// the prize counts only approved days, so it is the parent who decides when it
// is earned.
//
// A **freeze** keeps the streak alive over a missed day, the way a child asked
// for: he starts with FREEZE_START, earns one more every FREEZE_EVERY days of
// streak, holds at most FREEZE_MAX, and one is used up automatically on each
// missed day while he has a streak. A rejected day is not missed but refused,
// so no freeze covers it. Everything is derived from the day history
// (`timeline`), so filling in yesterday late gives the freeze back.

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

export const FREEZE_START = 1;
export const FREEZE_EVERY = 7;
export const FREEZE_MAX = 2;

export function emptyDay() {
  return { tactics: 0, endgames: 0, status: 'pending' };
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
 * Walk the history from the first recorded day to today: the current streak,
 * the best one, the freezes in hand and the days they covered. Today is only
 * counted once done — while it is in progress it is neither kept nor missed,
 * so the streak does not read 0 (or burn a freeze) every morning.
 */
export function timeline(state, today, quizDone) {
  const dates = Object.keys(state.days).filter(d => d <= today).sort();
  const out = { streak: 0, best: 0, freezes: FREEZE_START, frozen: [] };
  if (!dates.length) return out;
  for (let d = dates[0]; d <= today; d = addDays(d, 1)) {
    if (counts(state, d, quizDone)) {
      out.streak++;
      out.best = Math.max(out.best, out.streak);
      if (out.streak % FREEZE_EVERY === 0) out.freezes = Math.min(FREEZE_MAX, out.freezes + 1);
    } else if (d === today) {
      break;
    } else if (out.streak > 0 && out.freezes > 0 && day(state, d).status !== 'rejected') {
      out.freezes--;
      out.frozen.push(d);
    } else {
      out.streak = 0;
    }
  }
  return out;
}

/** Counting days in a row up to today (frozen days keep it, but add nothing). */
export function streak(state, today, quizDone) {
  return timeline(state, today, quizDone).streak;
}

/** Longest streak ever. */
export function bestStreak(state, today, quizDone) {
  return timeline(state, today, quizDone).best;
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

/**
 * The days for checking against ChessTempo, as one copyable string: base64 of
 * UTF-8 JSON. Decoded by scripts/diary-decode.js.
 */
export function exportDays(state, today, quizStats, fromDate = null) {
  const days = Object.keys(state.days)
    .filter(d => d <= today && (!fromDate || d >= fromDate))
    .sort()
    .map(date => {
      const d = day(state, date);
      const q = quizStats(date);
      return { date, tactics: d.tactics, endgames: d.endgames, quiz: q.answered, quizCorrect: q.correct, status: d.status };
    });
  const json = JSON.stringify({ v: 1, exported: today, days });
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

export function decodeExport(str) {
  const bin = atob(str.trim());
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
}
