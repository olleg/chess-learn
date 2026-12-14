// Unit tests for the quiz: the positions it builds from the real line files
// (src/quiz/items.js) and its Leitner scheduling (src/quiz/store.js).

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { Chess } from 'chess.js';
import { buildItems, positionKey } from '../src/quiz/items.js';
import {
  recordAnswer, recordRetry, pickSession, isDayDone, dayStats, dueCount, addDays,
  emptyState, SESSION_SIZE, BOX_DAYS, MAX_BOX,
} from '../src/quiz/store.js';

const dir = new URL('../data/openings/', import.meta.url);
const lines = readdirSync(dir).filter(f => f.endsWith('.json'))
  .map(f => JSON.parse(readFileSync(new URL(f, dir), 'utf8')));
const byId = Object.fromEntries(lines.map(l => [l.id, l]));
const D = '2026-12-14';

test('every answer is legal in its position, and the path leads there', () => {
  const items = buildItems(lines);
  assert.ok(items.length > 300, `only ${items.length} positions`);
  for (const it of items) {
    const c = new Chess();
    for (const m of it.path) c.move({ from: m.from, to: m.to, promotion: 'q' });
    assert.equal(positionKey(c.fen()), it.key);
    assert.equal(c.turn(), it.playerColor[0], `${it.lineId}: not the player's move`);
    for (const a of it.answers) {
      assert.ok(new Chess(it.fen).move({ from: a.from, to: a.to, promotion: 'q' }), `${it.lineId} ${a.san}`);
    }
  }
});

test('positions are unique, and the first player move is never asked', () => {
  const items = buildItems(lines);
  assert.equal(new Set(items.map(i => i.key)).size, items.length);
  // The start position (White's first move) and the position after 1.e4
  // (Black's first move against it) are not questions.
  assert.ok(!items.some(i => i.path.length === 0));
  assert.ok(!items.some(i => i.path.length === 1 && i.playerColor === 'black'));
});

test('a drilled improvement and the game move are both right answers', () => {
  // kia-french-c5: 24.Nf6+ (drilled, «выигрывало партию») beside the game's 24.Nh6+.
  const items = buildItems([byId['kia-french-c5']]);
  const both = items.find(i => i.answers.some(a => a.san === 'Nf6+') && i.answers.some(a => a.san === 'Nh6+'));
  assert.ok(both);
});

test('undrilled side lines are not asked', () => {
  // dragon-g4's 18…Rac8 is a rejected try, kept for Learn mode only: the
  // position before it is asked, but only the game move is a right answer.
  const line = byId['dragon-g4'];
  const i = line.moves.findIndex(m => (m.alternatives || []).some(a => !a.drill && a.moves[0].san === 'Rac8'));
  assert.ok(i > 0, 'fixture moved: 18…Rac8 not found');
  const c = new Chess();
  for (const m of line.moves.slice(0, i)) c.move({ from: m.from, to: m.to, promotion: 'q' });
  const it = buildItems([line]).find(x => x.key === positionKey(c.fen()));
  assert.deepEqual(it.answers.map(a => a.san), [line.moves[i].san]);
});

test('a right answer moves up a box; a wrong one goes back to 0, due today', () => {
  const s = emptyState();
  let it = recordAnswer(s, 'k', true, D);
  assert.deepEqual([it.box, it.due], [1, addDays(D, BOX_DAYS[1])]);
  it = recordAnswer(s, 'k', true, D);
  assert.equal(it.box, 2);
  it = recordAnswer(s, 'k', false, D);
  assert.deepEqual([it.box, it.due, it.right, it.wrong], [0, D, 2, 1]);
  for (let i = 0; i < 10; i++) it = recordAnswer(s, 'k', true, D);
  assert.equal(it.box, MAX_BOX);
});

test('a missed position answered right on its re-ask is due tomorrow, still box 0', () => {
  const s = emptyState();
  recordAnswer(s, 'k', false, D);
  recordRetry(s, 'k', true, D);
  assert.deepEqual([s.items.k.box, s.items.k.due], [0, addDays(D, 1)]);
  assert.equal(dayStats(s, D).answered, 1);
  recordAnswer(s, 'j', false, D);
  recordRetry(s, 'j', false, D);
  assert.equal(s.items.j.due, D);
});

test('the day is done after a session of answers', () => {
  const s = emptyState();
  for (let i = 0; i < SESSION_SIZE - 1; i++) recordAnswer(s, `k${i}`, i % 2 === 0, D);
  assert.equal(isDayDone(s, D), false);
  recordAnswer(s, 'last', false, D);
  assert.equal(isDayDone(s, D), true);
  assert.deepEqual(dayStats(s, D), { answered: SESSION_SIZE, correct: 5 });
  assert.equal(isDayDone(s, addDays(D, 1)), false);
});

test('addDays crosses month and year ends', () => {
  assert.equal(addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(addDays('2026-02-28', 1), '2026-03-01');
});

const fake = (lineId, n) => Array.from({ length: n }, (_, i) => ({ key: `${lineId}${i}`, lineId }));
const noShuffle = () => 0.999999;

test('a session puts due positions first, most overdue first', () => {
  const items = [...fake('a', 20), ...fake('b', 20)];
  const s = emptyState();
  s.items.a5 = { box: 1, due: '2026-12-10', right: 1, wrong: 0 };
  s.items.b3 = { box: 0, due: '2026-12-01', right: 0, wrong: 1 };
  s.items.a6 = { box: 2, due: '2026-12-20', right: 2, wrong: 0 };   // not yet due
  const picked = pickSession(s, items, D, noShuffle).map(i => i.key);
  assert.equal(picked.length, SESSION_SIZE);
  assert.ok(picked.includes('a5') && picked.includes('b3'));
  assert.ok(!picked.includes('a6'));
  assert.equal(dueCount(s, items, D), 2);
});

test('new positions are spread across lines, each line in order', () => {
  const items = [...fake('a', 20), ...fake('b', 20), ...fake('c', 2)];
  const picked = pickSession(emptyState(), items, D, noShuffle).map(i => i.key).sort();
  assert.deepEqual(picked, ['a0', 'a1', 'a2', 'a3', 'b0', 'b1', 'b2', 'b3', 'c0', 'c1']);
});

test('when nothing is due or new, the soonest-due positions fill the session', () => {
  const items = fake('a', 3);
  const s = emptyState();
  s.items.a0 = { box: 3, due: '2026-12-30', right: 3, wrong: 0 };
  s.items.a1 = { box: 1, due: '2026-12-15', right: 1, wrong: 0 };
  s.items.a2 = { box: 2, due: '2026-12-17', right: 2, wrong: 0 };
  const picked = pickSession(s, items, D, noShuffle, 2).map(i => i.key).sort();
  assert.deepEqual(picked, ['a1', 'a2']);
});
