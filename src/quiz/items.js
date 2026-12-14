// The quiz's questions: "you have played into this position — what is your
// move?", one per position where a line asks the player to move. Pure (no DOM,
// no storage), so it is unit-tested against the real line files.
//
// A position comes from every player move on a main line and on its drilled
// side lines — exactly what Practice drills, nothing it does not. The very
// first player move of a line is skipped: 1.e4 or 1…c5 is not a question.
//
// Positions are keyed by FEN (placement, side to move, castling, en passant), so
// one reached by two lines, or twice in one line, is asked once, and every move
// the lines play there counts as right. The validator's cross-line check means
// two lines never disagree on a main-line move; a drilled improvement and the
// game move it improves on are both accepted.

import { Chess } from 'chess.js';

export function positionKey(fen) {
  return fen.split(' ').slice(0, 4).join(' ');
}

/**
 * @param lines line data objects, in display order
 * @returns items in line order: { key, fen, lineId, lineTitle, lineSubtitle,
 *   playerColor, notesBy, path: [{ from, to, san }], answers: [{ from, to, san, glyph, note, noteBy }] }
 */
export function buildItems(lines) {
  const byKey = new Map();

  // `chess` holds the position before `move`; `path` is the moves that led there.
  const visit = (line, chess, path, move, firstPlayerMove) => {
    if (move.player !== line.playerColor || firstPlayerMove) return;
    const key = positionKey(chess.fen());
    let item = byKey.get(key);
    if (!item) {
      item = {
        key,
        fen: chess.fen(),
        lineId: line.id,
        lineTitle: line.title,
        lineSubtitle: line.subtitle,
        playerColor: line.playerColor,
        notesBy: line.notesBy || 'coach',
        path: path.map(({ from, to, san }) => ({ from, to, san })),
        answers: [],
      };
      byKey.set(key, item);
    }
    if (!item.answers.some(a => a.from === move.from && a.to === move.to)) {
      item.answers.push({
        from: move.from, to: move.to, san: move.san, glyph: move.glyph || '',
        note: move.note || null, noteBy: move.note ? (move.noteBy || line.notesBy || 'coach') : null,
      });
    }
  };

  // One walk per line, and one per drilled side line from where it branches —
  // replaying every position from move 1 took most of a second.
  const play = (chess, m) => chess.move({ from: m.from, to: m.to, promotion: 'q' });
  for (const line of lines) {
    const chess = new Chess();
    let seenPlayerMove = false;
    line.moves.forEach((move, i) => {
      const before = line.moves.slice(0, i);
      for (const alt of (move.alternatives || []).filter(a => a.drill === true)) {
        const side = new Chess(chess.fen());
        alt.moves.forEach((m, j) => {
          visit(line, side, [...before, ...alt.moves.slice(0, j)], m, false);
          play(side, m);
        });
      }
      const first = move.player === line.playerColor && !seenPlayerMove;
      if (move.player === line.playerColor) seenPlayerMove = true;
      visit(line, chess, before, move, first);
      play(chess, move);
    });
  }
  return [...byKey.values()];
}
