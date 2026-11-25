// Combined stats page: every opening line's progress, and a Threat Scan
// summary. Read-only — all numbers come from the trainers' own stores.

import '../shared/base.css';
import './stats.css';
import { LINES } from '../openings/lines.js';
import * as openings from '../openings/store.js';
import * as threat from '../threat-scan/store.js';
import { plural, daysAgo } from '../shared/ru.js';
import { registerApp } from '../shared/pwa.js';

const $ = (id) => document.getElementById(id);

const CHIP = {
  new: 'новая',
  due: 'повторить',
  learned: 'выучено ✓',
};

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function renderOpenings() {
  const st = openings.load();
  const today = openings.todayKey();
  const stats = (l) => openings.lineStats(st, l.id);
  const learned = LINES.filter(l => openings.isLearned(stats(l))).length;
  const started = LINES.filter(l => openings.isStarted(stats(l))).length;
  const due = openings.dueLines(st, LINES, today).length;
  $('openings-summary').textContent =
    `Выучено ${learned} из ${LINES.length} · начато ${started} · повторить сегодня: ${due}`;

  const list = $('openings-lines');
  list.replaceChildren();
  for (const line of LINES) {
    const s = stats(line);
    const status = openings.status(s, today);
    const row = el('a', 'stats-line');
    row.href = `./openings.html?line=${encodeURIComponent(line.id)}`;
    const top = el('span', 'stats-line-top');
    top.append(el('span', 'stats-line-name', line.subtitle));
    const chip = el('span', `chip chip-${status}`,
      CHIP[status] || `${s.streak} из ${openings.LEARNED_STREAK}`);
    top.append(chip);
    row.append(top);
    if (openings.isStarted(s)) {
      const days = openings.daysBetween(s.lastPracticed, today);
      row.append(el('span', 'stats-line-meta',
        `Пройдено ${s.completed} · без ошибок ${s.clean} · ошибок ${s.mistakes} · ${daysAgo(days)}`));
      const tm = openings.topMistake(s);
      if (tm) {
        row.append(el('span', 'stats-line-meta',
          `Чаще всего ошибка: ${tm.label} (${tm.n} ${plural(tm.n, 'раз', 'раза', 'раз')})`));
      }
    } else {
      row.append(el('span', 'stats-line-meta', line.title));
    }
    list.append(row);
  }
}

function renderThreatScan() {
  const s = threat.load();
  const box = $('threat-stats');
  box.replaceChildren();
  const o = s.overall;
  if (!o.positions) {
    box.append(el('p', 'stats-summary', 'Ещё не было ни одной позиции.'));
    return;
  }
  const k = threat.mostMissed(o);
  const banner = el('div', 'most-missed');
  if (k) {
    banner.append('Чаще всего пропускаешь:', el('br'), el('b', null, threat.CATEGORIES[k]));
  } else {
    banner.textContent = 'Пока ничего не пропущено — так держать!';
  }
  box.append(banner);
  box.append(el('p', 'stats-summary',
    `Уровень ${s.difficulty} · позиций ${o.positions} · без ошибок ${o.clean} · подсказок ${o.hints}`));
  const rows = Object.entries(threat.CATEGORIES)
    .map(([key, label]) => `${label}: ${o.missed[key]}`);
  box.append(el('p', 'stats-line-meta', `Пропущено — ${rows.join(' · ')}`));
  const more = el('a', 'stats-more', 'Подробнее в «Поиске угроз» →');
  more.href = './threat-scan.html';
  box.append(more);
}

renderOpenings();
renderThreatScan();
window.addEventListener('pageshow', (e) => { if (e.persisted) { renderOpenings(); renderThreatScan(); } });
registerApp();
