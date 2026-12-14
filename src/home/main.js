// Home page: pick a trainer. Each card shows a line of progress read from the
// trainers' own localStorage, so there is nothing to keep in sync here.

import '../shared/base.css';
import './home.css';
import { LINES } from '../openings/lines.js';
import * as openingsStore from '../openings/store.js';
import * as threatStore from '../threat-scan/store.js';
import * as quizStore from '../quiz/store.js';
import { buildItems } from '../quiz/items.js';
import * as diaryStore from '../diary/store.js';
import { plural } from '../shared/ru.js';
import { registerApp } from '../shared/pwa.js';

const $ = (id) => document.getElementById(id);

function showHint(id, text) {
  $(id).textContent = text || '';
  $(id).hidden = !text;
}

function renderOpenings() {
  const n = LINES.length;
  const st = openingsStore.load();
  const today = openingsStore.todayKey();
  const stats = (l) => openingsStore.lineStats(st, l.id);
  if (!LINES.some(l => openingsStore.isStarted(stats(l)))) {
    $('openings-line').textContent =
      `${n} ${plural(n, 'линия', 'линии', 'линий')}: Сицилианская, Английское начало, Староиндийское начало`;
    showHint('openings-hint', null);
    return;
  }
  const learned = LINES.filter(l => openingsStore.isLearned(stats(l))).length;
  $('openings-line').textContent = `Выучено ${learned} из ${n}`;
  const due = openingsStore.dueLines(st, LINES, today);
  const fresh = LINES.find(l => !openingsStore.isStarted(stats(l)));
  if (due.length) {
    const more = due.length > 1 ? ` и ещё ${due.length - 1}` : '';
    showHint('openings-hint', `Повторить сегодня: ${due[0].subtitle}${more}`);
  } else {
    showHint('openings-hint', fresh ? `Новая линия: ${fresh.subtitle}` : null);
  }
}

function renderDiary() {
  const st = diaryStore.load();
  const quiz = quizStore.load();
  const today = diaryStore.todayKey();
  const quizDone = (date) => quizStore.isDayDone(quiz, date);
  const d = diaryStore.day(st, today);
  const q = Math.min(quizStore.dayStats(quiz, today).answered, quizStore.SESSION_SIZE);
  $('diary-line').textContent = diaryStore.isComplete(st, today, quizDone)
    ? 'Сегодня всё сделано ✓'
    : `Вопросы ${q}/${quizStore.SESSION_SIZE} · тактика ${d.tactics}/${diaryStore.TACTICS_GOAL} · эндшпиль ${d.endgames}/${diaryStore.ENDGAMES_GOAL}`;
  const n = diaryStore.streak(st, today, quizDone);
  showHint('diary-hint', n ? `Серия: ${n} ${plural(n, 'день', 'дня', 'дней')} подряд` : null);
}

function renderQuiz() {
  const progress = openingsStore.load();
  const started = LINES.filter(l => openingsStore.isStarted(openingsStore.lineStats(progress, l.id)));
  if (!started.length) {
    $('quiz-line').textContent = '«Ты в этой позиции — твой ход?» по твоим линиям';
    showHint('quiz-hint', null);
    return;
  }
  const st = quizStore.load();
  const today = quizStore.todayKey();
  const day = quizStore.dayStats(st, today);
  $('quiz-line').textContent = quizStore.isDayDone(st, today)
    ? 'Задание дня выполнено ✓'
    : `Сегодня: ${day.answered} из ${quizStore.SESSION_SIZE}`;
  const due = quizStore.dueCount(st, buildItems(started), today);
  showHint('quiz-hint', due ? `Повторить: ${due} ${plural(due, 'позиция', 'позиции', 'позиций')}` : null);
}

function renderThreatScan() {
  const s = threatStore.load();
  if (!s.overall.positions) {
    $('threat-line').textContent = 'Найди все висячие фигуры, шахи и взятия';
    showHint('threat-hint', null);
    return;
  }
  $('threat-line').textContent = `Уровень ${s.difficulty} · позиций решено: ${s.overall.positions}`;
  const { count } = s.session;
  const len = s.settings.sessionLength;
  showHint('threat-hint', count > 0 && count < len ? `Серия: ${count} из ${len} — продолжить` : null);
}

renderDiary();
renderOpenings();
renderQuiz();
renderThreatScan();
// Coming back to the page via the back button can restore it from the
// bfcache without re-running this module; refresh the progress lines then.
window.addEventListener('pageshow', (e) => { if (e.persisted) { renderDiary(); renderOpenings(); renderQuiz(); renderThreatScan(); } });
registerApp();
