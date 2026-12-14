// Unit tests for src/diary/store.js: when a day counts, the streak, medals,
// the prize and the PIN. The quiz part of a day is passed in as a function.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  emptyState, day, updateDay, setStatus, isComplete, counts, streak, bestStreak,
  medals, prizeProgress, setPrize, hashPin, checkPin, addDays,
  TACTICS_GOAL, ENDGAMES_GOAL,
} from '../src/diary/store.js';

const T = '2026-12-14';
const allQuiz = () => true;

/** Fill `n` complete days ending at `end`. */
function fill(s, end, n, status = 'pending') {
  for (let i = 0; i < n; i++) {
    const d = addDays(end, -i);
    updateDay(s, d, { tactics: TACTICS_GOAL, endgames: ENDGAMES_GOAL });
    if (status !== 'pending') setStatus(s, d, status);
  }
}

test('a day is complete only with the quiz, the tactics and the endgames', () => {
  const s = emptyState();
  updateDay(s, T, { tactics: TACTICS_GOAL, endgames: ENDGAMES_GOAL - 1 });
  assert.equal(isComplete(s, T, allQuiz), false);
  updateDay(s, T, { endgames: ENDGAMES_GOAL });
  assert.equal(isComplete(s, T, allQuiz), true);
  assert.equal(isComplete(s, T, () => false), false);
});

test('a rejected day is complete but does not count', () => {
  const s = emptyState();
  fill(s, T, 1, 'rejected');
  assert.equal(isComplete(s, T, allQuiz), true);
  assert.equal(counts(s, T, allQuiz), false);
});

test('the child changing a checked day sends it back to pending; the parent does not', () => {
  const s = emptyState();
  fill(s, T, 1, 'verified');
  updateDay(s, T, { tactics: 9 }, { byParent: true });
  assert.equal(day(s, T).status, 'verified');
  updateDay(s, T, { tactics: 10 });
  assert.equal(day(s, T).status, 'pending');
});

test('a rejection survives the child editing the day', () => {
  const s = emptyState();
  fill(s, T, 1, 'rejected');
  updateDay(s, T, { tactics: 9 });
  assert.equal(day(s, T).status, 'rejected');
  assert.equal(counts(s, T, allQuiz), false);
});

test('the streak ends today, or yesterday while today is unfinished', () => {
  const s = emptyState();
  fill(s, addDays(T, -1), 4);
  assert.equal(streak(s, T, allQuiz), 4);
  fill(s, T, 1);
  assert.equal(streak(s, T, allQuiz), 5);
  // A gap two days back breaks it.
  const g = emptyState();
  fill(g, addDays(T, -2), 3);
  assert.equal(streak(g, T, allQuiz), 0);
});

test('a rejected day breaks the streak; the best streak remembers', () => {
  const s = emptyState();
  fill(s, T, 10);
  setStatus(s, addDays(T, -3), 'rejected');
  assert.equal(streak(s, T, allQuiz), 3);
  assert.equal(bestStreak(s, T, allQuiz), 6);
});

test('medals follow the best streak and are never taken away', () => {
  assert.deepEqual(medals(0).earned, []);
  assert.equal(medals(0).next.name, 'Пешка');
  assert.deepEqual(medals(7).earned.map(m => m.name), ['Пешка', 'Конь']);
  assert.equal(medals(7).next.days, 14);
  assert.equal(medals(100).next, null);
});

test('the prize counts approved complete days since it was set, not pending ones', () => {
  const s = emptyState();
  fill(s, addDays(T, -10), 3, 'verified');      // before the prize: not counted
  setPrize(s, 'Новая книга', 5, addDays(T, -6));
  fill(s, addDays(T, -4), 3, 'verified');
  fill(s, T, 2);                                 // pending
  let p = prizeProgress(s, T, allQuiz);
  assert.deepEqual([p.done, p.goal, p.earned], [3, 5, false]);
  setStatus(s, T, 'verified');
  setStatus(s, addDays(T, -1), 'verified');
  p = prizeProgress(s, T, allQuiz);
  assert.deepEqual([p.done, p.earned], [5, true]);
  assert.equal(prizeProgress(emptyState(), T, allQuiz), null);
});

test('PIN check', () => {
  const s = emptyState();
  assert.equal(checkPin(s, '1234'), false);
  s.pinHash = hashPin('1234');
  assert.equal(checkPin(s, '1234'), true);
  assert.equal(checkPin(s, '4321'), false);
});
