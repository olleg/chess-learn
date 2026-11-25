// One-off: build data/threat-scan/positions.json from the Lichess puzzle
// database (CC0, https://database.lichess.org/#puzzles).
//
//   curl -LO https://database.lichess.org/lichess_db_puzzle.csv.zst
//   zstd -dc lichess_db_puzzle.csv.zst | node scripts/build-threat-positions.js
//   # or: node scripts/build-threat-positions.js path/to/lichess_db_puzzle.csv
//
// Keep the CSV out of the repo (it is ~1 GB uncompressed).
//
// CSV columns: PuzzleId,FEN,Moves,Rating,RatingDeviation,Popularity,NbPlays,
// Themes,GameUrl,OpeningTags,DailyDate. FEN is the position *before* the
// opponent's move; Moves[0] is that move and Moves[1] the solution. The
// trainer uses the position after Moves[0] — what the solver actually sees.
//
// Selection is deterministic: same CSV in, same JSON out.
//   1. Cheap filters on every row: rating 800–1500, one of the wanted themes
//      (matched as whole tokens), and quality floors so the puzzle is a
//      well-tested one.
//   2. Rows are bucketed into 50-point rating bands; each band keeps its most
//      popular candidates.
//   3. Those candidates are analysed, and positions too tedious for a child to
//      scan are dropped (caps below, printed in the report).
//   4. Each band takes PER_BAND positions, round-robin across themes so one
//      theme does not crowd out the rest.

import { createReadStream, writeFileSync } from 'fs';
import { createInterface } from 'readline';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';
import { Chess } from 'chess.js';
import { hangingPieces, opponentForcingMoves } from '../src/threat-scan/analysis.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = join(__dirname, '..', 'data', 'threat-scan', 'positions.json');

const THEMES = ['hangingPiece', 'fork', 'pin', 'discoveredAttack', 'mateIn1'];
const MIN_RATING = 800;
const MAX_RATING = 1500;
const BAND = 50;
const PER_BAND = 36;               // 14 bands × 36 = 504: 50 sessions of 10
const CANDIDATES_PER_BAND = 400;   // kept by popularity before analysis
const MIN_POPULARITY = 85;
const MAX_RATING_DEVIATION = 90;
const MIN_PLAYS = 300;
// Tedium caps: Step 1 asks for every hanging piece, Step 2 for every check
// and capture. Beyond these the scan stops being practice and becomes a chore.
const MAX_HANGING = 5;
const MAX_FORCING = 8;

const input = process.argv[2] ? createReadStream(process.argv[2]) : process.stdin;
const rl = createInterface({ input, crlfDelay: Infinity });

const bands = new Map(); // band start → candidate rows
let header = null;
let rows = 0;
let passed = 0;

for await (const line of rl) {
  if (!header) {
    header = line.split(',');
    const want = ['PuzzleId', 'FEN', 'Moves', 'Rating', 'RatingDeviation', 'Popularity', 'NbPlays', 'Themes'];
    for (let i = 0; i < want.length; i++) {
      if (header[i] !== want[i]) throw new Error(`Unexpected CSV header: ${line}`);
    }
    continue;
  }
  rows++;
  const f = line.split(',');
  const rating = Number(f[3]);
  if (rating < MIN_RATING || rating > MAX_RATING) continue;
  if (Number(f[4]) > MAX_RATING_DEVIATION) continue;
  const popularity = Number(f[5]);
  if (popularity < MIN_POPULARITY) continue;
  const plays = Number(f[6]);
  if (plays < MIN_PLAYS) continue;
  const themes = f[7].split(' ');
  if (!themes.some(t => THEMES.includes(t))) continue;
  passed++;

  const band = Math.min(Math.floor((rating - MIN_RATING) / BAND) * BAND + MIN_RATING, MAX_RATING - BAND);
  if (!bands.has(band)) bands.set(band, []);
  const list = bands.get(band);
  list.push({ id: f[0], fen: f[1], moves: f[2], rating, popularity, plays, themes });
  // Trim occasionally rather than on every push.
  if (list.length > CANDIDATES_PER_BAND * 4) {
    list.sort(byQuality);
    list.length = CANDIDATES_PER_BAND;
  }
}

function byQuality(a, b) {
  return b.popularity - a.popularity || b.plays - a.plays || (a.id < b.id ? -1 : 1);
}

const dropped = { illegal: 0, hanging: 0, forcing: 0 };
const out = [];

for (const band of [...bands.keys()].sort((a, b) => a - b)) {
  const list = bands.get(band).sort(byQuality).slice(0, CANDIDATES_PER_BAND);
  const byTheme = new Map(THEMES.map(t => [t, []]));
  for (const row of list) {
    const pos = prepare(row);
    if (!pos) continue;
    const primary = THEMES.find(t => row.themes.includes(t));
    byTheme.get(primary).push(pos);
  }
  const picked = [];
  while (picked.length < PER_BAND && [...byTheme.values()].some(l => l.length)) {
    for (const t of THEMES) {
      const next = byTheme.get(t).shift();
      if (next && picked.length < PER_BAND) picked.push(next);
    }
  }
  out.push(...picked);
}

function prepare(row) {
  const [first, best] = row.moves.split(' ');
  const chess = new Chess(row.fen);
  try {
    chess.move(uci(first));
    new Chess(chess.fen()).move(uci(best));
  } catch {
    dropped.illegal++;
    return null;
  }
  const hanging = hangingPieces(chess);
  if (hanging.length > MAX_HANGING) { dropped.hanging++; return null; }
  const forcing = opponentForcingMoves(chess);
  if (forcing && forcing.length > MAX_FORCING) { dropped.forcing++; return null; }
  return {
    pos: { id: row.id, fen: chess.fen(), rating: row.rating, themes: row.themes, bestMove: best },
    stats: { hanging: hanging.length, forcing: forcing ? forcing.length : null },
  };
}

function uci(m) {
  return { from: m.slice(0, 2), to: m.slice(2, 4), promotion: m[4] };
}

out.sort((a, b) => a.pos.rating - b.pos.rating || (a.pos.id < b.pos.id ? -1 : 1));
writeFileSync(OUT, JSON.stringify(out.map(o => o.pos), null, 0).replace(/\},\{/g, '},\n{') + '\n');

// Report: what a reviewer needs to judge whether the set is any good.
const hist = (vals) => {
  const h = {};
  for (const v of vals) h[v] = (h[v] || 0) + 1;
  return Object.entries(h).map(([k, n]) => `${k}:${n}`).join('  ');
};
const themeCount = {};
for (const o of out) for (const t of THEMES) if (o.pos.themes.includes(t)) themeCount[t] = (themeCount[t] || 0) + 1;
console.log(`rows read            ${rows}`);
console.log(`passed cheap filters ${passed}`);
console.log(`dropped (analysis)   illegal ${dropped.illegal}, >${MAX_HANGING} hanging ${dropped.hanging}, >${MAX_FORCING} forcing ${dropped.forcing}`);
console.log(`written              ${out.length} → ${OUT}`);
console.log(`ratings              ${out[0]?.pos.rating}–${out.at(-1)?.pos.rating}`);
console.log(`per band             ${[...bands.keys()].sort((a, b) => a - b).map(b => `${b}:${out.filter(o => o.pos.rating >= b && o.pos.rating < b + BAND + (b === MAX_RATING - BAND ? 1 : 0)).length}`).join('  ')}`);
console.log(`themes (any)         ${JSON.stringify(themeCount)}`);
console.log(`hanging set size     ${hist(out.map(o => o.stats.hanging))}`);
console.log(`forcing set size     ${hist(out.map(o => o.stats.forcing ?? 'skip'))}   (skip = side to move in check, Step 2 skipped)`);
