// «Вопрос тренера»: what is due, and the day's count, persisted to localStorage.
// The rules are pure functions over a plain state object with the date and
// the random source passed in; tested in test/quiz-store.test.js.
//
// Scheduling is a Leitner box per position, not per line: Practice rehearses a
// line start to end, the quiz asks single positions out of order, which is what
// the coach does («ты сыграл так-то — твой ход?») and what Practice cannot.
// A right answer moves the position up a box and further out; a wrong one
// sends it back to box 0, asked again today.

import { todayKey, daysBetween } from '../openings/store.js';

export { todayKey };

const KEY = 'quiz.v1';

/** Positions in one session; answering this many in a day is the daily task. */
export const SESSION_SIZE = 10;

/** Days until a position is asked again, by box (after a right answer). */
export const BOX_DAYS = [0, 1, 3, 7, 14, 30];
export const MAX_BOX = BOX_DAYS.length - 1;

export function emptyState() {
  return { items: {}, days: {} };
}

export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    const saved = raw ? JSON.parse(raw) : null;
    if (!saved || typeof saved.items !== 'object') return emptyState();
    return { items: saved.items || {}, days: saved.days || {} };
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

export function addDays(key, n) {
  const d = new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10) + n));
  return d.toISOString().slice(0, 10);
}

/** Record a first answer to a position. Re-asks within a session are not recorded. */
export function recordAnswer(state, key, correct, today) {
  const it = state.items[key] || { box: 0, due: today, right: 0, wrong: 0 };
  if (correct) {
    it.right++;
    it.box = Math.min(it.box + 1, MAX_BOX);
  } else {
    it.wrong++;
    it.box = 0;
  }
  it.due = addDays(today, correct ? BOX_DAYS[it.box] : 0);
  state.items[key] = it;
  const day = state.days[today] || { answered: 0, correct: 0 };
  day.answered++;
  if (correct) day.correct++;
  state.days[today] = day;
  return it;
}

/**
 * The second ask of a position missed earlier in the session. Not counted in
 * the day, and the box stays 0, but getting it right this time moves it to
 * tomorrow rather than leaving it due again today.
 */
export function recordRetry(state, key, correct, today) {
  const it = state.items[key];
  if (it && correct) it.due = addDays(today, 1);
  return it;
}

export function dayStats(state, date) {
  return state.days[date] || { answered: 0, correct: 0 };
}

/** The daily task: a full session's worth of positions answered today. */
export function isDayDone(state, date) {
  return dayStats(state, date).answered >= SESSION_SIZE;
}

/** Positions due today (seen before, due date reached). */
export function dueCount(state, items, today) {
  return items.filter(i => state.items[i.key] && state.items[i.key].due <= today).length;
}

function shuffle(arr, rand) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Pick a session: positions due first (most overdue first), then new ones —
 * taken round-robin across lines, each line's in order, so new questions
 * spread over every line and walk through each from its start — then, if that
 * is still short, the ones due soonest. The pick is shuffled so one line's
 * positions do not come in a block.
 */
export function pickSession(state, items, today, rand = Math.random, size = SESSION_SIZE) {
  const due = items
    .filter(i => state.items[i.key] && state.items[i.key].due <= today)
    .sort((a, b) => daysBetween(state.items[b.key].due, state.items[a.key].due) || 0);
  const picked = due.slice(0, size);

  if (picked.length < size) {
    const byLine = new Map();
    for (const i of items) {
      if (state.items[i.key]) continue;
      if (!byLine.has(i.lineId)) byLine.set(i.lineId, []);
      byLine.get(i.lineId).push(i);
    }
    const queues = [...byLine.values()];
    for (let k = 0; picked.length < size && queues.some(q => q.length); k++) {
      const q = queues[k % queues.length];
      if (q.length) picked.push(q.shift());
    }
  }

  if (picked.length < size) {
    const later = items
      .filter(i => state.items[i.key] && state.items[i.key].due > today)
      .sort((a, b) => (state.items[a.key].due < state.items[b.key].due ? -1 : 1));
    picked.push(...later.slice(0, size - picked.length));
  }
  return shuffle(picked, rand);
}
