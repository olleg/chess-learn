import { Chess } from 'chess.js';
import { initBoard, setPosition } from '../shared/board.js';
import '../shared/base.css';
import './openings.css';
import { GROUPS, LINES } from './lines.js';
import { registerApp } from '../shared/pwa.js';
import { plural, daysAgo } from '../shared/ru.js';
import * as progress from './store.js';

// ── State ──────────────────────────────────────────────────────────────────────

let currentLine = LINES[0];
let cg = null;
let appMode = 'learn'; // 'learn' | 'practice'

// Learn state
const learn = {
  chess: new Chess(),
  step: 0,
  // Alt exploration. Each frame is one level of nesting; Prev/Next operate on
  // the top frame, or on the main line when the stack is empty.
  // Frame: { chess, moves, step, siblings, altIdx, branchPly, basePath, baseGlyphs }
  stack: [],
};

// Practice state
const practice = {
  chess: new Chess(),
  moveIndex: 0,
  hintLevel: 0,
  runComplete: false,
  // Branching: while inAlt, currentAltMoves is either an array of moves OR
  // the sentinel 'main' (meaning the queued main-line move is up next).
  inAlt: false,
  altQueue: [],
  currentAltMoves: null,
  altIndex: 0,
  altTotal: 0,
  altCurrent: 0,
  branchHistoryLength: 0,
  // One practice session spans the restarts caused by mistakes, until the line
  // is completed: a completion is clean only if the whole session was.
  session: { mistakes: 0, hints: 0 },
  newSession: true,
  // The player's moves made so far in this run, and the move number of each,
  // so a retry can restart a couple of his moves before a mistake.
  turn: 0,
  turnMoveNo: [],
  // The turn at which the board last rewound from a side line: a retry never
  // goes back past it, into a line that has nothing to do with the mistake.
  segStart: 0,
  // A run started mid-line (a retry) — finishing it is not a completion.
  partial: false,
};

// After a wrong move the trainer replays from this many of the player's moves
// before it, so he plays into the tricky spot again rather than starting cold.
const RETRY_BACK = 2;

// Per-line progress (store.js), saved after every mistake, hint and completion.
const saved = progress.load();

// ── Helpers ───────────────────────────────────────────────────────────────────

function getLegalDests() {
  const dests = new Map();
  for (const m of practice.chess.moves({ verbose: true })) {
    if (!dests.has(m.from)) dests.set(m.from, []);
    dests.get(m.from).push(m.to);
  }
  return dests;
}

function getLastMoveCoords(chess) {
  const h = chess.history({ verbose: true });
  if (!h.length) return [];
  return [h[h.length - 1].from, h[h.length - 1].to];
}

function setStatus(text) {
  document.getElementById('status-text').textContent = text;
}

// Notes and labels come from two hands: the coach's commentary from the source
// games (the default) and explanations written for the trainer ("editor").
// The editor's are tagged «пояснение» and styled apart, so the coach's voice is
// never confused with ours. A line's `notesBy` sets the default for the file;
// `noteBy` / `labelBy` override it per note.
function noteOf(move) {
  return move?.note ? { text: move.note, by: move.noteBy || currentLine.notesBy || 'coach' } : null;
}

function labelOf(alt) {
  return alt?.label ? { text: alt.label, by: alt.labelBy || currentLine.notesBy || 'coach' } : null;
}

function showNote(note) {
  const el = document.getElementById('note-bar');
  if (!note) {
    el.hidden = true;
    return;
  }
  const editor = note.by === 'editor';
  el.classList.toggle('editor', editor);
  if (editor) {
    const tag = document.createElement('span');
    tag.className = 'note-tag';
    tag.textContent = 'пояснение';
    el.replaceChildren(tag, ' ', note.text);
  } else {
    el.textContent = note.text;
  }
  el.hidden = false;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, c =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

// `startPly` is the half-move number the variation branches at, so the move
// numbers line up with the main game.
function formatAltMoves(moves, startPly) {
  let line = '';
  for (let i = 0; i < moves.length; i++) {
    const m = moves[i];
    const num = Math.floor((startPly + i) / 2) + 1;
    const san = m.san + (m.glyph || '');
    if (m.player === 'white') {
      line += (i > 0 ? ' ' : '') + `${num}.${san}`;
    } else if (i === 0) {
      line += `${num}...${san}`;
    } else {
      line += ` ${san}`;
    }
  }
  return line;
}

// groups: [{ items, startPly, activeIdx, group }] — `group` is the value handed
// back to the click handler ('sibling' switches level, 'child' descends).
function showAlts(groups) {
  const el = document.getElementById('alts-bar');
  const list = (groups || []).filter(g => g && g.items && g.items.length);
  if (!list.length) {
    el.hidden = true;
    el.innerHTML = '';
    return;
  }
  el.innerHTML = list.map(g => g.items.map((alt, idx) => {
    const line = formatAltMoves(alt.moves, g.startPly);
    const activeCls = idx === g.activeIdx ? ' active' : '';
    const lbl = labelOf(alt);
    const label = lbl
      ? `<span class="alt-label${lbl.by === 'editor' ? ' editor' : ''}">${escapeHtml(lbl.text)}</span> `
      : '';
    const deeper = alt.moves.some(m => m.alternatives) ? '<span class="alt-more">⋯</span>' : '';
    return `<button class="alt-line${activeCls}" data-group="${g.group}" data-idx="${idx}">` +
           `${label}[ ${escapeHtml(line)} ]${deeper}</button>`;
  }).join('')).join('');
  el.hidden = false;
}

function flashError() {
  const wrap = document.getElementById('board-wrap');
  wrap.classList.remove('error-flash');
  void wrap.offsetWidth;
  wrap.classList.add('error-flash');
  setTimeout(() => wrap.classList.remove('error-flash'), 500);
}

// Learn and Practice share one visual language for "this is a what-if line":
// a dashed frame around the board plus a coloured status pill. The frame is an
// `outline`, so switching it on never moves the board.
function setSideLineChrome({ frame, pill }) {
  document.getElementById('board-wrap').classList.toggle('side-line', !!frame);
  const bar = document.getElementById('status-bar');
  bar.classList.toggle('side-line', pill === 'side');
  bar.classList.toggle('returning', pill === 'return');
}

function isUserTurn(moveIndex) {
  const move = currentLine.moves[moveIndex];
  return move && move.player === currentLine.playerColor;
}

// ── Branching helpers ─────────────────────────────────────────────────────────

function getCurrentMove() {
  if (practice.inAlt && practice.currentAltMoves !== 'main') {
    return practice.currentAltMoves[practice.altIndex];
  }
  return currentLine.moves[practice.moveIndex];
}

// Only alternatives explicitly flagged `drill: true` are practised. The rest —
// rejected tries and deep analysis lines — are Learn-mode study material, so a
// practice run stays a drill of the moves that should be memorised.
//
// The flag is honoured on the player's own moves too: where the annotator marks
// the game continuation as inferior, the improvement is a player-side variation
// and is exactly the move worth drilling.
function drillableAlts(move) {
  if (!move || !move.alternatives) return [];
  return move.alternatives.filter(a => a.drill === true);
}

function startBranching(alternatives) {
  practice.inAlt = true;
  practice.branchHistoryLength = practice.chess.history().length;
  practice.altQueue = [...alternatives.map(a => a.moves), 'main'];
  practice.altTotal = alternatives.length;
  practice.altCurrent = 1;
  practice.currentAltMoves = practice.altQueue.shift();
  practice.altIndex = 0;
}

function exitBranching() {
  practice.inAlt = false;
  practice.altQueue = [];
  practice.currentAltMoves = null;
  practice.altIndex = 0;
  practice.altTotal = 0;
  practice.altCurrent = 0;
  practice.branchHistoryLength = 0;
}

function advancePosition() {
  if (!practice.inAlt) {
    practice.moveIndex++;
    return { atAltEnd: false };
  }
  if (practice.currentAltMoves === 'main') {
    exitBranching();
    practice.moveIndex++;
    return { atAltEnd: false };
  }
  practice.altIndex++;
  return { atAltEnd: practice.altIndex >= practice.currentAltMoves.length };
}

// Side line finished: hold on the final position with a green "returning" pill,
// rewind the board (visibly), then either announce the next side line or drop
// the frame because we are back on the main line.
function finishSideLine() {
  const backToMain = practice.altQueue[0] === 'main';
  setSideLineChrome({ frame: true, pill: 'return' });
  setStatus(backToMain ? '↩ Возвращаемся к главной линии' : '⤷ Теперь следующее ответвление…');

  setTimeout(() => {
    rewindFromAlt();
    if (inSideLine()) {
      refreshPracticeChrome();
      setStatus(sideLineIntro());
    } else {
      setSideLineChrome({ frame: false, pill: 'return' });
      setStatus('↩ Возвращаемся к главной линии');
    }
    setTimeout(playAutoMove, 800);
  }, 900);
}

function rewindFromAlt() {
  while (practice.chess.history().length > practice.branchHistoryLength) {
    practice.chess.undo();
  }
  practice.currentAltMoves = practice.altQueue.shift();
  practice.altIndex = 0;
  practice.segStart = practice.turn;
  if (practice.currentAltMoves !== 'main') {
    practice.altCurrent++;
  }
  setPosition(cg, {
    fen: practice.chess.fen(),
    lastMove: getLastMoveCoords(practice.chess),
    movableColor: 'none',
  });
  updateMoveList(practice.chess);
}

function inSideLine() {
  return practice.inAlt && practice.currentAltMoves !== 'main';
}

function refreshPracticeChrome() {
  const side = inSideLine();
  setSideLineChrome({ frame: side, pill: side ? 'side' : null });
}

function sideLineCount() {
  return practice.altTotal > 1 ? ` ${practice.altCurrent}/${practice.altTotal}` : '';
}

// Announced on entry: names the deviation and the main move it replaces, so the
// board jumping to a different move never looks like a glitch.
function sideLineIntro() {
  const main = currentLine.moves[practice.moveIndex];
  const num = Math.floor(practice.moveIndex / 2) + 1;
  const sep = main.player === 'white' ? '.' : '…';
  const played = practice.currentAltMoves[0].san;
  return `⤷ Ответвление${sideLineCount()} — ${num}${sep}${played} вместо ${num}${sep}${main.san}`;
}

function userTurnStatus() {
  if (inSideLine()) return `⤷ Ответвление${sideLineCount()} — твой ход`;
  // moveIndex is the ply about to be played: ply 0 and 1 are both move 1.
  return `Ход ${Math.floor(practice.moveIndex / 2) + 1} — твоя очередь`;
}

// ── Move list ─────────────────────────────────────────────────────────────────

function updateMoveList(chess, glyphs) {
  const el = document.getElementById('move-list');
  const history = chess.history();
  if (!history.length) { el.innerHTML = ''; return; }

  let html = '';
  for (let i = 0; i < history.length; i++) {
    const isLast = i === history.length - 1;
    const san = escapeHtml(history[i] + ((glyphs && glyphs[i]) || ''));
    if (i % 2 === 0) {
      html += `<span class="move-item${isLast ? ' current' : ''}">${Math.floor(i / 2) + 1}. ${san}</span> `;
    } else {
      html += `<span class="move-item${isLast ? ' current' : ''}">${san}</span>  `;
    }
  }
  el.innerHTML = html;
  el.scrollTop = el.scrollHeight;
}

// Learn mode lists the whole level being studied, not just the moves played so
// far: every move is a button that jumps the board there, moves not reached yet
// are dimmed, and main-line moves he has got wrong in Practice are marked, so
// the place where he keeps failing is one tap away.
function renderLearnMoves(view) {
  const el = document.getElementById('move-list');
  const missed = view.frame ? {} : progress.lineStats(saved, currentLine.id).mistakesAt;
  const num = (ply, player, first) =>
    player === 'white' ? `${Math.floor(ply / 2) + 1}. ` : (first ? `${Math.floor(ply / 2) + 1}… ` : '');
  let html = '';
  if (view.frame) {
    // The path into the side line: context only, not part of this level.
    view.frame.basePath.forEach((m, i) => {
      html += `<span class="move-item base">${num(i, m.color === 'w' ? 'white' : 'black', i === 0)}` +
              `${escapeHtml(m.san + (view.frame.baseGlyphs[i] || ''))}</span> `;
    });
  }
  view.moves.forEach((m, j) => {
    const ply = view.startPly + j;
    const cls = ['move-item', 'jump'];
    if (j >= view.step) cls.push('future');
    if (j === view.step - 1) cls.push('current');
    const miss = missed[String(ply)];
    if (miss) cls.push('missed');
    const title = miss ? ` title="Ошибок здесь: ${miss.n}"` : '';
    html += `<button type="button" class="${cls.join(' ')}" data-step="${j + 1}"${title}>` +
            `${num(ply, m.player, j === 0)}${escapeHtml(m.san + (m.glyph || ''))}</button> `;
  });
  el.innerHTML = html;
  const cur = el.querySelector('.current') || el.querySelector('.jump');
  if (cur) el.scrollTop = Math.max(0, cur.offsetTop - el.offsetTop - el.clientHeight / 2);
}

function learnJump(step) {
  const view = learnView();
  const chess = new Chess();
  if (view.frame) {
    for (const m of view.frame.basePath) chess.move({ from: m.from, to: m.to, promotion: m.promotion || 'q' });
  }
  for (const m of view.moves.slice(0, step)) chess.move({ from: m.from, to: m.to, promotion: 'q' });
  if (view.frame) { view.frame.chess = chess; view.frame.step = step; }
  else { learn.chess = chess; learn.step = step; }
  renderLearn();
}

// ── Learn mode ────────────────────────────────────────────────────────────────

function enterLearnMode() {
  appMode = 'learn';
  document.getElementById('learn-controls').hidden = false;
  document.getElementById('practice-controls').hidden = true;
  document.getElementById('learn-tab-btn').classList.add('active');
  document.getElementById('practice-tab-btn').classList.remove('active');
  document.getElementById('move-list').innerHTML = '';

  learn.chess = new Chess();
  learn.step = 0;
  learn.stack = [];

  showNote(null);
  renderLearn();
  setStatus('Пройди линию по ходам, потом нажми «Тренировка».');
}

// The level currently being stepped through: the top alt frame, or the main line.
function learnView() {
  const frame = learn.stack[learn.stack.length - 1] || null;
  if (frame) {
    return {
      frame,
      chess: frame.chess,
      moves: frame.moves,
      step: frame.step,
      startPly: frame.branchPly,
      glyphs: frame.baseGlyphs.concat(
        frame.moves.slice(0, frame.step).map(m => m.glyph || '')
      ),
    };
  }
  return {
    frame: null,
    chess: learn.chess,
    moves: currentLine.moves,
    step: learn.step,
    startPly: 0,
    glyphs: currentLine.moves.slice(0, learn.step).map(m => m.glyph || ''),
  };
}

function makeFrame(basePath, baseGlyphs, siblings, altIdx, branchPly) {
  const chess = new Chess();
  for (const m of basePath) {
    chess.move({ from: m.from, to: m.to, promotion: m.promotion || 'q' });
  }
  return {
    chess,
    moves: siblings[altIdx].moves,
    step: 0,
    siblings,
    altIdx,
    branchPly,
    basePath,
    baseGlyphs,
  };
}

function renderLearn() {
  const view = learnView();
  setPosition(cg, {
    fen: view.chess.fen(),
    lastMove: getLastMoveCoords(view.chess),
    movableColor: 'none',
  });

  const total = view.moves.length;
  const crumb = learn.stack.map(f => f.moves[0].san).join(' › ');
  document.getElementById('learn-counter').textContent =
    crumb ? `${crumb} — ${view.step} / ${total}` : `${view.step} / ${total}`;

  const played = view.step > 0 ? view.moves[view.step - 1] : null;
  showNote(noteOf(played) || (view.step === 0 ? labelOf(view.frame?.siblings[view.frame.altIdx]) : null));

  // Siblings of the level we are inside (switch between them), plus any
  // sub-variation branching off the move just played (descend into it).
  showAlts([
    view.frame && {
      items: view.frame.siblings,
      startPly: view.frame.branchPly,
      activeIdx: view.frame.altIdx,
      group: 'sibling',
    },
    played?.alternatives && {
      items: played.alternatives,
      startPly: view.startPly + view.step - 1,
      activeIdx: -1,
      group: 'child',
    },
  ]);

  document.getElementById('learn-prev-btn').disabled = view.step === 0;
  document.getElementById('learn-next-btn').disabled = view.step === total;
  document.getElementById('learn-exit-alt-btn').hidden = learn.stack.length === 0;
  document.getElementById('learn-exit-alt-btn').textContent =
    learn.stack.length > 1 ? '↩ Назад' : '↩ К главной линии';
  document.getElementById('learn-practice-btn').hidden = learn.stack.length > 0;
  setSideLineChrome({ frame: learn.stack.length > 0, pill: null });

  renderLearnMoves(view);
}

function enterLearnAlt(group, idx) {
  const view = learnView();

  if (group === 'sibling') {
    const f = learn.stack.pop();
    if (!f.siblings[idx]) { learn.stack.push(f); return; }
    learn.stack.push(makeFrame(f.basePath, f.baseGlyphs, f.siblings, idx, f.branchPly));
  } else {
    if (view.step === 0) return;
    const played = view.moves[view.step - 1];
    if (!played.alternatives || !played.alternatives[idx]) return;
    const path = view.chess.history({ verbose: true });
    learn.stack.push(makeFrame(
      path.slice(0, -1),
      view.glyphs.slice(0, -1),
      played.alternatives,
      idx,
      path.length - 1
    ));
  }
  renderLearn();
}

function exitLearnAlt() {
  learn.stack.pop();
  renderLearn();
}

function learnNext() {
  const view = learnView();
  if (view.step >= view.moves.length) return;
  const m = view.moves[view.step];
  view.chess.move({ from: m.from, to: m.to, promotion: 'q' });
  if (view.frame) view.frame.step++;
  else learn.step++;
  renderLearn();
}

function learnPrev() {
  const view = learnView();
  if (view.step === 0) return;
  view.chess.undo();
  if (view.frame) view.frame.step--;
  else learn.step--;
  renderLearn();
}

// ── Practice mode ─────────────────────────────────────────────────────────────

function enterPracticeMode() {
  appMode = 'practice';
  document.getElementById('learn-controls').hidden = true;
  document.getElementById('practice-controls').hidden = false;
  document.getElementById('practice-tab-btn').classList.add('active');
  document.getElementById('learn-tab-btn').classList.remove('active');

  practice.newSession = true;
  resetPractice();
}

// `fromTurn` > 0 replays the run silently up to the player's fromTurn-th move
// and hands the board over there: the retry after a mistake. Such a run is
// partial, so finishing it does not count as completing the line.
function resetPractice(fromTurn = 0) {
  // A restart after a mistake continues the session; a restart after the line
  // was completed (or a fresh entry into Practice) begins a new one.
  if (practice.newSession || (practice.runComplete && !practice.partial)) {
    practice.session = { mistakes: 0, hints: 0 };
    practice.newSession = false;
  }
  practice.chess = new Chess();
  practice.moveIndex = 0;
  practice.hintLevel = 0;
  practice.runComplete = false;
  practice.turn = 0;
  practice.segStart = 0;
  practice.partial = fromTurn > 0;
  exitBranching();

  const hintBtn = document.getElementById('hint-btn');
  if (!hintBtn.hidden) hintBtn.disabled = false;
  document.getElementById('retry-btn').hidden = true;

  showNote(null);
  showAlts(null);
  setSideLineChrome({ frame: false, pill: null });
  if (practice.partial) fastForward(fromTurn);
  setPosition(cg, {
    fen: practice.chess.fen(),
    lastMove: getLastMoveCoords(practice.chess),
    movableColor: 'none',
  });
  updateMoveList(practice.chess);
  refreshPracticeChrome();
  setStatus(practice.partial ? `Повторяем с хода ${practice.turnMoveNo[fromTurn]}…` : 'Начинаем…');
  setTimeout(playAutoMove, practice.partial ? 1000 : 700);
}

// Plays the run without delays or board updates, both sides, through the same
// branching rules as playAutoMove, until it is the player's `target`-th move.
function fastForward(target) {
  for (;;) {
    if (!practice.inAlt) {
      const alts = drillableAlts(currentLine.moves[practice.moveIndex]);
      if (alts.length) startBranching(alts);
    }
    const move = getCurrentMove();
    if (!move) return;
    if (move.player === currentLine.playerColor) {
      if (practice.turn >= target) return;
      practice.turnMoveNo[practice.turn] = currentMoveRef().num;
      practice.turn++;
    }
    practice.chess.move({ from: move.from, to: move.to, promotion: 'q' });
    if (advancePosition().atAltEnd) {
      while (practice.chess.history().length > practice.branchHistoryLength) practice.chess.undo();
      practice.currentAltMoves = practice.altQueue.shift();
      practice.altIndex = 0;
      practice.segStart = practice.turn;
      if (practice.currentAltMoves !== 'main') practice.altCurrent++;
    }
    if (!practice.inAlt && practice.moveIndex >= currentLine.moves.length) return;
  }
}

// Plays the computer's side (whichever color is NOT playerColor).
// If it's already the user's turn, just enables the board.
function playAutoMove() {
  // Maybe enter a branching point: only when not already inside an alt and the
  // upcoming main-line move is an opponent move with alternatives.
  if (!practice.inAlt) {
    const alts = drillableAlts(currentLine.moves[practice.moveIndex]);
    if (alts.length > 0) {
      // Announce the branch and give it a beat before White deviates.
      startBranching(alts);
      refreshPracticeChrome();
      setStatus(sideLineIntro());
      setTimeout(playAutoMove, 900);
      return;
    }
  }
  refreshPracticeChrome();

  const move = getCurrentMove();
  if (!move) {
    handlePracticeComplete();
    return;
  }
  if (move.player === currentLine.playerColor) {
    setPosition(cg, {
      fen: practice.chess.fen(),
      lastMove: getLastMoveCoords(practice.chess),
      movableColor: currentLine.playerColor,
      dests: getLegalDests(),
    });
    setStatus(userTurnStatus());
    return;
  }

  practice.chess.move({ from: move.from, to: move.to, promotion: 'q' });
  const lastMove = [move.from, move.to];
  showNote(noteOf(move));

  setPosition(cg, { fen: practice.chess.fen(), lastMove, movableColor: 'none' });
  updateMoveList(practice.chess);

  const result = advancePosition();

  if (result.atAltEnd) {
    finishSideLine();
    return;
  }

  if (!practice.inAlt && practice.moveIndex >= currentLine.moves.length) {
    handlePracticeComplete();
    return;
  }

  // Re-enter for whatever comes next: another auto-move at conversation pace, or
  // the user's turn. Going back through the top of this function is what lets a
  // player-side variation be picked up before the board is handed over.
  const nextMove = getCurrentMove();
  const opponentToMove = nextMove && nextMove.player !== currentLine.playerColor;
  setTimeout(playAutoMove, opponentToMove ? 700 : 150);
}

function handleUserMove(from, to) {
  if (appMode !== 'practice' || practice.runComplete) return;

  const expected = getCurrentMove();
  if (!expected || expected.player !== currentLine.playerColor) return;

  if (from === expected.from && to === expected.to) {
    practice.turnMoveNo[practice.turn] = currentMoveRef().num;
    practice.turn++;
    practice.chess.move({ from, to, promotion: 'q' });
    practice.hintLevel = 0;
    showNote(noteOf(expected));

    setPosition(cg, {
      fen: practice.chess.fen(),
      lastMove: [from, to],
      movableColor: 'none',
    });
    cg.setAutoShapes([]);
    updateMoveList(practice.chess);

    const result = advancePosition();

    if (result.atAltEnd) {
      finishSideLine();
      return;
    }

    if (!practice.inAlt && practice.moveIndex >= currentLine.moves.length) {
      handlePracticeComplete();
    } else {
      setTimeout(playAutoMove, 700);
    }
  } else {
    // Show what the right move was — an arrow and the coach's note on it —
    // and let him choose: the whole line again, or a couple of moves back.
    const ref = currentMoveRef();
    practice.turnMoveNo[practice.turn] = ref.num;
    setPosition(cg, {
      fen: practice.chess.fen(),
      lastMove: getLastMoveCoords(practice.chess),
      movableColor: 'none',
      autoShapes: [{ orig: expected.from, dest: expected.to, brush: 'green' }],
    });
    flashError();
    showNote(noteOf(expected));
    practice.session.mistakes++;
    progress.recordMistake(saved, currentLine.id, ref, progress.todayKey());
    progress.save(saved);
    renderLineStats();
    setStatus(`Неверно. Правильный ход: ${ref.label}`);
    const target = Math.max(practice.segStart, practice.turn - RETRY_BACK);
    const retry = document.getElementById('retry-btn');
    retry.hidden = target === 0;
    retry.dataset.turn = String(target);
    retry.textContent = `Повторить с хода ${practice.turnMoveNo[target]}`;
    document.getElementById('hint-btn').disabled = true;
  }
}

// Where in the line the player is, for recording a mistake: a stable key and
// the move as the player would read it ("12…Rfc8"). Inside a side line, move
// j of the variation sits at ply moveIndex + j (it replaces the main move).
function currentMoveRef() {
  const m = getCurrentMove();
  const side = inSideLine();
  const ply = practice.moveIndex + (side ? practice.altIndex : 0);
  const num = Math.floor(ply / 2) + 1;
  const label = `${num}${m.player === 'white' ? '.' : '…'}${m.san}${side ? ' (ответвление)' : ''}`;
  const key = side ? `${practice.moveIndex}/${practice.altCurrent}/${practice.altIndex}` : String(practice.moveIndex);
  return { key, label, num };
}

// Progress strip under the move list.
function renderLineStats() {
  const el = document.getElementById('line-stats');
  const s = progress.lineStats(saved, currentLine.id);
  if (!progress.isStarted(s)) {
    el.textContent = 'Эту линию ещё не тренировали: пройди её в «Изучении», потом в «Тренировке».';
    return;
  }
  const goal = progress.LEARNED_STREAK;
  const parts = [
    `Пройдено: ${s.completed}, из них без ошибок: ${s.clean}`,
    progress.isLearned(s) ? `подряд: ${s.streak} — выучено ✓` : `подряд: ${s.streak} из ${goal}`,
    `ошибок всего: ${s.mistakes}`,
    `последний раз ${daysAgo(progress.daysBetween(s.lastPracticed, progress.todayKey()))}`,
  ];
  const top = progress.topMistake(s);
  el.replaceChildren(parts.join(' · '));
  if (top) {
    const p = document.createElement('div');
    p.textContent = `Чаще всего ошибка на ходе ${top.label} (${top.n} ${plural(top.n, 'раз', 'раза', 'раз')})`;
    el.append(p);
  }
}

function handleHint() {
  if (practice.runComplete) return;
  const expected = getCurrentMove();
  if (!expected || expected.player !== currentLine.playerColor) return;

  practice.hintLevel++;
  practice.session.hints++;
  progress.recordHint(saved, currentLine.id);
  progress.save(saved);
  if (practice.hintLevel === 1) {
    cg.setAutoShapes([{ orig: expected.from, brush: 'blue' }]);
    setStatus('Подсказка: ходи этой фигурой');
  } else if (practice.hintLevel === 2) {
    cg.setAutoShapes([{ orig: expected.from, dest: expected.to, brush: 'blue' }]);
    setStatus('Подсказка: ходи сюда');
  } else {
    handleUserMove(expected.from, expected.to);
  }
}

function handlePracticeComplete() {
  practice.runComplete = true;
  setSideLineChrome({ frame: false, pill: null });
  if (practice.partial) {
    setStatus('Отрывок пройден! Теперь — вся линия с начала: «Заново».');
    document.getElementById('hint-btn').disabled = true;
    return;
  }
  const clean = practice.session.mistakes === 0 && practice.session.hints === 0;
  const s = progress.recordCompletion(saved, currentLine.id, { clean }, progress.todayKey());
  progress.save(saved);
  renderLineStats();
  const goal = progress.LEARNED_STREAK;
  if (!clean) setStatus('Линия пройдена! Теперь попробуй без ошибок.');
  else if (s.streak === goal) setStatus('Молодец! Линия выучена ✓');
  else if (s.streak < goal) setStatus(`Молодец! Без ошибок: ${s.streak} из ${goal} до «выучено».`);
  else setStatus(`Молодец! Без ошибок ${s.streak} раз подряд ✓`);
  setPosition(cg, {
    fen: practice.chess.fen(),
    lastMove: getLastMoveCoords(practice.chess),
    movableColor: 'none',
  });
  document.getElementById('hint-btn').disabled = true;
}

// ── Line selector ─────────────────────────────────────────────────────────────

// Which side the player takes. Derived from playerColor rather than stored in
// the title, so the two can never disagree.
function sideLabel(line) {
  // Non-breaking space: "за / чёрных" split across lines reads badly.
  return line.playerColor === 'white' ? 'за\u00a0белых' : 'за\u00a0чёрных';
}

// `?line=<id>` opens straight into that line, so each one is bookmarkable; the
// ids are the `id` field of the data files. Without it the page is the picker.
function lineFromUrl() {
  const wanted = new URLSearchParams(window.location.search).get('line');
  if (!wanted) return null;
  const id = wanted.trim().toLowerCase();
  const found = LINES.find(l => l.id.toLowerCase() === id);
  if (!found) {
    console.warn(`Unknown ?line=${wanted}. Known ids: ${LINES.map(l => l.id).join(', ')}`);
  }
  return found || null;
}

const isAdmin = new URLSearchParams(window.location.search).has('admin');

// Links between the picker and a line are plain navigations, so the browser's
// back button and the header's back link both work. The bare `?admin` flag is
// carried along.
function lineHref(line) {
  return `./openings.html?line=${encodeURIComponent(line.id)}${isAdmin ? '&admin' : ''}`;
}
const pickerHref = `./openings.html${isAdmin ? '?admin' : ''}`;

// Status chip per line: where it stands and whether it wants repeating.
function statusChip(line, today) {
  const s = progress.lineStats(saved, line.id);
  const st = progress.status(s, today);
  const text = {
    new: 'новая',
    due: 'повторить',
    learned: 'выучено ✓',
    progress: `${s.streak} из ${progress.LEARNED_STREAK}`,
  }[st];
  return `<span class="chip chip-${st}">${text}</span>`;
}

function lineItem(line, today) {
  const a = document.createElement('a');
  a.className = 'line-item';
  a.href = lineHref(line);
  a.dataset.line = line.id;
  a.innerHTML =
    `<span class="line-item-body">` +
      `<span class="line-item-name">${escapeHtml(line.subtitle)}</span>` +
      `<span class="line-item-meta">${escapeHtml(line.title)} · ${sideLabel(line)}</span>` +
    `</span>` +
    statusChip(line, today) +
    `<span class="line-item-arrow" aria-hidden="true">›</span>`;
  return a;
}

function groupTitle(text, cls = '') {
  const h = document.createElement('h2');
  h.className = `group-title ${cls}`.trim();
  h.textContent = text;
  return h;
}

function renderPicker() {
  const el = document.getElementById('picker');
  const today = progress.todayKey();
  el.replaceChildren();

  const learned = LINES.filter(l => progress.isLearned(progress.lineStats(saved, l.id))).length;
  const summary = document.createElement('p');
  summary.id = 'picker-summary';
  summary.textContent = `Выучено ${learned} из ${LINES.length}. Линия считается выученной после ${progress.LEARNED_STREAK} тренировок подряд без ошибок.`;
  el.append(summary);

  // The one obvious next step: lines due for review, most overdue first.
  const due = progress.dueLines(saved, LINES, today);
  if (due.length) {
    el.append(groupTitle('Повторить сегодня', 'due-title'));
    for (const line of due) el.append(lineItem(line, today));
  }

  for (const group of GROUPS) {
    el.append(groupTitle(group.title));
    for (const line of group.lines) el.append(lineItem(line, today));
  }
  el.hidden = false;
}

// ── Init ──────────────────────────────────────────────────────────────────────

function init() {
  registerApp();

  // Resolve the line before the board is built — orientation depends on it.
  const line = lineFromUrl();
  if (!line) {
    renderPicker();
    return;
  }
  currentLine = line;
  document.getElementById('trainer').hidden = false;
  const back = document.getElementById('back-link');
  back.href = pickerHref;
  back.textContent = '← Дебюты';
  document.getElementById('line-name').textContent = line.subtitle;
  document.getElementById('line-meta').textContent = `${line.title} · ${sideLabel(line)}`;
  document.title = `${line.subtitle} — Дебюты`;
  renderLineStats();

  cg = initBoard(
    document.getElementById('board'),
    currentLine.playerColor,
    handleUserMove
  );

  document.getElementById('hint-btn').hidden = !isAdmin;

  document.getElementById('learn-prev-btn').addEventListener('click', learnPrev);
  document.getElementById('learn-next-btn').addEventListener('click', learnNext);
  document.getElementById('learn-practice-btn').addEventListener('click', enterPracticeMode);
  document.getElementById('learn-tab-btn').addEventListener('click', enterLearnMode);
  document.getElementById('practice-tab-btn').addEventListener('click', enterPracticeMode);
  document.getElementById('hint-btn').addEventListener('click', handleHint);
  document.getElementById('new-game-btn').addEventListener('click', () => resetPractice(0));
  document.getElementById('retry-btn').addEventListener('click', (e) => resetPractice(Number(e.currentTarget.dataset.turn)));
  document.getElementById('learn-exit-alt-btn').addEventListener('click', exitLearnAlt);
  document.getElementById('alts-bar').addEventListener('click', (e) => {
    if (appMode !== 'learn') return;
    const btn = e.target.closest('.alt-line');
    if (!btn || btn.tagName !== 'BUTTON') return;
    enterLearnAlt(btn.dataset.group, parseInt(btn.dataset.idx, 10));
  });
  document.getElementById('move-list').addEventListener('click', (e) => {
    if (appMode !== 'learn') return;
    const btn = e.target.closest('button.jump');
    if (btn) learnJump(parseInt(btn.dataset.step, 10));
  });

  enterLearnMode();
}

document.addEventListener('DOMContentLoaded', init);
