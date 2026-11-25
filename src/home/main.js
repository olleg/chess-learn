// Home page: pick a trainer. Each card shows a line of progress read from the
// trainers' own localStorage, so there is nothing to keep in sync here.

import '../shared/base.css';
import './home.css';
import { LINES } from '../openings/lines.js';
import * as threatStore from '../threat-scan/store.js';
import { plural } from '../shared/ru.js';
import { registerApp } from '../shared/pwa.js';

const $ = (id) => document.getElementById(id);

function showHint(id, text) {
  $(id).textContent = text || '';
  $(id).hidden = !text;
}

function renderOpenings() {
  const n = LINES.length;
  $('openings-line').textContent =
    `${n} ${plural(n, 'линия', 'линии', 'линий')}: Сицилианская, Каро-Канн, Староиндийская…`;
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

renderOpenings();
renderThreatScan();
// Coming back to the page via the back button can restore it from the
// bfcache without re-running this module; refresh the progress lines then.
window.addEventListener('pageshow', (e) => { if (e.persisted) { renderOpenings(); renderThreatScan(); } });
registerApp();
