// Decode the diary's «Экспорт» string (parent's screen) for checking against
// ChessTempo: prints one row per day, with what he claimed, and the JSON.
//
//   node scripts/diary-decode.js <string>       or     pbpaste | node scripts/diary-decode.js
//   add --json for the JSON only.

import { decodeExport, TACTICS_GOAL, ENDGAMES_GOAL } from '../src/diary/store.js';

const args = process.argv.slice(2);
const jsonOnly = args.includes('--json');
let input = args.filter(a => a !== '--json').join('');
if (!input) {
  for await (const chunk of process.stdin) input += chunk;
}
const data = decodeExport(input.replace(/\s+/g, ''));

if (jsonOnly) {
  console.log(JSON.stringify(data, null, 2));
} else {
  console.log(`Exported ${data.exported}, ${data.days.length} days. Goals: tactics ${TACTICS_GOAL}, endgames ${ENDGAMES_GOAL}, quiz 10.\n`);
  console.log('date        tactics  endgames  quiz      status');
  for (const d of data.days) {
    const mark = (n, goal) => `${String(n).padStart(3)}${n >= goal ? ' ✓' : '  '}`;
    console.log(`${d.date}  ${mark(d.tactics, TACTICS_GOAL)}    ${mark(d.endgames, ENDGAMES_GOAL)}     ${String(d.quiz).padStart(2)}/10    ${d.status}`);
  }
}
