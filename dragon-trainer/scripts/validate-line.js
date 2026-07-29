import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { basename, dirname, join } from 'path';
import { Chess } from 'chess.js';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Plays `moves` from `fen`, recursing into any nested `alternatives`.
// Returns { errors, count }. `path` labels the position in the tree for output.
function validateMoves(fen, moves, path, verbose) {
  const chess = new Chess(fen);
  let errors = 0;
  let count = 0;

  for (let i = 0; i < moves.length; i++) {
    const move = moves[i];
    const here = `${path}[${i}]`;

    if (move.alternatives) {
      for (let j = 0; j < move.alternatives.length; j++) {
        const sub = validateMoves(
          chess.fen(), move.alternatives[j].moves, `${here}/alt${j + 1}`, verbose
        );
        errors += sub.errors;
        count += sub.count;
      }
    }

    let result;
    try {
      result = chess.move({ from: move.from, to: move.to, promotion: 'q' });
    } catch (e) {
      console.error(`  ${here} (${move.san}): ILLEGAL — ${e.message}`);
      return { errors: errors + 1, count };
    }
    if (result.san !== move.san) {
      console.error(`  ${here}: expected "${move.san}" got "${result.san}"`);
      errors++;
    } else {
      count++;
      if (verbose) console.log(`  ${here}: OK — ${result.san}`);
    }
    if (move.player && move.player !== (result.color === 'w' ? 'white' : 'black')) {
      console.error(`  ${here}: player "${move.player}" contradicts side to move`);
      errors++;
    }
  }
  return { errors, count };
}

function validateFile(filePath, verbose) {
  const raw = JSON.parse(readFileSync(filePath, 'utf-8'));
  const moves = Array.isArray(raw) ? raw : raw.moves;
  const { errors, count } = validateMoves(new Chess().fen(), moves, 'main', verbose);
  console.log(`  ${count} move(s) verified, ${errors} error(s)`);
  return errors;
}

// Two lines that ask the user to play a different move from the same position
// would make Practice punish whatever the other line taught — this is how the
// 13.h5 / 11.Kb1 clash at move 10 was caught. Only the player's own moves count
// (the opponent's side is played for them), and only main lines: within a single
// line a variation deliberately differs from the main move at the same position.
function crossLineCheck(paths) {
  const seen = new Map();
  for (const p of paths) {
    const raw = JSON.parse(readFileSync(p, 'utf-8'));
    const moves = Array.isArray(raw) ? raw : raw.moves;
    const playerColor = (Array.isArray(raw) ? null : raw.playerColor) || 'black';
    const label = basename(p, '.json');
    const chess = new Chess();
    for (const move of moves) {
      if ((chess.turn() === 'w' ? 'white' : 'black') === playerColor) {
        const key = chess.fen().split(' ').slice(0, 4).join(' ');
        if (!seen.has(key)) seen.set(key, []);
        seen.get(key).push({ label, san: move.san });
      }
      chess.move({ from: move.from, to: move.to, promotion: 'q' });
    }
  }

  let shared = 0;
  let conflicts = 0;
  for (const [key, entries] of seen) {
    if (entries.length < 2) continue;
    shared++;
    if (new Set(entries.map(e => e.san)).size === 1) continue;
    conflicts++;
    console.error(`  CONFLICT — same position, different answers:`);
    for (const e of entries) console.error(`    ${e.label.padEnd(18)} ${e.san}`);
    console.error(`    ${key}`);
  }
  console.log(`  ${shared} position(s) reached by more than one line, ${conflicts} conflict(s)`);
  return conflicts;
}

const files = [
  join(__dirname, '..', 'data', 'dragon-main-line.json'),
  join(__dirname, '..', 'data', 'dragon-g4.json'),
  join(__dirname, '..', 'data', 'dragon-h5.json'),
  join(__dirname, '..', 'data', 'dragon-kb1.json'),
  join(__dirname, '..', 'data', 'alapin.json'),
  join(__dirname, '..', 'data', 'moscow.json'),
  join(__dirname, '..', 'data', 'closed-sicilian.json'),
  join(__dirname, '..', 'data', 'morra.json'),
  join(__dirname, '..', 'data', 'kings-indian.json'),
  join(__dirname, '..', 'data', 'italian-giuoco.json'),
];

const verbose = process.argv.includes('--verbose');

let totalErrors = 0;
for (const f of files) {
  console.log(`\nValidating ${f}...`);
  totalErrors += validateFile(f, verbose);
}

console.log('\nCross-line consistency...');
totalErrors += crossLineCheck(files);

if (totalErrors === 0) {
  console.log('\nAll lines validated successfully.');
  process.exit(0);
} else {
  console.error(`\n${totalErrors} error(s) found.`);
  process.exit(1);
}
