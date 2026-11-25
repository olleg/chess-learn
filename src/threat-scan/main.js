// Threat Scan trainer ("Поиск угроз"): board awareness drill.
// Per position: (1) mark every hanging piece, (2) find every opponent check
// and capture, (3) play a move and get it blunder-checked. Each step blocks
// until it is done completely. All analysis lives in analysis.js.

import { Chess } from 'chess.js';
import { initBoard, setPosition } from '../shared/board.js';
import positions from '../../data/threat-scan/positions.json';
import { analyzePosition, flipTurn, checkBlunder, toUci, other } from './analysis.js';
import * as store from './store.js';
import '../shared/base.css';
import './threat-scan.css';

const $ = (id) => document.getElementById(id);
const COLOR = { w: 'white', b: 'black' };
const STEP_NAMES = ['Висячие фигуры', 'Что хочет соперник?', 'Твой ход'];

const saved = store.load();
const session = saved.session; // persisted: { count, done: [ids], agg }
let cg = null;
let pos = null; // dataset entry { id, fen, rating, themes, bestMove }
let run = null; // per-attempt state, rebuilt by startPosition
let timerFrame = 0;

// ── Helpers ──────────────────────────────────────────────────────────────────

function legalDests(chess) {
  const dests = new Map();
  for (const m of chess.moves({ verbose: true })) {
    if (!dests.has(m.from)) dests.set(m.from, []);
    if (!dests.get(m.from).includes(m.to)) dests.get(m.from).push(m.to);
  }
  return dests;
}

function uciToMove(uci) {
  return { from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] };
}

function sanOf(fen, move) {
  try {
    return new Chess(fen).move({ ...move, promotion: move.promotion || 'q' }).san;
  } catch {
    return move.from + '-' + move.to;
  }
}

function formatTime(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} с`;
  return `${Math.floor(s / 60)} мин ${String(s % 60).padStart(2, '0')} с`;
}

function plural(n, one, few, many) {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
}

function feedback(text, tone = '') {
  const el = $('ts-feedback');
  el.textContent = text;
  el.className = tone;
}

function showButtons({ check = false, hint = false, cont = null }) {
  $('check-btn').hidden = !check;
  $('hint-btn').hidden = !hint;
  $('continue-btn').hidden = !cont;
  if (cont) $('continue-btn').textContent = cont;
}

function setStepPills(step) {
  for (const li of $('ts-steps').children) {
    const n = Number(li.dataset.step);
    li.className = n < step ? 'done' : n === step ? 'active' : '';
    if (n === 2 && run.forcing === null) li.className += ' skipped';
  }
}

function endStep() {
  const i = run.step - 1;
  run.stepTime[i] = performance.now() - run.stepStart;
}

// ── Position lifecycle ───────────────────────────────────────────────────────

function nextPosition() {
  if (session.count >= saved.settings.sessionLength) startNewSession();
  const entry = store.pickPosition(positions, saved.difficulty, saved.seen, session.done);
  startPosition(entry, false);
}

function startNewSession() {
  Object.assign(session, store.emptySession());
  store.save(saved);
}

function startPosition(entry, repeat) {
  // A fresh position after a finished session (e.g. via ?pos= on reload)
  // opens a new session rather than counting "6 of 5".
  if (!repeat && session.count >= saved.settings.sessionLength) startNewSession();
  pos = entry;
  if (!repeat) {
    saved.current = entry.id;
    store.save(saved);
  }
  const chess = new Chess(entry.fen);
  const a = analyzePosition(entry.fen);
  run = {
    repeat,
    chess,
    turn: a.turn,
    hangingSet: new Set(a.hanging.map(h => h.square)),
    forcing: a.forcing, // null → Step 2 is skipped (side to move is in check)
    flipped: a.forcing ? flipTurn(chess) : null,
    step: 0,
    stepStart: 0,
    stepTime: [null, null, null],
    mistakes: [0, 0, 0],
    hints: 0,
    missed: { ownHanging: 0, oppHanging: 0, check: 0, capture: 0 },
    // Step 1
    marks: new Set(),
    verdict: new Map(), // square → 'ok' | 'wrong' | 'missed' after a check
    failedChecks: 0,
    missedCounted: new Set(),
    // Step 2
    found: new Map(),
    hinted: new Set(),
    startedAt: performance.now(),
  };

  cg.set({ orientation: COLOR[a.turn] });
  const turn = $('ts-turn');
  turn.textContent = a.turn === 'w' ? 'Ход белых' : 'Ход чёрных';
  turn.className = a.turn === 'w' ? 'white' : 'black';
  run.number = repeat ? Math.max(session.count, 1) : session.count + 1;
  renderProgress();
  $('ts-summary').hidden = true;
  $('ts-chips').replaceChildren();
  startTimer();
  enterStep1();
}

// ── Step 1: hanging pieces ───────────────────────────────────────────────────

function enterStep1() {
  run.step = 1;
  run.stepStart = performance.now();
  setStepPills(1);
  $('ts-task').textContent = 'Отметь все фигуры, которые под боем и плохо защищены (обе стороны).';
  setPosition(cg, { fen: pos.fen });
  cg.set({ check: run.chess.isCheck() });
  renderMarks();
  feedback('Нажимай на фигуры, чтобы отметить. Если таких нет — просто нажми «Проверить».');
  showButtons({ check: true });
}

function renderMarks() {
  const custom = new Map();
  for (const [sq, v] of run.verdict) custom.set(sq, 'ts-' + v);
  for (const sq of run.marks) if (!run.verdict.has(sq)) custom.set(sq, 'ts-mark');
  cg.set({ highlight: { custom } });
}

function onSelect(square) {
  if (!run || run.step !== 1 || run.step1Done) return;
  const piece = run.chess.get(square);
  if (!piece || piece.type === 'k') return;
  if (run.marks.has(square)) run.marks.delete(square);
  else run.marks.add(square);
  // A changed square loses its old verdict; orange (missed) stays as a reminder
  // until it is marked.
  if (run.verdict.get(square) !== 'missed' || run.marks.has(square)) run.verdict.delete(square);
  renderMarks();
}

function checkStep1() {
  const total = run.hangingSet.size;
  const correct = [...run.marks].filter(s => run.hangingSet.has(s));
  const wrong = [...run.marks].filter(s => !run.hangingSet.has(s));
  const missing = [...run.hangingSet].filter(s => !run.marks.has(s));

  run.verdict.clear();
  for (const s of correct) run.verdict.set(s, 'ok');
  for (const s of wrong) run.verdict.set(s, 'wrong');

  if (!wrong.length && !missing.length) {
    run.step1Done = true;
    renderMarks();
    endStep();
    feedback(total ? `Верно! Найдено ${total} из ${total}.` : 'Верно — здесь нет висячих фигур.', 'good');
    showButtons({ cont: run.forcing === null ? 'Дальше: твой ход →' : 'Дальше: что хочет соперник? →' });
    return;
  }

  run.failedChecks++;
  run.mistakes[0]++;
  for (const s of missing) {
    if (run.missedCounted.has(s)) continue;
    run.missedCounted.add(s);
    const own = run.chess.get(s).color === run.turn;
    run.missed[own ? 'ownHanging' : 'oppHanging']++;
  }
  if (run.failedChecks >= 2) for (const s of missing) run.verdict.set(s, 'missed');
  renderMarks();

  const parts = [total ? `Найдено ${correct.length} из ${total}.` : 'Здесь нет висячих фигур.'];
  if (wrong.length) parts.push('Красные — не висят, сними отметку.');
  if (missing.length) {
    parts.push(run.failedChecks >= 2 ? 'Оранжевые — пропущенные, отметь их.' : 'Кого-то ты пропустил — поищи ещё.');
  }
  feedback(parts.join(' '), 'bad');
}

// ── Step 2: opponent's checks and captures ───────────────────────────────────

function enterStep2() {
  if (run.forcing === null) {
    enterStep3('Тебе шах, поэтому шаг «Что хочет соперник?» пропускаем.');
    return;
  }
  run.step = 2;
  run.stepStart = performance.now();
  setStepPills(2);
  cg.set({ highlight: { custom: new Map() } });
  $('ts-task').textContent = 'Найди все шахи и взятия соперника. Двигай его фигуры — ход не делается.';
  resetStep2Board();
  if (!run.forcing.length) {
    finishStep2('У соперника нет ни шахов, ни взятий.');
    return;
  }
  updateStep2Counter();
  showButtons({ hint: true });
}

function step2Shapes() {
  const shapes = [...run.found.values()].map(m => ({ orig: m.from, dest: m.to, brush: 'red' }));
  for (const key of run.hinted) {
    if (!run.found.has(key)) shapes.push({ orig: key.slice(0, 2), brush: 'yellow' });
  }
  return shapes;
}

function resetStep2Board() {
  const opp = other(run.turn);
  const done = run.found.size === run.forcing.length;
  setPosition(cg, {
    fen: run.flipped.fen(),
    movableColor: done ? 'none' : COLOR[opp],
    dests: done ? new Map() : legalDests(run.flipped),
    autoShapes: step2Shapes(),
  });
}

function updateStep2Counter() {
  feedback(`Найдено ${run.found.size} из ${run.forcing.length}.`);
}

function renderProgress() {
  $('ts-progress').textContent =
    `Позиция ${run.number} из ${saved.settings.sessionLength} · уровень ${saved.difficulty}` +
    (run.repeat ? ' · повтор' : '');
}

function onStep2Move(from, to) {
  const key = from + to;
  const san = sanOf(run.flipped.fen(), { from, to });
  const item = run.forcing.find(m => m.key === key);
  if (item && run.found.has(key)) {
    feedback(`${item.san} уже есть. Найдено ${run.found.size} из ${run.forcing.length}.`);
  } else if (item) {
    run.found.set(key, item);
    addChip(item);
    const kind = item.check && item.capture ? 'взятие с шахом' : item.check ? 'шах' : 'взятие';
    feedback(`Да! ${item.san} — ${kind}. Найдено ${run.found.size} из ${run.forcing.length}.`, 'good');
  } else {
    run.mistakes[1]++;
    feedback(`${san} — это не шах и не взятие. Найдено ${run.found.size} из ${run.forcing.length}.`, 'bad');
  }
  // Snap the piece back after chessground has finished its own move handling.
  setTimeout(() => {
    resetStep2Board();
    const n = run.forcing.length;
    if (run.found.size === n) finishStep2(n === 1 ? 'Найдено! Других нет.' : `Найдены все ${n}!`);
  }, 0);
}

function addChip(item) {
  const chip = document.createElement('span');
  chip.className = 'chip' + (item.check ? ' check' : '');
  chip.textContent = item.san;
  $('ts-chips').append(chip);
}

function finishStep2(text) {
  endStep();
  resetStep2Board();
  feedback(text, 'good');
  showButtons({ cont: 'Дальше: твой ход →' });
}

function hintStep2() {
  const missing = run.forcing.filter(m => !run.found.has(m.key));
  if (!missing.length) return;
  const next = missing.find(m => !run.hinted.has(m.key)) || missing[0];
  if (!run.hinted.has(next.key)) {
    run.hinted.add(next.key);
    run.missed[next.check ? 'check' : 'capture']++;
  }
  run.hints++;
  resetStep2Board();
  feedback(`Подсказка: посмотри на фигуру на ${next.from}.`);
}

// ── Step 3: your move + blunder check ────────────────────────────────────────

function enterStep3(note = '') {
  run.step = 3;
  run.stepStart = performance.now();
  setStepPills(3);
  cg.set({ highlight: { custom: new Map() } });
  $('ts-task').textContent = 'Теперь твой ход. Сделай ход на доске.';
  setPosition(cg, {
    fen: pos.fen,
    movableColor: COLOR[run.turn],
    dests: legalDests(run.chess),
  });
  cg.set({ check: run.chess.isCheck() });
  feedback(note);
  showButtons({});
}

function onStep3Move(from, to) {
  const result = checkBlunder(run.chess, { from, to }, { bestMove: pos.bestMove });
  const played = result.move;
  const after = new Chess(pos.fen);
  after.move(played);

  const shapes = [];
  const lines = [];
  const best = pos.bestMove ? uciToMove(pos.bestMove) : null;
  const isBest = best && toUci(played) === pos.bestMove;

  if (result.blunder) {
    run.mistakes[2] = 1;
    const r = result.refutation;
    shapes.push({ orig: r.from, dest: r.to, brush: 'red' });
    lines.push(result.kind === 'mate'
      ? `Осторожно! Соперник может сыграть ${r.san} — и это мат.`
      : `Осторожно! Соперник может сыграть ${r.san} и выиграть ${result.loss} ${plural(result.loss, 'очко', 'очка', 'очков')}.`);
  } else if (isBest) {
    lines.push(`Отлично! ${played.san} — лучший ход.`);
  } else {
    lines.push(`${played.san} — ход безопасный.`);
  }
  if (best && !isBest) {
    shapes.push({ orig: best.from, dest: best.to, brush: 'green' });
    lines.push(`Лучший ход: ${sanOf(pos.fen, best)} (зелёная стрелка).`);
  }

  setTimeout(() => {
    setPosition(cg, { fen: after.fen(), lastMove: [played.from, played.to], autoShapes: shapes });
    cg.set({ check: after.isCheck() });
  }, 0);
  feedback(lines.join(' '), result.blunder ? 'bad' : 'good');
  endStep();
  finishPosition();
}

function onMove(from, to) {
  if (!run) return;
  if (run.step === 2) onStep2Move(from, to);
  else if (run.step === 3) onStep3Move(from, to);
}

// ── End of position ──────────────────────────────────────────────────────────

function finishPosition() {
  stopTimer();
  run.step = 4;
  setStepPills(4);
  showButtons({});
  $('ts-task').textContent = 'Готово! Посмотри на доску и итоги ниже.';
  const result = {
    stepTime: run.stepTime,
    mistakes: run.mistakes,
    hints: run.hints,
    missed: run.missed,
  };
  const before = saved.difficulty;
  saved.current = null;
  store.record(saved.overall, result);
  store.record(session.agg, result);
  if (!run.repeat) {
    session.count++;
    session.done.push(pos.id);
    if (!saved.seen.includes(pos.id)) saved.seen.push(pos.id);
    saved.difficulty = store.adjustDifficulty(saved.difficulty, result);
  }
  store.save(saved);
  renderSummary(result, before);
}

function renderSummary(result, levelBefore) {
  const total = performance.now() - run.startedAt;
  const el = $('ts-summary');
  const rows = STEP_NAMES.map((name, i) => {
    const t = result.stepTime[i];
    return `<tr><td>${i + 1}. ${name}</td>` +
      `<td>${t == null ? '—' : formatTime(t)}</td>` +
      `<td>${t == null ? '—' : result.mistakes[i]}</td></tr>`;
  }).join('');
  const sessionOver = session.count >= saved.settings.sessionLength;
  const level = levelBefore === saved.difficulty
    ? `Уровень: ${saved.difficulty}`
    : `Уровень: ${levelBefore} → ${saved.difficulty}`;
  el.innerHTML = `
    <h2>${store.isClean(result) ? 'Чисто! Без ошибок и подсказок.' : 'Позиция пройдена'}</h2>
    <table>
      <thead><tr><th>Шаг</th><th>Время</th><th>Ошибки</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <p>Всего: ${formatTime(total)} · подсказок: ${result.hints} · ${level}</p>
    ${sessionOver ? `<p class="session-over">Серия из ${saved.settings.sessionLength} позиций закончена!</p>` : ''}
    <div class="actions">
      <button id="next-btn" class="primary">${sessionOver ? 'Новая серия' : 'Следующая позиция'}</button>
      <button id="repeat-btn">Повторить</button>
      ${sessionOver ? '<button id="session-stats-btn">Статистика</button>' : ''}
    </div>`;
  el.hidden = false;
  $('next-btn').onclick = nextPosition;
  $('repeat-btn').onclick = () => startPosition(pos, true);
  if (sessionOver) $('session-stats-btn').onclick = () => showPanel('stats');
}

// ── Timer (optional, no penalty) ─────────────────────────────────────────────

function startTimer() {
  stopTimer();
  const limit = saved.settings.timerSec * 1000;
  const bar = $('ts-timer');
  bar.hidden = !limit;
  bar.classList.remove('over');
  if (!limit) return;
  const start = performance.now();
  const fill = $('ts-timer-fill');
  const tick = () => {
    const f = Math.min(1, (performance.now() - start) / limit);
    fill.style.width = `${f * 100}%`;
    if (f >= 1) { bar.classList.add('over'); return; }
    timerFrame = requestAnimationFrame(tick);
  };
  tick();
}

function stopTimer() {
  cancelAnimationFrame(timerFrame);
}

// ── Stats and settings panels ────────────────────────────────────────────────

function aggTable(agg) {
  const avg = (i) => (agg.stepCount[i] ? formatTime(agg.stepTime[i] / agg.stepCount[i]) : '—');
  const mist = (i) => (agg.stepCount[i] ? (agg.mistakes[i] / agg.stepCount[i]).toFixed(1) : '—');
  const rows = STEP_NAMES.map((n, i) => `<tr><td>${i + 1}. ${n}</td><td>${avg(i)}</td><td>${mist(i)}</td></tr>`).join('');
  return `
    <p>Позиций: <b>${agg.positions}</b> · чистых: <b>${agg.clean}</b> · подсказок: <b>${agg.hints}</b></p>
    <table>
      <thead><tr><th>Шаг</th><th>Среднее время</th><th>Ошибок в среднем</th></tr></thead>
      <tbody>${rows}</tbody>
    </table>
    <table class="missed">
      <thead><tr><th>Пропущено</th><th></th></tr></thead>
      <tbody>${Object.entries(store.CATEGORIES).map(([k, label]) =>
        `<tr><td>${label}</td><td>${agg.missed[k]}</td></tr>`).join('')}</tbody>
    </table>`;
}

function mostMissedBanner(agg) {
  const k = store.mostMissed(agg);
  return k
    ? `<div class="most-missed">Чаще всего пропускаешь:<br><b>${store.CATEGORIES[k]}</b></div>`
    : '<div class="most-missed">Пока ничего не пропущено — так держать!</div>';
}

function renderStats() {
  $('ts-stats').innerHTML = `
    <h2>Статистика</h2>
    ${mostMissedBanner(saved.overall)}
    <p>Текущий уровень: <b>${saved.difficulty}</b></p>
    <h3>Эта серия</h3>
    ${aggTable(session.agg)}
    <h3>За всё время</h3>
    ${aggTable(saved.overall)}
    <div class="actions"><button class="close-panel primary">← К тренировке</button></div>`;
}

function renderSettings() {
  const opt = (name, value, label, current) =>
    `<label class="opt"><input type="radio" name="${name}" value="${value}" ${value === current ? 'checked' : ''}> ${label}</label>`;
  $('ts-settings').innerHTML = `
    <h2>Настройки</h2>
    <fieldset><legend>Позиций в серии</legend>
      ${[5, 10, 15].map(n => opt('len', n, n, saved.settings.sessionLength)).join('')}
    </fieldset>
    <fieldset><legend>Таймер (без штрафа)</legend>
      ${[[0, 'выкл'], [60, '1 мин'], [120, '2 мин'], [180, '3 мин']]
        .map(([v, l]) => opt('timer', v, l, saved.settings.timerSec)).join('')}
    </fieldset>
    <fieldset><legend>Уровень</legend>
      <p>Сейчас: <b>${saved.difficulty}</b>. Растёт на 50 после чистой позиции, падает на 50 после 3+ ошибок.</p>
      <button id="reset-level-btn">Сбросить уровень на ${store.DIFFICULTY.start}</button>
    </fieldset>
    <div class="actions"><button class="close-panel primary">← К тренировке</button></div>`;
  for (const input of $('ts-settings').querySelectorAll('input')) {
    input.onchange = () => {
      if (input.name === 'len') saved.settings.sessionLength = Number(input.value);
      if (input.name === 'timer') saved.settings.timerSec = Number(input.value);
      store.save(saved);
    };
  }
  $('reset-level-btn').onclick = () => {
    saved.difficulty = store.DIFFICULTY.start;
    store.save(saved);
    renderSettings();
  };
}

let pausedAt = 0;

function showPanel(which) {
  // Time spent reading stats or changing settings is not time on the step.
  if (which !== 'trainer' && !pausedAt) pausedAt = performance.now();
  if (which === 'trainer' && pausedAt && run) {
    const paused = performance.now() - pausedAt;
    run.stepStart += paused;
    run.startedAt += paused;
  }
  if (which === 'trainer') pausedAt = 0;
  $('ts-trainer').hidden = which !== 'trainer';
  $('ts-stats').hidden = which !== 'stats';
  $('ts-settings').hidden = which !== 'settings';
  if (which === 'stats') renderStats();
  if (which === 'settings') renderSettings();
  if (which === 'trainer' && run) {
    // Settings may have changed the session length or timer.
    renderProgress();
    if (run.step < 4) startTimer();
  }
  for (const b of document.querySelectorAll('.close-panel')) b.onclick = () => showPanel('trainer');
}

// ── Wiring ───────────────────────────────────────────────────────────────────

function init() {
  cg = initBoard($('board'), 'white', onMove);
  cg.set({
    events: { select: onSelect },
    highlight: { lastMove: true, check: true },
  });
  $('check-btn').onclick = checkStep1;
  $('hint-btn').onclick = hintStep2;
  $('continue-btn').onclick = () => {
    if (run.step === 1) enterStep2();
    else if (run.step === 2) enterStep3();
  };
  $('stats-btn').onclick = () => showPanel($('ts-stats').hidden ? 'stats' : 'trainer');
  $('settings-btn').onclick = () => showPanel($('ts-settings').hidden ? 'settings' : 'trainer');

  // ?pos=<puzzle id> opens one position directly (handy for checking a report).
  const wanted = new URLSearchParams(location.search).get('pos');
  const direct = wanted && positions.find(p => p.id === wanted);
  // iOS kills a backgrounded home-screen app freely; reopen the position that
  // was in progress (from Step 1) instead of silently skipping it.
  const resumed = !direct && saved.current && positions.find(p => p.id === saved.current);
  if (direct || resumed) startPosition(direct || resumed, false);
  else nextPosition();

  // Ask the browser not to evict localStorage under storage pressure.
  navigator.storage?.persist?.().catch(() => {});

  // Offline support for the installed app. Production only: a worker in dev
  // would cache Vite's modules and fight hot reload.
  if (import.meta.env.PROD && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).catch(() => {});
  }
}

init();
