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

// `drill: true` means "make the user play this", so a variation the annotator
// rejects must not carry it. Both cases caught by hand were phrased plainly —
// `dragon-g4`'s `плохо` label and the «Мне не нравится» note closing its 22.g5
// line — so a word list is enough of a tripwire for the next one. Deliberately
// conservative: `нельзя` is absent because a drilled line legitimately explains
// why some *other* move fails, and `слабее` is listed rather than the stem
// `слаб` so that "слабость" (a weakness to play against) does not trip it.
const REJECTIONS = [
  /ошиб/i, /(?<!не)плохо/i, /не нравится/i, /неточн/i,
  /сомнительн/i, /хуже/i, /проигрыв/i, /слабее/i,
  /mistake/i, /blunder/i, /dubious/i, /inferior/i, /refuted/i, /unsound/i,
];

// Only a drilled variation's own label and the notes on its own moves are
// scanned. Nested variations are never drilled, so a rejection inside one is
// study material rather than something the user is made to play — `dragon-g4`
// has exactly that, a `плохо` label three levels down.
function drilledVariationCheck(paths) {
  let drilled = 0;
  let rejected = 0;
  let inert = 0;

  for (const p of paths) {
    const raw = JSON.parse(readFileSync(p, 'utf-8'));
    const moves = Array.isArray(raw) ? raw : raw.moves;
    const file = basename(p, '.json');

    for (let i = 0; i < moves.length; i++) {
      const alts = moves[i].alternatives || [];
      for (let j = 0; j < alts.length; j++) {
        if (alts[j].drill !== true) continue;
        drilled++;
        const prose = [alts[j].label, ...alts[j].moves.map(m => m.note)].filter(Boolean);
        for (const text of prose) {
          const hit = REJECTIONS.find(r => r.test(text));
          if (!hit) continue;
          rejected++;
          console.error(`  DRILLED BUT REJECTED — ${file} move ${i} alt${j + 1} (${alts[j].moves[0].san})`);
          console.error(`    ${hit} matched: "${text}"`);
        }
      }
    }

    inert += inertDrills(moves, file, 'main', 0);
  }

  console.log(`  ${drilled} drilled variation(s), ${rejected} rejected by the source, ${inert} inert flag(s)`);
  return rejected + inert;
}

// `startBranching` is only reached from a main-line move, so a `drill: true`
// deeper down never runs. Silent no-ops read as "this is drilled" to whoever
// edits the file next, so they are an error: move the flag up or drop it.
function inertDrills(moves, file, path, depth) {
  let n = 0;
  for (let i = 0; i < moves.length; i++) {
    const alts = moves[i].alternatives || [];
    for (let j = 0; j < alts.length; j++) {
      const here = `${path}[${i}]/alt${j + 1}`;
      if (depth > 0 && alts[j].drill === true) {
        n++;
        console.error(`  INERT DRILL FLAG — ${file} ${here} (${alts[j].moves[0].san}) is ${depth + 1} level(s) deep`);
      }
      n += inertDrills(alts[j].moves, file, here, depth + 1);
    }
  }
  return n;
}

// `morra.json`'s closing note tells the user that declining the gambit lands in
// the Alapin, a line they have already drilled. That is a claim about two main
// lines reaching one position, and an edit to either could silently falsify it.
const TRANSPOSITIONS = [
  {
    a: 'morra', aPly: 12, b: 'alapin', bPly: 12,
    claim: 'morra 6…d6 reaches the alapin position after its own 6…d6',
  },
];

function positionAfter(paths, id, ply) {
  const p = paths.find(f => basename(f, '.json') === id);
  if (!p) throw new Error(`transposition check: no data file for "${id}"`);
  const raw = JSON.parse(readFileSync(p, 'utf-8'));
  const moves = Array.isArray(raw) ? raw : raw.moves;
  if (moves.length < ply) throw new Error(`transposition check: ${id} has ${moves.length} moves, needs ${ply}`);
  const chess = new Chess();
  for (const move of moves.slice(0, ply)) {
    chess.move({ from: move.from, to: move.to, promotion: 'q' });
  }
  // First four FEN fields: placement, side to move, castling, en passant. The
  // move counters are not part of "the same position" for training purposes.
  return chess.fen().split(' ').slice(0, 4).join(' ');
}

function transpositionCheck(paths) {
  let broken = 0;
  for (const t of TRANSPOSITIONS) {
    const a = positionAfter(paths, t.a, t.aPly);
    const b = positionAfter(paths, t.b, t.bPly);
    if (a === b) continue;
    broken++;
    console.error(`  BROKEN TRANSPOSITION — ${t.claim}`);
    console.error(`    ${t.a.padEnd(18)} ${a}`);
    console.error(`    ${t.b.padEnd(18)} ${b}`);
  }
  console.log(`  ${TRANSPOSITIONS.length} declared transposition(s), ${broken} broken`);
  return broken;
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

console.log('\nDrilled variations...');
totalErrors += drilledVariationCheck(files);

console.log('\nDeclared transpositions...');
totalErrors += transpositionCheck(files);

if (totalErrors === 0) {
  console.log('\nAll lines validated successfully.');
  process.exit(0);
} else {
  console.error(`\n${totalErrors} error(s) found.`);
  process.exit(1);
}
