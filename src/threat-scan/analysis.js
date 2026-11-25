// Pure position analysis for the Threat Scan trainer. Imports only chess.js —
// no DOM, no CSS — so it runs under `node --test` and in the build script.
//
// v1 deliberately counts direct attacks only: a pinned piece still counts as an
// attacker/defender, and pieces lined up behind each other (x-rays) are not
// counted in the hanging-piece rule. SEE recomputes attackers after each
// capture, so batteries resolve correctly there.

import { Chess } from 'chess.js';

export const VALUES = { p: 1, n: 3, b: 3, r: 5, q: 9, k: 100 };

const FILES = 'abcdefgh';

export const other = (color) => (color === 'w' ? 'b' : 'w');

function allSquares() {
  const out = [];
  for (const f of FILES) for (let r = 1; r <= 8; r++) out.push(f + r);
  return out;
}
const SQUARES = allSquares();

/**
 * Squares of `color` pieces attacking `square`. chess.js answers this from
 * geometry alone, so it works for defenders (same colour as the occupant) too.
 *
 * One addition: a pawn that has just double-pushed can be taken en passant,
 * which chess.js's attack map does not see (the capturing pawn attacks the
 * square behind it). The FEN's ep square only exists for the side to move.
 */
export function attackersOf(chess, square, color) {
  const result = chess.attackers(square, color);
  const ep = chess.fen().split(' ')[3];
  if (ep !== '-' && chess.turn() === color) {
    const pushedRank = color === 'w' ? '5' : '4';
    const pushedSquare = ep[0] + pushedRank;
    if (pushedSquare === square) {
      const fi = FILES.indexOf(ep[0]);
      for (const df of [-1, 1]) {
        const f = FILES[fi + df];
        if (!f) continue;
        const sq = f + pushedRank;
        const p = chess.get(sq);
        if (p && p.type === 'p' && p.color === color && !result.includes(sq)) result.push(sq);
      }
    }
  }
  return result;
}

/**
 * Pieces (both colours, kings excluded) that are attacked and either
 * outnumbered (fewer defenders than attackers) or attacked by something
 * cheaper. A king counts as an attacker and defender but never as a
 * "cheaper" attacker.
 */
export function hangingPieces(chess) {
  const out = [];
  for (const square of SQUARES) {
    const piece = chess.get(square);
    if (!piece || piece.type === 'k') continue;
    const attackers = attackersOf(chess, square, other(piece.color));
    if (!attackers.length) continue;
    const defenders = attackersOf(chess, square, piece.color);
    const cheapest = Math.min(...attackers.map(s => VALUES[chess.get(s).type]));
    const outnumbered = defenders.length < attackers.length;
    const cheaper = cheapest < VALUES[piece.type];
    if (outnumbered || cheaper) {
      out.push({ square, piece, attackers, defenders, outnumbered, cheaper });
    }
  }
  return out;
}

/** True if `color`'s king is attacked in this position. */
function kingAttacked(chess, color) {
  for (const sq of SQUARES) {
    const p = chess.get(sq);
    if (p && p.type === 'k' && p.color === color) {
      return chess.isAttacked(sq, other(color));
    }
  }
  return false;
}

/**
 * The same position with the other side to move, en passant cleared (an ep
 * right belongs to the side whose turn it was). Returns null when that
 * position would be illegal — i.e. the side to move is in check now, so after
 * the flip the side *not* to move would be in check. chess.js accepts such a
 * FEN without complaint, hence the explicit test.
 */
export function flipTurn(chess) {
  const side = chess.turn();
  if (kingAttacked(chess, side)) return null;
  const parts = chess.fen().split(' ');
  parts[1] = other(side);
  parts[3] = '-';
  return new Chess(parts.join(' '));
}

/**
 * All checks and captures available to `chess`'s side to move, grouped by
 * from+to: a drag on the board yields only from/to, so the four promotion
 * choices of one pawn move are a single item, forcing if any variant is.
 * Capture is read from `move.captured`, not the 'c' flag, because en passant
 * is flagged 'e' only.
 */
export function forcingMoves(chess) {
  const byKey = new Map();
  for (const m of chess.moves({ verbose: true })) {
    const check = /[+#]/.test(m.san);
    const capture = Boolean(m.captured);
    if (!check && !capture) continue;
    const key = m.from + m.to;
    const prev = byKey.get(key);
    if (!prev) {
      byKey.set(key, { key, from: m.from, to: m.to, san: m.san, check, capture });
    } else {
      prev.check ||= check;
      prev.capture ||= capture;
      if (m.promotion === 'q') prev.san = m.san;
    }
  }
  return [...byKey.values()];
}

/** Opponent's checks and captures (as if it were their move), or null if the flip is illegal. */
export function opponentForcingMoves(chess) {
  const flipped = flipTurn(chess);
  return flipped ? forcingMoves(flipped) : null;
}

/**
 * Static exchange evaluation of `move` (a legal move in `chess`, verbose or
 * {from,to,promotion}), from the mover's point of view, in pawns.
 *
 * The first capture is forced — it is the move being evaluated — and later
 * captures are optional: each side stops when continuing would lose. Each
 * recapture uses the least valuable attacker, recomputed on the updated board
 * (so a rook behind a rook joins in). A king may only recapture onto a square
 * the other side no longer attacks. Pins are ignored (v1).
 */
export function see(chess, move) {
  const c = new Chess(chess.fen());
  const m = c.move({ from: move.from, to: move.to, promotion: move.promotion || 'q' });
  const to = m.to;
  const gains = [(m.captured ? VALUES[m.captured] : 0) + (m.promotion ? VALUES[m.promotion] - 1 : 0)];
  let onSquare = VALUES[m.promotion || m.piece];
  let side = other(m.color);

  for (;;) {
    const attackers = c.attackers(to, side)
      .map(sq => ({ sq, piece: c.get(sq) }))
      .sort((a, b) => VALUES[a.piece.type] - VALUES[b.piece.type]);
    if (!attackers.length) break;
    const { sq, piece } = attackers[0];
    const victim = c.get(to);
    c.remove(sq);
    c.remove(to);
    const promotes = piece.type === 'p' && (to[1] === '8' || to[1] === '1');
    const lands = promotes ? { type: 'q', color: piece.color } : piece;
    c.put(lands, to);
    if (piece.type === 'k' && c.attackers(to, other(side)).length) {
      // Illegal recapture: undo and stop.
      c.remove(to);
      c.put(victim, to);
      c.put(piece, sq);
      break;
    }
    gains.push(onSquare + (promotes ? VALUES.q - 1 : 0) - gains[gains.length - 1]);
    onSquare = VALUES[lands.type];
    side = other(side);
  }

  for (let d = gains.length - 1; d > 0; d--) {
    gains[d - 1] = -Math.max(-gains[d - 1], gains[d]);
  }
  return gains[0];
}

/** Material the move itself wins outright: capture plus promotion bonus. */
function immediateGain(m) {
  return (m.captured ? VALUES[m.captured] : 0) + (m.promotion ? VALUES[m.promotion] - 1 : 0);
}

/** Moves in UCI form ("e2e4", "e7e8q") compare equal across from/to/promotion. */
export function toUci(m) {
  return m.from + m.to + (m.promotion || '');
}

/**
 * Blunder check after the player's move.
 *
 * Per spec: the move is a blunder if the opponent then has mate in one, or a
 * capture whose SEE wins >= `threshold` pawns. Two adjustments keep this from
 * crying wolf at a child:
 *   - the material the player's own move just captured is netted out, so an
 *     even trade (he takes a knight, they take a bishop) is not a blunder;
 *   - the dataset's best move is never flagged — puzzle solutions are often
 *     sacrifices that a static exchange count calls losing.
 * A move that ends the game (mate or stalemate) is not checked.
 *
 * Returns { move, blunder, kind: 'mate'|'material'|null, refutation, loss }.
 */
export function checkBlunder(chess, move, { bestMove = null, threshold = 2 } = {}) {
  const after = new Chess(chess.fen());
  const played = after.move({ from: move.from, to: move.to, promotion: move.promotion || 'q' });
  const result = { move: played, blunder: false, kind: null, refutation: null, loss: 0 };
  if (after.isGameOver()) return result;
  if (bestMove && toUci(played) === bestMove) return result;

  const replies = after.moves({ verbose: true });
  for (const r of replies) {
    const probe = new Chess(after.fen());
    probe.move(r);
    if (probe.isCheckmate()) {
      return { ...result, blunder: true, kind: 'mate', refutation: r };
    }
  }

  const ownGain = immediateGain(played);
  let worst = null;
  for (const r of replies) {
    if (!r.captured) continue;
    const net = see(after, r) - ownGain;
    if (!worst || net > worst.net) worst = { r, net };
  }
  if (worst && worst.net >= threshold) {
    return { ...result, blunder: true, kind: 'material', refutation: worst.r, loss: worst.net };
  }
  return result;
}

/** Everything the trainer needs about one position, computed once. */
export function analyzePosition(fen) {
  const chess = new Chess(fen);
  return {
    turn: chess.turn(),
    hanging: hangingPieces(chess),
    forcing: opponentForcingMoves(chess),
  };
}
