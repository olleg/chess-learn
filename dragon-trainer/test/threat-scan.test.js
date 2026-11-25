// Unit tests for src/threat-scan/analysis.js. Run with `npm test`.
// Expected values were worked out by hand from the diagrams in the comments,
// not copied from the implementation's output.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Chess } from 'chess.js';
import {
  attackersOf, hangingPieces, forcingMoves, opponentForcingMoves,
  flipTurn, see, checkBlunder,
} from '../src/threat-scan/analysis.js';

const hangSquares = (fen) => hangingPieces(new Chess(fen)).map(h => h.square).sort();
const keys = (moves) => moves.map(m => m.key).sort();
const seeOf = (fen, from, to, promotion) => see(new Chess(fen), { from, to, promotion });

// 1. Defended knight attacked by a pawn: the cheaper attacker makes it hang.
const PAWN_HITS_KNIGHT = '4k3/8/3p4/4N3/3P4/8/8/4K3 w - - 0 1';
test('1: defended piece attacked by a cheaper piece is hanging', () => {
  const c = new Chess(PAWN_HITS_KNIGHT);
  assert.deepEqual(attackersOf(c, 'e5', 'b'), ['d6']);
  assert.deepEqual(attackersOf(c, 'e5', 'w'), ['d4']);
  assert.deepEqual(hangSquares(PAWN_HITS_KNIGHT), ['e5']);
  assert.deepEqual(keys(opponentForcingMoves(c)), ['d6e5']);
});

// 2. White Re4 (defended by Re1) attacked by Re8 and Qh7: outnumbered.
//    Black Re8 is attacked by Re4 and defended by nothing.
const OUTNUMBERED = '4r1k1/7q/8/8/4R3/8/8/4R1K1 w - - 0 1';
test('2: outnumbered equal-value pieces hang; checks and captures found', () => {
  assert.deepEqual(hangSquares(OUTNUMBERED), ['e4', 'e8']);
  const forcing = opponentForcingMoves(new Chess(OUTNUMBERED));
  // Rxe4, Qxe4, and the queen checks Qh2+, Qh1+, Qg7+, Qg6+ — and Qa7+ along
  // the a7–g1 diagonal, the one that is easy to miss (I did, at first).
  assert.deepEqual(keys(forcing), ['e8e4', 'h7a7', 'h7e4', 'h7g6', 'h7g7', 'h7h1', 'h7h2']);
  const qxe4 = forcing.find(m => m.key === 'h7e4');
  assert.equal(qxe4.capture, true);
  assert.equal(qxe4.check, false);
});
test('2: SEE Rxe4 Rxe4 Qxe4 nets Black a rook', () => {
  const blackToMove = OUTNUMBERED.replace(' w ', ' b ');
  assert.equal(seeOf(blackToMove, 'e8', 'e4'), 5);
});

// 3. King-adjacent pawns. Black Ke5 touches d5 (defended by c4) and f5 (not).
//    The king attacks but is never the "cheaper" attacker.
const KING_ADJACENT = '8/8/8/3PkP2/2P5/8/8/4K3 w - - 0 1';
test('3: king counts as attacker, but not as a cheaper one', () => {
  const c = new Chess(KING_ADJACENT);
  assert.deepEqual(attackersOf(c, 'd5', 'b'), ['e5']);
  assert.deepEqual(attackersOf(c, 'd5', 'w'), ['c4']);
  assert.deepEqual(hangSquares(KING_ADJACENT), ['f5']);
});
test('3: SEE of Kxf5 — king takes an undefended pawn', () => {
  assert.equal(seeOf(KING_ADJACENT.replace(' w ', ' b '), 'e5', 'f5'), 1);
});

// 4. Pin. Bb5 pins Nc6 to Ke8; the knight still "attacks" d4.
const PIN = '4k3/8/2n5/1B6/3P4/8/8/4K3 w - - 0 1';
test('4: pinned piece still counts as an attacker in v1', () => {
  assert.deepEqual(hangSquares(PIN), ['c6', 'd4']);
});
test('4: pinned piece cannot actually capture, so no forcing move', () => {
  assert.deepEqual(opponentForcingMoves(new Chess(PIN)), []);
});

// 5. En passant. Black just played …d7-d5 beside Pe5.
const EN_PASSANT = '4k3/8/8/3pP3/8/8/8/4K3 w - d6 0 2';
test('5: a pawn capturable en passant is attacked', () => {
  const c = new Chess(EN_PASSANT);
  assert.deepEqual(attackersOf(c, 'd5', 'w'), ['e5']);
  assert.deepEqual(hangSquares(EN_PASSANT), ['d5']);
});
test('5: en passant is a capture, SEE 1; flipping clears the ep right', () => {
  const c = new Chess(EN_PASSANT);
  const ep = forcingMoves(c).find(m => m.key === 'e5d6');
  assert.ok(ep, 'exd6 e.p. is listed');
  assert.equal(ep.capture, true);
  assert.equal(seeOf(EN_PASSANT, 'e5', 'd6'), 1);
  assert.equal(flipTurn(c).fen().split(' ')[3], '-');
  // Black (the opponent) has no checks or captures here.
  assert.deepEqual(opponentForcingMoves(c), []);
});

// 6. Promotion capture. Pc7 can take Rd8 and promote.
const PROMO = '3r3k/2P5/8/8/8/8/8/4K3 w - - 0 1';
test('6: promotion variants collapse to one from-to item', () => {
  const forcing = forcingMoves(new Chess(PROMO));
  // c7-c8 promotes but neither checks (Rd8 blocks) nor captures.
  assert.deepEqual(keys(forcing), ['c7d8']);
  assert.equal(forcing[0].check, true); // cxd8=Q+ / =R+
  assert.equal(forcing[0].capture, true);
  assert.equal(forcing[0].san, 'cxd8=Q+');
  assert.deepEqual(hangSquares(PROMO), ['d8']);
});
test('6: SEE of a promotion capture adds the promotion gain', () => {
  assert.equal(seeOf(PROMO, 'c7', 'd8', 'q'), 13); // rook 5 + queen-for-pawn 8
});

// 7. Battery. Rd2 takes d5 (defended by Rd8) with Rd1 behind it.
test('7: SEE counts the rook behind the rook', () => {
  assert.equal(seeOf('3r2k1/8/8/3p4/8/8/3R4/3R2K1 w - - 0 1', 'd2', 'd5'), 1);
  assert.equal(seeOf('3r2k1/8/8/3p4/8/8/3R4/6K1 w - - 0 1', 'd2', 'd5'), -4);
});

// 8. Queen takes a defended pawn: the first capture is forced, so −8.
test('8: SEE is negative when the first capture loses', () => {
  assert.equal(seeOf('3r2k1/8/8/3p4/8/8/3Q4/6K1 w - - 0 1', 'd2', 'd5'), -8);
});

// 9. King recapture. Qxf7+ is safe with Bc4 covering f7, a loss without.
test('9: king may not recapture onto a defended square', () => {
  assert.equal(seeOf('6k1/5p2/8/8/2B5/8/5Q2/6K1 w - - 0 1', 'f2', 'f7'), 1);
  assert.equal(seeOf('6k1/5p2/8/8/8/8/5Q2/6K1 w - - 0 1', 'f2', 'f7'), -8);
});

// 10. Blunder check.
test('10a: moving the knight off c3 allows back-rank mate', () => {
  const fen = 'r5k1/5ppp/8/8/8/2N5/5PPP/6K1 w - - 0 1';
  const bad = checkBlunder(new Chess(fen), { from: 'c3', to: 'b5' });
  assert.equal(bad.blunder, true);
  assert.equal(bad.kind, 'mate');
  assert.equal(bad.refutation.san, 'Ra1#');
  // With the knight still able to block on b1/d1, h3 is safe.
  assert.equal(checkBlunder(new Chess(fen), { from: 'h2', to: 'h3' }).blunder, false);
});
test('10b: queen moved onto a pawn-attacked square is a blunder', () => {
  const fen = '4k3/8/4p3/8/8/8/8/3QK3 w - - 0 1';
  const bad = checkBlunder(new Chess(fen), { from: 'd1', to: 'd5' });
  assert.equal(bad.blunder, true);
  assert.equal(bad.kind, 'material');
  assert.equal(bad.refutation.san, 'exd5');
  assert.equal(bad.loss, 9);
  assert.equal(checkBlunder(new Chess(fen), { from: 'd1', to: 'd4' }).blunder, false);
  // The dataset's best move is never flagged.
  assert.equal(checkBlunder(new Chess(fen), { from: 'd1', to: 'd5' }, { bestMove: 'd1d5' }).blunder, false);
});
test('10c: an even trade is not a blunder', () => {
  // Nxd5 exd5: knight for knight. Raw SEE of exd5 is 3, but Nxd5 took 3 first.
  const fen = '4k3/8/4p3/3n4/8/2N5/8/4K3 w - - 0 1';
  assert.equal(checkBlunder(new Chess(fen), { from: 'c3', to: 'd5' }).blunder, false);
});

test('flip is refused when the side to move is in check', () => {
  const inCheck = new Chess('4k3/8/8/8/8/8/4R3/4K3 b - - 0 1');
  assert.equal(flipTurn(inCheck), null);
  assert.equal(opponentForcingMoves(inCheck), null);
});
