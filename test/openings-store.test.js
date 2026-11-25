// Unit tests for src/openings/store.js: clean streaks, «выучено», and when a
// line is due for review. Dates are passed in, so nothing depends on today.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  recordMistake, recordHint, recordCompletion, lineStats, status, overdue,
  dueLines, topMistake, daysBetween, todayKey, LEARNED_STREAK,
} from '../src/openings/store.js';

const fresh = () => ({ lines: {} });
const D1 = '2026-11-01';

test('days between local date keys, across a month end', () => {
  assert.equal(daysBetween('2026-11-30', '2026-12-02'), 2);
  assert.equal(daysBetween(D1, D1), 0);
  assert.equal(todayKey(new Date(2026, 0, 5)), '2026-01-05');
});

test('a never-practised line is new and never due', () => {
  const st = fresh();
  assert.equal(status(lineStats(st, 'x'), D1), 'new');
  assert.equal(overdue(lineStats(st, 'x'), D1), null);
});

test('three clean completions in a row make a line learned', () => {
  const st = fresh();
  for (let i = 0; i < LEARNED_STREAK; i++) recordCompletion(st, 'x', { clean: true }, D1);
  const s = lineStats(st, 'x');
  assert.equal(s.streak, 3);
  assert.equal(s.completed, 3);
  assert.equal(s.clean, 3);
  // Streak 3 → next review in INTERVALS[3] = 4 days.
  assert.equal(status(s, D1), 'learned');
  assert.equal(status(s, '2026-11-04'), 'learned');
  assert.equal(status(s, '2026-11-05'), 'due');
  assert.equal(overdue(s, '2026-11-07'), 2);
});

test('a mistake resets the streak and makes the line due at once', () => {
  const st = fresh();
  recordCompletion(st, 'x', { clean: true }, D1);
  recordCompletion(st, 'x', { clean: true }, D1);
  recordMistake(st, 'x', { key: '13', label: '7…Bg7' }, '2026-11-02');
  const s = lineStats(st, 'x');
  assert.equal(s.streak, 0);
  assert.equal(s.bestStreak, 2);
  assert.equal(s.mistakes, 1);
  assert.equal(status(s, '2026-11-02'), 'due');
});

test('a completion that was not clean resets the streak', () => {
  const st = fresh();
  recordCompletion(st, 'x', { clean: true }, D1);
  recordHint(st, 'x');
  recordCompletion(st, 'x', { clean: false }, D1);
  const s = lineStats(st, 'x');
  assert.equal(s.streak, 0);
  assert.equal(s.completed, 2);
  assert.equal(s.clean, 1);
  assert.equal(s.hints, 1);
});

test('one clean completion: due again the next day, in progress until then', () => {
  const st = fresh();
  recordCompletion(st, 'x', { clean: true }, D1);
  const s = lineStats(st, 'x');
  assert.equal(status(s, D1), 'progress');
  assert.equal(status(s, '2026-11-02'), 'due');
});

test('due lines come most overdue first, ties in display order', () => {
  const st = fresh();
  const lines = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
  recordCompletion(st, 'a', { clean: true }, '2026-11-09'); // streak 1, due 11-10: 0 late
  recordCompletion(st, 'b', { clean: true }, '2026-11-05'); // streak 1, due 11-06: 4 late
  recordMistake(st, 'c', { key: '1', label: '1…c5' }, '2026-11-10'); // streak 0: 0 late
  // d never started: not due.
  assert.deepEqual(dueLines(st, lines, '2026-11-10').map(l => l.id), ['b', 'a', 'c']);
});

test('the most frequent mistake is reported with its move label', () => {
  const st = fresh();
  recordMistake(st, 'x', { key: '23', label: '12…Rfc8' }, D1);
  recordMistake(st, 'x', { key: '9', label: '5…Nf6' }, D1);
  recordMistake(st, 'x', { key: '23', label: '12…Rfc8' }, D1);
  assert.deepEqual(topMistake(lineStats(st, 'x')), { n: 2, label: '12…Rfc8' });
  assert.equal(topMistake(lineStats(st, 'y')), null);
});
