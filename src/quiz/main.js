// «Вопрос тренера»: the coach's lesson question, out of order. One position at
// a time from the lines he has started — the moves that led there, the board,
// «Твой ход?» — answered by playing the move. One try: a wrong move (or «Не
// помню») shows the right one with the coach's note, and the position comes
// back once more at the end of the session. Scheduling lives in store.js.

import '../shared/base.css';
import './quiz.css';
import { Chess } from 'chess.js';
import { initBoard, setPosition } from '../shared/board.js';
import { LINES } from '../openings/lines.js';
import * as openingsStore from '../openings/store.js';
import * as store from './store.js';
import { buildItems } from './items.js';
import { plural } from '../shared/ru.js';
import { registerApp } from '../shared/pwa.js';

const $ = (id) => document.getElementById(id);

let state = store.load();
let items = [];
let queue = [];        // items still to ask, in order
let retries = [];      // got wrong this session: asked once more at the end
let current = null;    // { item, retry }
let answered = false;
let sessionRight = 0;
let sessionTotal = 0;
let sessionSize = 0;
let cg = null;

function startedLines() {
  const progress = openingsStore.load();
  return LINES.filter(l => openingsStore.isStarted(openingsStore.lineStats(progress, l.id)));
}

function show(section) {
  for (const id of ['quiz-empty', 'quiz-ask', 'quiz-done']) $(id).hidden = id !== section;
}

function moveText(path) {
  return path.map((m, i) => (i % 2 === 0 ? `${i / 2 + 1}.` : '') + m.san).join(' ');
}

function sideWord(item) {
  return item.playerColor === 'white' ? 'за белых' : 'за чёрных';
}

function showNote(answer) {
  const el = $('note-bar');
  if (!answer?.note) { el.hidden = true; return; }
  const editor = answer.noteBy === 'editor';
  el.classList.toggle('editor', editor);
  if (editor) {
    const tag = document.createElement('span');
    tag.className = 'note-tag';
    tag.textContent = 'пояснение';
    el.replaceChildren(tag, ' ', answer.note);
  } else {
    el.textContent = answer.note;
  }
  el.hidden = false;
}

function answerLabel(item, a) {
  const ply = item.path.length;
  const n = Math.floor(ply / 2) + 1;
  return `${n}${ply % 2 === 0 ? '.' : '…'}${a.san}${a.glyph}`;
}

function legalDests(chess) {
  const dests = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (!dests.has(m.from)) dests.set(m.from, []);
    dests.get(m.from).push(m.to);
  }
  return dests;
}

function lastMoveOf(item) {
  const m = item.path[item.path.length - 1];
  return m ? [m.from, m.to] : [];
}

function renderDayLine() {
  const day = store.dayStats(state, store.todayKey());
  $('quiz-day').textContent = store.isDayDone(state, store.todayKey())
    ? 'Задание дня ✓'
    : `Сегодня: ${Math.min(day.answered, store.SESSION_SIZE)} из ${store.SESSION_SIZE}`;
}

function ask() {
  if (!queue.length && retries.length) {
    queue = retries.map(item => ({ item, retry: true }));
    retries = [];
  }
  if (!queue.length) { finish(); return; }
  current = queue.shift();
  answered = false;
  const { item, retry } = current;

  show('quiz-ask');
  $('quiz-count').textContent = retry
    ? 'Ещё раз — эту ты не вспомнил'
    : `Вопрос ${sessionTotal + 1} из ${sessionSize}`;
  renderDayLine();
  $('quiz-line').textContent = `${item.lineTitle} · ${item.lineSubtitle} · ${sideWord(item)}`;
  const path = $('quiz-path');
  path.textContent = item.path.length ? moveText(item.path) : 'Начальная позиция';
  path.scrollTop = path.scrollHeight;
  setPrompt('Ты в этой позиции. Твой ход?', '');
  showNote(null);
  $('quiz-show-btn').hidden = false;
  $('quiz-next-btn').hidden = true;

  if (!cg) cg = initBoard($('board'), item.playerColor, onMove);
  cg.set({ orientation: item.playerColor });
  const chess = new Chess(item.fen);
  setPosition(cg, {
    fen: item.fen,
    lastMove: lastMoveOf(item),
    movableColor: item.playerColor,
    dests: legalDests(chess),
  });
}

function setPrompt(text, cls) {
  const el = $('quiz-prompt');
  el.textContent = text;
  el.className = cls;
}

function onMove(from, to) {
  if (answered) return;
  const { item } = current;
  const hit = item.answers.find(a => a.from === from && a.to === to);
  if (hit) {
    const chess = new Chess(item.fen);
    chess.move({ from, to, promotion: 'q' });
    setPosition(cg, { fen: chess.fen(), lastMove: [from, to], movableColor: 'none' });
    conclude(true, hit);
  } else {
    conclude(false, null);
  }
}

// A wrong move and «Не помню» end the same way: the board goes back, the right
// move is drawn as a green arrow, with the coach's note on it.
function conclude(correct, hit) {
  answered = true;
  const { item, retry } = current;
  if (!retry) {
    store.recordAnswer(state, item.key, correct, store.todayKey());
    sessionTotal++;
    if (correct) sessionRight++;
    else retries.push(item);
  } else {
    store.recordRetry(state, item.key, correct, store.todayKey());
  }
  store.save(state);
  renderDayLine();
  const others = item.answers.filter(a => a !== hit);
  const dubious = (a) => a.glyph.includes('?');
  if (correct) {
    // A game move the coach marked ?! is what was played, and the line keeps
    // it — but where he gave a stronger move, say so rather than just «Верно!».
    const better = dubious(hit) ? others.filter(a => !dubious(a)) : [];
    if (better.length) {
      setPrompt(`Так было в партии: ${answerLabel(item, hit)}. Сильнее — ${better.map(a => answerLabel(item, a)).join(', ')}`, 'right');
    } else {
      const also = others.length ? ` Можно и ${others.map(a => answerLabel(item, a)).join(', ')}.` : '';
      setPrompt(`Верно! ${answerLabel(item, hit)}${also}`, 'right');
    }
    showNote(hit);
  } else {
    setPosition(cg, {
      fen: item.fen,
      lastMove: lastMoveOf(item),
      movableColor: 'none',
      autoShapes: item.answers.map(a => ({ orig: a.from, dest: a.to, brush: 'green' })),
    });
    const best = [...item.answers].sort((x, y) => dubious(x) - dubious(y));
    setPrompt(`Правильно: ${best.map(a => answerLabel(item, a)).join(' или ')}`, 'wrong');
    showNote(item.answers.find(a => a.note));
  }
  $('quiz-show-btn').hidden = true;
  $('quiz-next-btn').hidden = false;
  $('quiz-next-btn').focus();
}

function finish() {
  show('quiz-done');
  $('quiz-result').textContent =
    `Верно с первого раза: ${sessionRight} из ${sessionTotal}` + (sessionRight === sessionTotal ? ' — отлично!' : '.');
  const today = store.todayKey();
  const day = store.dayStats(state, today);
  $('quiz-day-result').textContent = store.isDayDone(state, today)
    ? `Задание дня выполнено ✓ (сегодня ${day.answered} ${plural(day.answered, 'вопрос', 'вопроса', 'вопросов')})`
    : `Сегодня ${day.answered} из ${store.SESSION_SIZE} — до задания дня осталось ${store.SESSION_SIZE - day.answered}.`;
}

function startSession() {
  state = store.load();
  sessionRight = 0;
  sessionTotal = 0;
  retries = [];
  queue = store.pickSession(state, items, store.todayKey()).map(item => ({ item, retry: false }));
  sessionSize = queue.length;
  ask();
}

function init() {
  const lines = startedLines();
  if (!lines.length) { show('quiz-empty'); return; }
  items = buildItems(lines);
  $('quiz-show-btn').addEventListener('click', () => { if (!answered) conclude(false, null); });
  $('quiz-next-btn').addEventListener('click', ask);
  $('quiz-again-btn').addEventListener('click', startSession);
  startSession();
}

init();
registerApp();
