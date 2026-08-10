# Dragon Trainer — Architecture Reference

A client-side chess opening trainer. Twelve lines: a Sicilian repertoire for Black (four Open Sicilian Dragons plus four anti-Sicilians), a Caro-Kann as a second answer to 1.e4, a King's Indian against 1.d4, an English against 1.c4, and one Italian for White. Designed for a single user on a tablet.

## Running the project

```bash
npm install
npm run dev        # Vite dev server → http://localhost:5173
npm run build      # production build → dist/
npm run validate   # replay every move of every line through chess.js
```

## Stack

| Library | Version | Role |
|---|---|---|
| chessground | 9.2.1 | Board rendering and piece interaction |
| chess.js | 1.4.0 | Chess rules, move validation, FEN/SAN |
| Vite | 8 | Dev server and bundler |

No frameworks (no React/Vue/Svelte). No TypeScript. No backend. Vanilla JS ES modules throughout.

## File structure

```
dragon-trainer/
├── index.html                  # app shell
├── src/
│   ├── main.js                 # trainer state and all game logic
│   ├── style.css               # layout, touch polish, side-line chrome
│   └── chess/
│       └── board.js            # chessground init + setPosition wrapper
├── data/
│   ├── dragon-main-line.json   # 30 half-moves, Yugoslav Attack Dragon
│   ├── dragon-kb1.json         # 76 half-moves, 11.Kb1 main line + variations
│   ├── dragon-g4.json          # 68 half-moves, g4 Attack + variations
│   ├── dragon-h5.json          # 60 half-moves, 13.h5 line + variations
│   ├── alapin.json             # 38 half-moves, 2.c3 + variations
│   ├── moscow.json             # 22 half-moves, 3.Bb5+
│   ├── closed-sicilian.json    # 20 half-moves, 2.Nc3
│   ├── morra.json              # 12 half-moves, Smith-Morra declined
│   ├── caro-kann.json          # 28 half-moves, Classical 4…Bf5 + Advance/Panov
│   ├── kings-indian.json       # 30 half-moves, Classical KID
│   ├── english.json            # 52 half-moves, 1.c4 e5, game ending in mate
│   └── italian-giuoco.json     # 35 half-moves, Möller Attack
└── scripts/
    └── validate-line.js        # Node.js script: verifies JSON against chess.js
```

## How the trainer works

The board is oriented with the player's colour at the bottom. The opponent's moves play automatically. Two modes share one board: **Learn** steps through the line with commentary, **Practice** drills it.

**Practice flow:**
1. `resetPractice()` → 700 ms delay → `playAutoMove()`.
2. `playAutoMove` first checks whether the upcoming move has drillable variations and, if so, announces a branch. Otherwise it either plays the opponent's move or hands the board over by re-entering itself.
3. Legal destinations come from `movable.dests`, so any legal move can be attempted.
4. `handleUserMove` compares `from`/`to` against `getCurrentMove()`.
   - **Correct:** apply to chess.js, `advancePosition()`, schedule `playAutoMove` in 700 ms.
   - **Wrong:** lock board, red flash, "Wrong move — restarting…", `resetPractice()` after 1.2 s.
5. When the moves run out, `handlePracticeComplete()` fires — "Well done! Line complete!".

**State (all in `main.js`):**

```js
learn    = { chess, step, stack }          // stack = one frame per variation level
practice = { chess, moveIndex, hintLevel, runComplete,
             inAlt, altQueue, currentAltMoves, altIndex, ... }
```

chess.js is the single source of truth for position. chessground is always synced to `chess.fen()`.

## Key architectural decisions

**Wrong move = full restart.** The trainer resets to the starting position on any mistake. There is no "try again from here". This keeps the loop tight and reinforces memorisation.

**No persistence.** localStorage saving was removed when the restart-on-mistake behaviour was adopted — saving mid-run progress no longer made sense.

**Move validation via `after` callback + FEN revert.** chessground fires `after(from, to)` after the piece has already moved visually. On a wrong move we immediately call `setPosition(cg, {fen: chess.fen(), ...})` which animates the piece back. No pre-move hook is needed.

**`movable.dests` shows all legal moves, not just the correct one.** The kid can attempt any legal move; wrong ones snap back. This lets them explore without being told which piece to move (unless they ask for a hint).

**Practice drills only what should be memorised.** A variation is played in Practice only if it carries `drill: true`. Everything else — deep engine analysis, rejected tries — lives in Learn mode. Without this, restart-on-mistake would force the user through ~30 extra half-moves of computer analysis to complete a run.

The flag is honoured on the player's own moves too. Where an annotator marks the game continuation as inferior (`dragon-h5` 22…axb3, `dragon-kb1` 26…Rb4), the improvement is a *player-side* variation, and it is precisely the move worth drilling — so both get `drill: true` and Practice makes you play the better move as well as the game move. A player-side variation without the flag (a rejected try like `dragon-g4` 18…Rac8) is never drilled, so a mistake can't be trained as if it were the move.

Because of this, `playAutoMove` must run its branch check before handing the board over — it re-enters itself for the user's turn rather than enabling the board inline. Do not "optimise" that back into a direct `setPosition` call; player-side variations would silently stop being drilled.

**Learn mode navigates variations as a stack.** `learn.stack` holds one frame per nesting level; the top frame (or the main line when empty) is what Back/Next step through. Each frame rebuilds its position by replaying `basePath` from the initial position, so switching between sibling variations is just pop-and-push. The alts bar shows two groups: the siblings of the level you are in (highlighted, click to switch) and any sub-variation of the move just played (click to descend). `⋯` marks a variation that has sub-variations inside it.

**Hint button hidden by default; visible at `?admin`.** Navigate to `http://localhost:5173/?admin` to show the Hint button. Three stages: (1) blue circle on the from-square, (2) blue arrow from→to, (3) auto-play.

**`?line=<id>` opens a line directly**, so each one is bookmarkable — `?line=alapin`, `?line=dragon-h5`, and so on, using the `id` field of the data files (`dragon`, `dragon-kb1`, `dragon-g4`, `dragon-h5`, `alapin`, `italian`). Matching is case-insensitive; an unknown id logs a warning and falls back to the first line. Changing the dropdown rewrites the URL with `replaceState`, so the address bar is always shareable without filling the back button, and other params such as `?admin` are preserved. The line must be resolved before `initBoard` is called, since board orientation comes from its `playerColor`.

**chessground FEN note.** `cg.set({fen: chess.fen()})` works correctly — chessground stops parsing at the first space in the FEN string, so the full chess.js FEN can be passed directly.

## Opening data

One JSON file per line, listed in `LINES` in `main.js` (that array's order is the dropdown order). Each file is `{ id, title, subtitle, playerColor, moves }`.

Each move entry: `{ moveIndex, player, from, to, san }`. `san` strings are authoritative — they were verified against chess.js. `from`/`to` coordinates are derived from them.

Optional per-move fields:

| Field | Meaning |
|---|---|
| `note` | Prose shown in the note bar once the move has been played |
| `glyph` | `!`, `!?`, `!!`, `↑` … appended to the SAN in the move list and variation text |
| `alternatives` | Variations that **replace** this move — see below |

**Variations.** `alternatives` is an array of `{ label?, drill?, moves }`. Each `moves` entry has the same shape as a main-line move minus `moveIndex`, so variations nest to any depth (`dragon-g4.json` goes three deep).

- `label` — attribution or prose from the source (`"(Стец)"`, `"плохо"`).
- `drill: true` — practise this variation. Anything without the flag is Learn-mode study material only.

Run `npm run validate` any time after editing the JSON. It replays every variation at every depth through chess.js; `--verbose` lists each move. 850 moves across the twelve files as of the last import (30 / 115 / 207 / 106 / 134 / 30 / 26 / 27 / 46 / 42 / 52 / 35, in dropdown order).

It then runs a **cross-line consistency check**: if two lines ask the user to play a different move from the same position, Practice would punish whatever the other line taught, so that is a hard error. Only the player's own moves are compared (the opponent's side is played for them, so the Sicilians answering 1.e4 with `…c5` do not clash with the Italian's `…e5`, which the computer plays), and only main lines — within one line a variation deliberately differs from the main move at the same position. This is the check that caught the 13.h5 / 11.Kb1 clash at move 10; it now runs automatically rather than living in a scratch script.

The one exception is a **declared divergence**, listed in `DIVERGENCES`: a position where two lines answer differently because they are different *defences* rather than two takes on the same one. There is one entry — the Sicilians answer 1.e4 with `…c5`, `caro-kann.json` with `…c6`. Each declaration names the full set of answers it permits, so an answer nobody declared is still a hard error (adding a French later fails until someone writes down that a third answer to 1.e4 is intended), and a declaration whose position no longer diverges is reported **stale**, because an exemption covering nothing is a hole in the check that nobody would notice.

If any file fails to replay, the cross-file checks are skipped rather than run on positions that cannot be trusted — they used to crash with a stack trace on top of the clean error.

Then two checks over the `drill` flag, both hard errors:

- **Drilled but rejected.** Every top-level `drill: true` variation has its `label` and the notes on its own moves matched against `REJECTIONS`, a word list in the script. Both cases previously caught by hand trip it — `dragon-g4`'s `плохо` label and the «Мне не нравится» note closing its 22.g5 line. It reads only the variation's *own* prose: nested variations are never drilled, so a rejection inside one is study material (`dragon-g4` has exactly that three levels down). The list is deliberately conservative — `нельзя` is absent because a drilled line legitimately explains why some *other* move fails, `слабее` is listed rather than the stem `слаб` so "слабость" does not trip it, and `плохо` carries a negative lookbehind so «неплохо» reads as the praise it is.
- **Inert drill flag.** A `drill: true` below the top level never reaches `startBranching`, so it silently does nothing while reading as "this is drilled" to whoever edits next. Move it up or drop it.

Last, **declared transpositions** in `TRANSPOSITIONS`: two main lines asserted to reach one position, compared on the first four FEN fields. There is one entry, the `morra` → `alapin` claim below.

All four checks were verified to fire by breaking the data deliberately, not just to pass on it.

En passant and promotion need no special handling: moves are stored as `from`/`to` and replayed with `chess.move({from, to, promotion: 'q'})`, which resolves both, and the board is re-set from `chess.fen()` after every move so a pawn captured en passant disappears correctly. `alapin.json` contains an en passant capture in a sub-variation, and `dragon-h5`'s closing note a promotion.

## Three kinds of line

**Annotated games** (`dragon-*.json`, `alapin.json`, `italian-giuoco.json`) come from PDF game scores with the coach's Russian commentary. The commentary is the point — it is why the moves are understood rather than memorised.

**Theory lines** (`moscow.json`, `closed-sicilian.json`, `morra.json`, `caro-kann.json`, `kings-indian.json`) were authored to fill repertoire holes: 1.d4 had no answer at all, and `3.Bb5+` / `2.Nc3` / the Smith-Morra are common replies the Dragon lines never reach. Every move is standard main-line theory verified through chess.js, but there is no game behind them and no coach's commentary — their notes are explanatory and written in English, which also keeps them visually distinct from the sourced Russian ones. Two consequences worth knowing:

- They are short on purpose (6–15 of the player's moves). Without a game to follow there is no natural end, so they stop where the setup is complete and the plan is stated in a closing note.
- The *choice* of line is a judgement call, not a fact. If the coach teaches a different anti-Sicilian, replace them rather than adding alongside — two answers to one position is exactly what the cross-line check forbids, unless the two are different defences and the divergence is declared.

`caro-kann.json` is the one line that is not filling a hole: it is a **second, complete answer to 1.e4** alongside the Sicilian, added on request. Worth being explicit that this is a repertoire decision, not just another file — over the board only one of `…c5` and `…c6` gets played, so the two lines are alternatives to choose between rather than a syllabus to learn end to end. It is the reason `DIVERGENCES` exists. The main line is the Classical `4…Bf5` (14 Black moves, ending castled with the plan stated), and White's two serious tries at move 3 are drilled branches: the Advance `3.e5` and the Panov `3.exd5 cxd5 4.c4`, with the quieter Exchange `4.Bd3` nested inside the Panov as Learn-only material. `3.Nd2` needs no branch — it transposes after `…dxe4 Nxe4`.

**A bare game score** — `english.json` so far — is the third kind, and the one to be careful with. It arrived as a plain move list with no commentary at all: a complete game, 1.c4 e5 to `26…Bf5#`, Black mating. The moves are therefore *what was played*, not what theory recommends, and the notes are written here rather than sourced, so they are in English like the theory lines. Two things follow that do not apply to the other kinds:

- **Black's attack works because White let it.** A won game is not a repertoire. The line is worth drilling for the attacking pattern — …f5, …Qe8-h5, the …Rf6-h6 lift, the …g5-g4 lever, the sacrifice on f2 — not as a claim that 1.c4 e5 forces mate. The closing note says as much.
- **The finish really is forced**, which is worth knowing before trusting any such claim: from `22…Qh2+` White has exactly one legal reply at every turn until mate (`Kf1`, `Kxf2`, `Ke3`, `Ke4`). That was checked by enumeration, not assumed from the fact that the game ended there.

At 26 Black moves it is the second-longest line after `dragon-kb1`, but unlike the truncated games it ends on checkmate, which is its own reward under restart-on-mistake. Check markers again come from chess.js: the source score omitted five (`13.Nxf6+`, `22…Qh2+`, `23…Rxf2+`, `24…Rf6+`, `25…Qh6+`).

`morra.json` deliberately transposes: after `1.e4 c5 2.d4 cxd4 3.c3 Nf6 4.e5 Nd5 5.Nf3 Nc6 6.cxd4 d6` the position is identical to `alapin.json` after its own move 6, so declining the gambit lands in a line already drilled. The harness asserts the two FENs match, so the claim in the closing note cannot silently rot.

## Editorial decisions on the imported games

The three annotated Dragons and the Alapin were transcribed from PDF game scores. Where the source and a usable trainer disagreed, these calls were made — revisit them before re-importing:

**Move orders were normalised so the lines don't contradict each other.** `dragon-h5` and `dragon-kb1` reach an identical position after 10.O-O-O. The source played 10…Ne5 in one and 10…Qa5 in the other — and the h5 notes explicitly warn against 10…Qa5. `dragon-kb1` was therefore reordered to 10…Ne5 11.Kb1 Qa5 12.Bb3 Rfc8, a transposition verified to reach the same FEN by move 13. Both lines now train the same reply. **If you add another Dragon, check this first** — two lines demanding different moves from one position means Practice punishes the user for what the other line taught.

A different opening reaching the same position as another line is *not* the same problem: `alapin.json` and `italian-giuoco.json` differ at move 1 (1…c5 vs 1…e5), which is fine — the user picks the line from the dropdown, and lines are never matched against each other at runtime. Only a same-opening clash in a position a learner could confuse matters. Note the Italian needs no declaration for this while the Caro-Kann does: in the Italian the player is White, so its `1…e5` is played *for* them and never compared, whereas `…c6` is the player's own move sitting in the same position as the Sicilians' `…c5`.

**Check markers come from chess.js, not the PDF.** The sources omit most of them; 16 moves across the three Dragons gained a `+` or `#`. Several are discovered checks (an opening c-file behind Rc8, the long diagonal behind Bg7) — exactly the tactical point, so they are worth showing.

**`alapin.json` stops at 25…Rad8.** The game runs to move 62; past the liquidation it is rook-versus-two-bishops technique, including a long stretch of White shuffling bishops. The remaining 37 moves are preserved verbatim in the closing note.

**`dragon-h5` stops at 30…gxh5.** The game runs to move 46, but everything past 30 is rook-endgame technique rather than opening knowledge, and 46 Black moves under restart-on-mistake is punishing. The remaining moves are preserved verbatim in the closing note.

**`dragon-kb1` ends on 38…Nb3, which was not played.** The game was agreed drawn at 38.Kb1; the annotator notes 38…Nb3 would have given winning chances. It is appended so the run ends on a Black move, and the note says plainly that the game was drawn there.

**A drilled variation must be one the annotator endorses.** `drill: true` means "make the user play this", so a side line the source rejects must not carry it. Two were caught this way after the fact:

- `dragon-g4` `22.g5 Bxd4 23.Bxd4 Rxc2` ends on the author's own *«мне не нравится»* — he disliked the resulting position, and preferred the nested `22…Rc3!?`. Undrilled.
- `dragon-kb1` `16.g4 Rc8 17.e5` is labelled *«Очень сильное продолжение»* — very strong **for White** — and the line simply stops, with no answer for Black. You cannot drill an answer the source does not give. Undrilled.

Note the asymmetry with the rule above: a *main-line* move the annotator criticises stays (it is what was played, marked `?!`, with the improvement drilled beside it), but a *variation* the annotator criticises should not be drilled at all — there is no reason to rehearse a line nobody recommends. The harness enforces this — see the drilled-but-rejected check above.

Nested variations are never drilled regardless of the flag: `startBranching` is only reached from a main-line move, so a `drill: true` deeper down is silently inert. Keep the flag at the top level; `npm run validate` errors if you don't.

**`alapin.json` follows the correct move, not the game.** At move 14 the source marks `14…Rd8` *«правильно!»*, i.e. the game's `14…Bb7` was a mistake. The main line therefore plays `Rd8` and runs to `19…Rb8`; the whole game continuation — including the `19…Bf3!` zwischenzug and the endgame note — is kept as an undrilled side line labelled *«ход партии — ошибка»*. Nothing transcribed was lost, but nothing wrong is rehearsed either.

This is a *different* call from the one below, and the difference is how the source words it: `неточно!` ("inaccurate") leaves the move in the main line with the improvement drilled beside it, whereas `правильно!` on the alternative says outright that the game move was wrong, so the alternative becomes the main line. Reading the annotator's wording is the whole job here.

Demoting `14…Bb7` left the line with no drilled variation at all — the only annotated line where Practice never branched. The two **White** deviations now carry `drill: true`: `14.Qe4` (9 Black moves, ends `=`) and `15.Bg5` (4 Black moves). Black's answer to a White deviation is exactly what wants memorising, and neither is a line the annotator rejects, so both are fair game where `14…Bb7` is not. Neither has a `label` — the source gave none, and inventing prose for one would put words in the annotator's mouth; `sideLineIntro()` builds the banner from SAN, so an unlabelled branch still announces itself as "14.Qe4 instead of 14.Re1".

A note on reading the source here, since the bracket nesting is easy to misread. The PDF shows `[14… Rd8 — правильно! 15. Ng5]`, then `[15… Qxe5 16.Bxh7+ Kf8 …]` below it, then the game's `15.Ng5 Bxg5`. That second bracket is the **continuation of the `Rd8` line**, not an alternative to the game's `15…Bxg5`: after `14…Bb7 15.Ng5 Qxe5 16.Bxh7+`, the move `Kf8` is *illegal* — the rook still occupies f8. It is only playable because `Rd8` vacated the square. `15.Ng5` appearing in both places is just White's plan being the same either way; what differs is Black's answer to it (`15…Qxe5` after `Rd8`, `15…Bxg5` in the game).

**Inferior game moves stay in the main line.** They are marked `?!` with a note, and the annotator's improvement is a drilled side line — `dragon-h5` 22…axb3 and `dragon-kb1` 26…Rb4. (`alapin` 14…Bb7 is *not* an example: `правильно!` on its alternative made that one an outright error, so it was demoted out of the main line per the rule above.) Promoting the improvement instead is not possible: those variations are 3- to 11-ply fragments that never rejoin the game, so promoting them would truncate 20+ moves of annotated play.

**Only the author's own commentary becomes a `note`.** The generated English diagram captions in the PDFs ("zwischenzug wins the exchange") are not the annotator's words and are left out; a move the source marks with `!` gets a `glyph` instead.

## Hard rules

- **No new frameworks** — vanilla JS, vanilla CSS, ES modules only.
- **No backend** — everything runs client-side.
- **No TypeScript migration** — plain JS is sufficient.
- **No telemetry** — this is a private tool.
- **No big refactors without discussion** — the architecture is intentional; propose changes in a comment here before touching structure.
- **Code in English** — UI text is also English.
- **Never commit `node_modules/` or `dist/`.**

## Future work (do not start without explicit ask)

- White-side variations after move 7 (Be2 classical, Bc4 Yugoslav alternative).
- Training as White against the Dragon.
- A library of multiple games / lines on a start screen.
- Spaced-repetition scheduling based on mistake history.
- PGN import — paste a PGN, get a trainer for that line.
