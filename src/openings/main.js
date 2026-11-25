import { Chess } from 'chess.js';
import { initBoard, setPosition } from '../shared/board.js';
import '../shared/base.css';
import './openings.css';
import dragonData from '../../data/openings/dragon-main-line.json';
import italianData from '../../data/openings/italian-giuoco.json';
import dragonG4Data from '../../data/openings/dragon-g4.json';
import dragonH5Data from '../../data/openings/dragon-h5.json';
import dragonKb1Data from '../../data/openings/dragon-kb1.json';
import alapinData from '../../data/openings/alapin.json';
import moscowData from '../../data/openings/moscow.json';
import closedSicilianData from '../../data/openings/closed-sicilian.json';
import morraData from '../../data/openings/morra.json';
import kingsIndianData from '../../data/openings/kings-indian.json';
import caroKannData from '../../data/openings/caro-kann.json';
import englishData from '../../data/openings/english.json';

// Dropdown order: the four Open Sicilian Dragons, then the anti-Sicilians, then
// the second answer to 1.e4, then 1.d4, then 1.c4, then the one White line.
const LINES = [
  dragonData, dragonKb1Data, dragonG4Data, dragonH5Data,
  alapinData, moscowData, closedSicilianData, morraData,
  caroKannData, kingsIndianData, englishData, italianData,
];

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
};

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

  updateMoveList(view.chess, view.glyphs);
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

  resetPractice();
}

function resetPractice() {
  practice.chess = new Chess();
  practice.moveIndex = 0;
  practice.hintLevel = 0;
  practice.runComplete = false;
  exitBranching();

  const hintBtn = document.getElementById('hint-btn');
  if (!hintBtn.hidden) hintBtn.disabled = false;

  showNote(null);
  showAlts(null);
  setSideLineChrome({ frame: false, pill: null });
  setPosition(cg, {
    fen: practice.chess.fen(),
    lastMove: [],
    movableColor: 'none',
  });
  updateMoveList(practice.chess);
  setStatus('Начинаем…');
  setTimeout(playAutoMove, 700);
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
    setPosition(cg, {
      fen: practice.chess.fen(),
      lastMove: getLastMoveCoords(practice.chess),
      movableColor: 'none',
    });
    flashError();
    setStatus('Неверный ход — начинаем заново…');
    setTimeout(resetPractice, 1200);
  }
}

function handleHint() {
  if (practice.runComplete) return;
  const expected = getCurrentMove();
  if (!expected || expected.player !== currentLine.playerColor) return;

  practice.hintLevel++;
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
  setStatus('Молодец! Линия пройдена!');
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
  return line.playerColor === 'white' ? 'за белых' : 'за чёрных';
}

// `?line=<id>` opens straight into that line, so each one is bookmarkable. Ids
// are the `id` field of the data files: dragon, dragon-kb1, dragon-g4,
// dragon-h5, alapin, italian.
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

// Keeps the address bar shareable after the dropdown is used. replaceState, so
// picking through the lines doesn't fill up the back button. Other params
// (notably ?admin) survive.
function syncUrlToLine(line) {
  if (!window.history?.replaceState) return;
  const params = new URLSearchParams(window.location.search);
  params.set('line', line.id);
  // URLSearchParams would render the bare `?admin` flag as `admin=`; drop the
  // trailing `=` so the address bar keeps the shape the user typed.
  const query = params.toString().replace(/=(?=&|$)/g, '');
  window.history.replaceState(null, '', `?${query}${window.location.hash}`);
}

function loadLine(line) {
  currentLine = line;
  syncUrlToLine(line);
  cg.set({ orientation: line.playerColor });
  if (appMode === 'learn') enterLearnMode();
  else enterPracticeMode();
}

function buildLineSelector() {
  const sel = document.getElementById('line-select');
  sel.innerHTML = '';
  LINES.forEach((line, i) => {
    const opt = document.createElement('option');
    opt.value = i;
    opt.textContent = `${line.title}: ${line.subtitle} — ${sideLabel(line)}`;
    sel.appendChild(opt);
  });
  sel.value = String(LINES.indexOf(currentLine));
  sel.addEventListener('change', () => loadLine(LINES[+sel.value]));
}

// ── Init ──────────────────────────────────────────────────────────────────────

function init() {
  // Resolve the line before the board is built — orientation depends on it.
  currentLine = lineFromUrl() || currentLine;

  cg = initBoard(
    document.getElementById('board'),
    currentLine.playerColor,
    handleUserMove
  );

  buildLineSelector();

  const isAdmin = new URLSearchParams(window.location.search).has('admin');
  document.getElementById('hint-btn').hidden = !isAdmin;

  document.getElementById('learn-prev-btn').addEventListener('click', learnPrev);
  document.getElementById('learn-next-btn').addEventListener('click', learnNext);
  document.getElementById('learn-practice-btn').addEventListener('click', enterPracticeMode);
  document.getElementById('learn-tab-btn').addEventListener('click', enterLearnMode);
  document.getElementById('practice-tab-btn').addEventListener('click', enterPracticeMode);
  document.getElementById('hint-btn').addEventListener('click', handleHint);
  document.getElementById('new-game-btn').addEventListener('click', resetPractice);
  document.getElementById('learn-exit-alt-btn').addEventListener('click', exitLearnAlt);
  document.getElementById('alts-bar').addEventListener('click', (e) => {
    if (appMode !== 'learn') return;
    const btn = e.target.closest('.alt-line');
    if (!btn || btn.tagName !== 'BUTTON') return;
    enterLearnAlt(btn.dataset.group, parseInt(btn.dataset.idx, 10));
  });

  enterLearnMode();
}

document.addEventListener('DOMContentLoaded', init);
