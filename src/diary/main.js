// «Дневник»: the child's daily task page and, behind a PIN, the parent's.
// All rules live in store.js; this file only renders and wires buttons.

import '../shared/base.css';
import './diary.css';
import * as store from './store.js';
import * as quizStore from '../quiz/store.js';
import { getShot, putShot, shrink } from './shots.js';
import { plural } from '../shared/ru.js';
import { registerApp } from '../shared/pwa.js';

const $ = (id) => document.getElementById(id);

let state = store.load();
let quiz = quizStore.load();
const quizDone = (date) => quizStore.isDayDone(quiz, date);
let dayChoice = 'today';      // which day the child is filling in: today or yesterday
const objectUrls = [];

const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля',
  'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];

const today = () => store.todayKey();
const selectedDate = () => (dayChoice === 'today' ? today() : store.addDays(today(), -1));
const dateObj = (key) => new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10));
const longDate = (key) => { const d = dateObj(key); return `${WEEKDAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const days = (n) => `${n} ${plural(n, 'день', 'дня', 'дней')}`;
// After «из»: genitive — «из 21 дня», «из 3 дней».
const ofDays = (n) => `${n} ${plural(n, 'дня', 'дней', 'дней')}`;

function reload() {
  state = store.load();
  quiz = quizStore.load();
}

function persist() {
  store.save(state);
}

function show(section) {
  for (const id of ['kid', 'pin', 'parent']) $(id).hidden = id !== section;
  window.scrollTo(0, 0);
}

function urlFor(blob) {
  const url = URL.createObjectURL(blob);
  objectUrls.push(url);
  return url;
}

function freeUrls() {
  while (objectUrls.length) URL.revokeObjectURL(objectUrls.pop());
}

// ——— the child's view ———

function setTask(id, done, countText) {
  const row = $(id);
  row.classList.toggle('done', done);
  row.querySelector('.task-check').textContent = done ? '✓' : '';
  const c = row.querySelector('.task-count');
  if (c) c.textContent = countText;
}

function statusText(date) {
  const d = store.day(state, date);
  if (!store.isComplete(state, date, quizDone)) {
    return { text: date === today() ? 'Выполни все три задания — и день засчитан.' : 'День не завершён.', cls: '' };
  }
  if (d.status === 'verified') return { text: 'Задание выполнено ✓ Подтверждено родителем.', cls: 'verified' };
  if (d.status === 'rejected') return { text: 'Родитель не подтвердил этот день. Спроси почему.', cls: 'rejected' };
  return {
    text: d.shot ? 'Задание выполнено ✓ Ждёт проверки родителя.' : 'Задание выполнено ✓ Прикрепи скриншот, чтобы родитель мог проверить.',
    cls: 'done',
  };
}

async function renderToday() {
  const date = selectedDate();
  const d = store.day(state, date);
  for (const b of document.querySelectorAll('#day-tabs .tab-btn')) b.classList.toggle('active', b.dataset.day === dayChoice);
  $('day-date').textContent = longDate(date);

  const q = quizStore.dayStats(quiz, date);
  setTask('task-quiz', quizDone(date), `${Math.min(q.answered, quizStore.SESSION_SIZE)} / ${quizStore.SESSION_SIZE}`);
  // The quiz can only be taken today; yesterday's row is a record, not a link.
  if (date === today()) $('task-quiz').setAttribute('href', './quiz.html');
  else $('task-quiz').removeAttribute('href');
  setTask('task-tactics', d.tactics >= store.TACTICS_GOAL, `${d.tactics} / ${store.TACTICS_GOAL}`);
  setTask('task-endgames', d.endgames >= store.ENDGAMES_GOAL, `${d.endgames} / ${store.ENDGAMES_GOAL}`);
  setTask('task-shot', d.shot, '');
  $('shot-btn-text').textContent = d.shot ? 'Заменить' : 'Прикрепить';

  const st = statusText(date);
  $('day-status').textContent = st.text;
  $('day-status').className = st.cls;

  const img = $('shot-preview');
  img.hidden = true;
  if (d.shot) {
    const blob = await getShot(date).catch(() => null);
    if (blob && date === selectedDate()) {
      img.src = urlFor(blob);
      img.hidden = false;
    }
  }
}

function renderStreak() {
  const n = store.streak(state, today(), quizDone);
  const best = store.bestStreak(state, today(), quizDone);
  $('streak-num').textContent = n;
  const todayDone = store.counts(state, today(), quizDone);
  $('streak-text').textContent =
    `${plural(n, 'день', 'дня', 'дней')} подряд` +
    (n && !todayDone ? ' — сделай сегодняшнее задание, чтобы не прервать серию' : '') +
    (best > n ? ` · рекорд: ${days(best)}` : '');
  $('streak-card').classList.toggle('active', n > 0);
}

function renderPrize() {
  const p = store.prizeProgress(state, today(), quizDone);
  const el = $('prize-card');
  el.hidden = !p;
  if (!p) return;
  el.classList.toggle('earned', p.earned);
  el.replaceChildren();
  const title = document.createElement('div');
  title.className = 'prize-title';
  title.textContent = p.earned ? `Приз заработан: ${p.text}!` : `Приз: ${p.text}`;
  const bar = document.createElement('div');
  bar.className = 'prize-bar';
  const fill = document.createElement('div');
  fill.style.width = `${Math.round((p.done / p.goal) * 100)}%`;
  bar.append(fill);
  const sub = document.createElement('div');
  sub.className = 'prize-sub';
  sub.textContent = `Подтверждено ${p.done} из ${ofDays(p.goal)}`;
  el.append(title, bar, sub);
}

function renderMedals() {
  const best = store.bestStreak(state, today(), quizDone);
  const { earned, next } = store.medals(best);
  $('medals').replaceChildren(...store.MEDALS.map(m => {
    const el = document.createElement('div');
    el.className = 'medal' + (earned.includes(m) ? ' earned' : '');
    el.innerHTML = `<span class="medal-icon"></span><span class="medal-name"></span><span class="medal-days"></span>`;
    el.querySelector('.medal-icon').textContent = m.icon;
    el.querySelector('.medal-name').textContent = m.name;
    el.querySelector('.medal-days').textContent = days(m.days);
    return el;
  }));
  $('medal-next').textContent = next
    ? `Следующая — «${next.name}»: ${days(next.days)} подряд (рекорд сейчас ${best}).`
    : 'Все медали собраны!';
}

function calClass(date) {
  if (date > today()) return 'cal-future';
  const d = state.days[date];
  if (store.isComplete(state, date, quizDone)) {
    if (d?.status === 'verified') return 'cal-verified';
    if (d?.status === 'rejected') return 'cal-rejected';
    return 'cal-done';
  }
  const q = quizStore.dayStats(quiz, date);
  return (d && (d.tactics || d.endgames)) || q.answered ? 'cal-partial' : 'cal-empty';
}

function renderCalendar() {
  // Five weeks, Monday first, ending with the current week.
  const t = dateObj(today());
  const mondayOffset = (t.getDay() + 6) % 7;
  const start = store.addDays(today(), -mondayOffset - 28);
  const cells = ['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'вс'].map(w => {
    const el = document.createElement('div');
    el.className = 'cal-head';
    el.textContent = w;
    return el;
  });
  for (let i = 0; i < 35; i++) {
    const date = store.addDays(start, i);
    const el = document.createElement('div');
    el.className = `cal-day ${calClass(date)}` + (date === today() ? ' cal-today' : '');
    el.textContent = String(+date.slice(8, 10));
    cells.push(el);
  }
  $('calendar').replaceChildren(...cells);
}

function renderKid() {
  freeUrls();
  renderStreak();
  renderPrize();
  renderToday();
  renderMedals();
  renderCalendar();
}

function step(field, delta) {
  const date = selectedDate();
  const d = store.day(state, date);
  const value = Math.max(0, Math.min(99, d[field] + delta));
  if (value === d[field]) return;
  store.updateDay(state, date, { [field]: value });
  persist();
  renderKid();
}

async function attachShot(file) {
  if (!file) return;
  const date = selectedDate();
  try {
    const blob = await shrink(file);
    await putShot(date, blob);
    store.updateDay(state, date, { shot: true });
    persist();
  } catch (e) {
    console.error(e);
    alert('Не получилось сохранить скриншот.');
  }
  renderKid();
}

// ——— PIN ———

let pinStage = null;   // 'check' | 'new' | 'repeat'
let pinFirst = '';

function askPin() {
  pinStage = state.pinHash ? 'check' : 'new';
  pinFirst = '';
  renderPin();
  show('pin');
  $('pin-input').focus();
}

function renderPin(error = '') {
  $('pin-text').textContent = {
    check: 'PIN для родителей',
    new: 'Придумай PIN для родителей (4–8 цифр). Ребёнку его не говори.',
    repeat: 'Повтори PIN',
  }[pinStage];
  $('pin-error').textContent = error;
  $('pin-input').value = '';
}

function submitPin() {
  const pin = $('pin-input').value.trim();
  if (pinStage === 'check') {
    if (store.checkPin(state, pin)) { openParent(); return; }
    renderPin('Неверный PIN');
    return;
  }
  if (!/^\d{4,8}$/.test(pin)) { renderPin('Нужно от 4 до 8 цифр'); return; }
  if (pinStage === 'new') { pinFirst = pin; pinStage = 'repeat'; renderPin(); return; }
  if (pin !== pinFirst) { pinStage = 'new'; renderPin('Не совпало — ещё раз'); return; }
  state.pinHash = store.hashPin(pin);
  persist();
  openParent();
}

// ——— the parent's view ———

function openParent() {
  reload();
  renderParent();
  show('parent');
}

function renderParent() {
  freeUrls();
  const p = store.prizeProgress(state, today(), quizDone);
  $('prize-current').textContent = p
    ? `Сейчас: «${p.text}» — подтверждено ${p.done} из ${ofDays(p.goal)} (с ${longDate(state.prize.setOn)}).`
    : 'Приз не назначен.';
  if (p) { $('prize-text').value = p.text; $('prize-days').value = p.goal; }

  // Every day with any entry, newest first, plus today.
  const dates = new Set([today(), ...Object.keys(state.days), ...Object.keys(quiz.days)]);
  const list = [...dates].filter(d => d <= today()).sort().reverse().slice(0, 60);
  $('parent-days').replaceChildren(...list.map(parentDayRow));
}

function parentDayRow(date) {
  const d = store.day(state, date);
  const q = quizStore.dayStats(quiz, date);
  const complete = store.isComplete(state, date, quizDone);
  const row = document.createElement('div');
  row.className = `diary-card parent-day status-${d.status}`;

  const top = document.createElement('div');
  top.className = 'parent-day-top';
  const name = document.createElement('b');
  name.textContent = longDate(date);
  const chip = document.createElement('span');
  chip.className = 'chip ' + (d.status === 'verified' ? 'chip-learned' : d.status === 'rejected' ? 'chip-due' : 'chip-progress');
  chip.textContent = !complete ? 'не завершён' : { verified: 'подтверждён', rejected: 'отклонён', pending: 'ждёт проверки' }[d.status];
  top.append(name, chip);

  const nums = document.createElement('div');
  nums.className = 'parent-nums';
  const quizEl = document.createElement('span');
  quizEl.textContent = `Вопросы: ${q.answered}/${quizStore.SESSION_SIZE} (верно ${q.correct})`;
  nums.append(quizEl, stepperFor(date, 'tactics', 'Тактика', store.TACTICS_GOAL), stepperFor(date, 'endgames', 'Эндшпиль', store.ENDGAMES_GOAL));

  row.append(top, nums);

  if (d.shot) {
    const img = document.createElement('img');
    img.className = 'parent-shot';
    img.alt = 'Скриншот';
    getShot(date).then(blob => { if (blob) img.src = urlFor(blob); }).catch(() => {});
    img.addEventListener('click', () => openViewer(img.src));
    row.append(img);
  } else {
    const none = document.createElement('div');
    none.className = 'parent-noshot';
    none.textContent = 'Скриншота нет';
    row.append(none);
  }

  const btns = document.createElement('div');
  btns.className = 'row-btns';
  const ok = document.createElement('button');
  ok.textContent = 'Подтвердить';
  ok.className = d.status === 'verified' ? 'primary' : '';
  ok.addEventListener('click', () => { store.setStatus(state, date, 'verified'); persist(); renderParent(); });
  const no = document.createElement('button');
  no.textContent = 'Отклонить';
  no.addEventListener('click', () => { store.setStatus(state, date, 'rejected'); persist(); renderParent(); });
  btns.append(ok, no);
  row.append(btns);
  return row;
}

function stepperFor(date, field, label, goal) {
  const wrap = document.createElement('span');
  wrap.className = 'stepper';
  const text = document.createElement('span');
  text.textContent = `${label}: ${store.day(state, date)[field]}/${goal}`;
  const mk = (sign, delta) => {
    const b = document.createElement('button');
    b.className = 'step-btn';
    b.textContent = sign;
    b.addEventListener('click', () => {
      const v = Math.max(0, store.day(state, date)[field] + delta);
      store.updateDay(state, date, { [field]: v }, { byParent: true });
      persist();
      renderParent();
    });
    return b;
  };
  wrap.append(mk('−', -1), text, mk('+', 1));
  return wrap;
}

function openViewer(src) {
  const v = $('shot-viewer');
  v.querySelector('img').src = src;
  v.hidden = false;
}

// ——— wiring ———

function init() {
  for (const b of document.querySelectorAll('#day-tabs .tab-btn')) {
    b.addEventListener('click', () => { dayChoice = b.dataset.day; renderKid(); });
  }
  for (const b of document.querySelectorAll('#kid .step-btn')) {
    b.addEventListener('click', () => step(b.dataset.field, Number(b.dataset.delta)));
  }
  $('shot-input').addEventListener('change', (e) => { attachShot(e.target.files[0]); e.target.value = ''; });
  $('shot-preview').addEventListener('click', () => openViewer($('shot-preview').src));
  $('shot-viewer').addEventListener('click', () => { $('shot-viewer').hidden = true; });

  $('parent-btn').addEventListener('click', askPin);
  $('pin-ok').addEventListener('click', submitPin);
  $('pin-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') submitPin(); });
  $('pin-cancel').addEventListener('click', () => { renderKid(); show('kid'); });
  $('parent-exit').addEventListener('click', () => { renderKid(); show('kid'); });
  $('pin-change').addEventListener('click', () => { pinStage = 'new'; pinFirst = ''; renderPin(); show('pin'); });
  $('prize-save').addEventListener('click', () => {
    const text = $('prize-text').value.trim();
    const n = Number($('prize-days').value);
    if (!text || !(n >= 1)) { alert('Напиши приз и число дней.'); return; }
    store.setPrize(state, text, Math.round(n), today());
    persist();
    renderParent();
  });

  renderKid();
  // Back from the quiz (or the bfcache): its count may have changed.
  window.addEventListener('pageshow', (e) => { if (e.persisted) { reload(); renderKid(); } });
}

init();
registerApp();
