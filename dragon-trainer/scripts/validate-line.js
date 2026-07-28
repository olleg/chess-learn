import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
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

const files = [
  join(__dirname, '..', 'data', 'dragon-main-line.json'),
  join(__dirname, '..', 'data', 'dragon-g4.json'),
  join(__dirname, '..', 'data', 'dragon-h5.json'),
  join(__dirname, '..', 'data', 'dragon-kb1.json'),
  join(__dirname, '..', 'data', 'alapin.json'),
  join(__dirname, '..', 'data', 'italian-giuoco.json'),
];

const verbose = process.argv.includes('--verbose');

let totalErrors = 0;
for (const f of files) {
  console.log(`\nValidating ${f}...`);
  totalErrors += validateFile(f, verbose);
}

if (totalErrors === 0) {
  console.log('\nAll lines validated successfully.');
  process.exit(0);
} else {
  console.error(`\n${totalErrors} error(s) found.`);
  process.exit(1);
}
