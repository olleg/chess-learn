# Chess Trainer (chess-learn) — Architecture Reference

A client-side chess trainer with six pages: a **home page** (`index.html`) to pick a trainer, the **diary** of the daily task (`diary.html`), the **opening trainer** (`openings.html`), the coach's quiz **«Вопрос тренера»** (`quiz.html`, see its own section below), the **Threat Scan** board-awareness trainer (`threat-scan.html`, see its own section below), and a combined **stats page** (`stats.html`). The opening trainer offers ten lines: for Black, the coach's three Dragons, Alapin and two Closed Sicilians, and an English against 1.c4; for White, the coach's Chekhover (1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Qxd4) and two King's Indian Attack lines against the French («Староиндийское начало», the coach's name for it). Seven more are archived — see **Archived lines** below. Designed for a single user on a tablet.

## Running the project

```bash
npm install
npm run dev        # Vite dev server → http://localhost:5173
npm run build      # production build → dist/
npm run validate   # replay every move of every line through chess.js
npm test           # unit tests: Threat Scan analysis, opening progress, the quiz, the diary (node:test)
```

## Stack

| Library | Version | Role |
|---|---|---|
| chessground | 9.2.1 | Board rendering and piece interaction |
| chess.js | 1.4.0 | Chess rules, move validation, FEN/SAN |
| Vite | 8 | Dev server and bundler |

No frameworks (no React/Vue/Svelte). No TypeScript. No backend. Vanilla JS ES modules throughout.

## File structure

The app lives at the repo root and deploys to `https://olleg.github.io/chess-learn/` (Vite `base` comes from `VITE_BASE`, set to `/chess-learn/` in the workflow). It used to live in `dragon-trainer/` at `/chess-learn/dragon-trainer/`; `public/dragon-trainer/index.html` redirects that old address to `openings.html` (what it used to show), keeping `?line=` and `?admin`, so old bookmarks keep working.

```
chess-learn/
├── index.html                  # home page: pick a trainer
├── openings.html               # opening trainer shell
├── stats.html                  # combined stats page
├── quiz.html                   # «Вопрос тренера» shell
├── diary.html                  # «Дневник»: daily task, streak, medals, parent's screen
├── threat-scan.html            # Threat Scan shell (second Vite entry), PWA head tags
├── public/
│   ├── manifest.webmanifest    # PWA manifest for the whole app
│   ├── icons/                  # icon.svg + icon-maskable.svg sources, rendered PNGs
│   └── dragon-trainer/index.html   # redirect from the old URL
├── src/
│   ├── shared/
│   │   ├── board.js            # chessground init + setPosition wrapper
│   │   ├── base.css            # reset, page frame, header, buttons, board, note bar, phone fixes
│   │   ├── pwa.js              # service-worker registration + storage.persist, every page
│   │   ├── sw.js               # service-worker TEMPLATE, filled in at build time
│   │   └── ru.js               # Russian plural and «вчера / 3 дня назад» helpers
│   ├── home/
│   │   ├── main.js             # home page: progress line per trainer
│   │   └── home.css
│   ├── stats/
│   │   ├── main.js             # stats page: every line + Threat Scan summary
│   │   └── stats.css
│   ├── openings/
│   │   ├── lines.js            # the ten offered lines, grouped for the picker
│   │   ├── store.js            # progress: clean streaks, «выучено», what is due
│   │   ├── main.js             # opening trainer state and all game logic
│   │   └── openings.css        # layout, touch polish, side-line chrome
│   ├── quiz/
│   │   ├── items.js            # pure: one question per drilled player move, keyed by FEN
│   │   ├── store.js            # Leitner boxes per position, the day's count
│   │   ├── main.js             # quiz UI
│   │   └── quiz.css
│   ├── diary/
│   │   ├── store.js            # pure: day complete, streak + freezes, medals, prize, PIN, export
│   │   ├── main.js             # the child's view and the parent's (export, approvals), behind the PIN
│   │   └── diary.css
│   └── threat-scan/
│       ├── analysis.js         # pure chess logic: hanging, forcing moves, SEE, blunder check
│       ├── store.js            # localStorage: settings, difficulty, seen ids, stats
│       ├── main.js             # Threat Scan UI and step flow
│       └── threat-scan.css
├── test/
│   ├── threat-scan.test.js     # unit tests for threat-scan/analysis.js
│   ├── openings-store.test.js  # unit tests for openings/store.js
│   ├── quiz.test.js            # quiz positions from the real lines + scheduling
│   └── diary-store.test.js     # unit tests for diary/store.js
├── data/
│   ├── openings/
│   │   ├── dragon-kb1.json         # 76 half-moves, 11.Kb1 main line + variations
│   │   ├── dragon-g4.json          # 68 half-moves, g4 Attack + variations
│   │   ├── dragon-h5.json          # 60 half-moves, 13.h5 line + variations
│   │   ├── alapin.json             # 38 half-moves, 2.c3 + variations
│   │   ├── closed-g2-qd2.json      # 92 half-moves, Closed Sicilian 7.Qd2, game ending in mate
│   │   ├── closed-g2-f4.json       # 20 half-moves, Closed Sicilian 7.f4, up to move 10
│   │   ├── english.json            # 52 half-moves, 1.c4 e5, game ending in mate
│   │   ├── chekhover.json          # 44 half-moves, for White: Sicilian 4.Qxd4 + 9 drilled tries
│   │   ├── kia-french.json         # 57 half-moves, for White: KIA vs 1…e6, to move 29 + game as Learn-only
│   │   ├── kia-french-c5.json      # 71 half-moves, for White: KIA vs 1…e6 2…c5, from the coach's video
│   │   └── archive/                # not offered in the app, still validated
│   │       ├── dragon-main-line.json   # 30 half-moves, Yugoslav Attack Dragon
│   │       ├── italian-giuoco.json     # 35 half-moves, Möller Attack (for White)
│   │       ├── moscow.json             # 22 half-moves, 3.Bb5+
│   │       ├── closed-sicilian.json    # 20 half-moves, 2.Nc3
│   │       ├── morra.json              # 12 half-moves, Smith-Morra declined
│   │       ├── caro-kann.json          # 28 half-moves, Classical 4…Bf5 + Advance/Panov
│   │       └── kings-indian.json       # 30 half-moves, Classical KID
│   └── threat-scan/
│       └── positions.json      # 504 Lichess puzzle positions (generated)
└── scripts/
    ├── validate-openings.js    # verifies every opening line against chess.js
    ├── diary-decode.js         # decodes the diary's export string for checking on ChessTempo
    └── build-threat-positions.js   # one-off: Lichess puzzle CSV → positions JSON
```

## How the trainer works

The board is oriented with the player's colour at the bottom. The opponent's moves play automatically. Two modes share one board: **Learn** («Изучение») steps through the line with commentary, **Practice** («Тренировка») drills it.

**Practice flow:**
1. `resetPractice()` → 700 ms delay → `playAutoMove()`.
2. `playAutoMove` first checks whether the upcoming move has drillable variations and, if so, announces a branch. Otherwise it either plays the opponent's move or hands the board over by re-entering itself.
3. Legal destinations come from `movable.dests`, so any legal move can be attempted.
4. `handleUserMove` compares `from`/`to` against `getCurrentMove()`.
   - **Correct:** apply to chess.js, `advancePosition()`, schedule `playAutoMove` in 700 ms.
   - **Wrong:** lock board, red flash, a green arrow on the right move with its note, status «Неверно. Правильный ход: 12…Rfc8». Nothing restarts by itself: he picks «Повторить с хода N» (`resetPractice(fromTurn)`) or «Заново» (`resetPractice(0)`).
5. When the moves run out, `handlePracticeComplete()` fires — «Молодец! Линия пройдена!».

**State (all in `src/openings/main.js`):**

```js
learn    = { chess, step, stack }          // stack = one frame per variation level
practice = { chess, moveIndex, hintLevel, runComplete,
             inAlt, altQueue, currentAltMoves, altIndex, ... }
```

chess.js is the single source of truth for position. chessground is always synced to `chess.fen()`.

## Key architectural decisions

**Wrong move = no completion; the retry is short.** Until December 2026 any mistake restarted the line from move 1 after 1.2 s, without saying what the right move was. With runs of 46–65 moves that meant the late moves were rarely rehearsed and a mistake taught nothing, so now a mistake shows the right move (arrow + the coach's note) and offers two ways on:

- **«Повторить с хода N»** replays the run silently (`fastForward`, which goes through the same branching rules as `playAutoMove`, side-line rewinds included) to `RETRY_BACK` (2) of his moves before the mistake, so he plays into the tricky spot again. It never goes back past the last rewind from a side line (`practice.segStart`): a mistake on the main line just after a side line retries from the main line, not from inside the side line that came before. When there is nothing to go back to, the button is hidden.
- **«Заново»** — the whole line from the start.

A retried run is **partial** (`practice.partial`): reaching its end says «Отрывок пройден! Теперь — вся линия с начала» and records nothing. Only a run from move 1 to the end counts as a completion, so a completion is still a mistake-free run of the whole line, and the progress rules below hold unchanged.

**Progress persists, mid-run state does not.** Saving a run in progress was dropped when restart-on-mistake was adopted, and still is. What *is* saved (since November 2026, on request) is each line's history — see **Opening progress** below.

**Move validation via `after` callback + FEN revert.** chessground fires `after(from, to)` after the piece has already moved visually. On a wrong move we immediately call `setPosition(cg, {fen: chess.fen(), ...})` which animates the piece back. No pre-move hook is needed.

**`movable.dests` shows all legal moves, not just the correct one.** The kid can attempt any legal move; wrong ones snap back. This lets them explore without being told which piece to move (unless they ask for a hint).

**Practice drills only what should be memorised.** A variation is played in Practice only if it carries `drill: true`. Everything else — deep engine analysis, rejected tries — lives in Learn mode. Without this, restart-on-mistake would force the user through ~30 extra half-moves of computer analysis to complete a run.

The flag is honoured on the player's own moves too. Where an annotator marks the game continuation as inferior (`dragon-h5` 22…axb3, `dragon-kb1` 26…Rb4), the improvement is a *player-side* variation, and it is precisely the move worth drilling — so both get `drill: true` and Practice makes you play the better move as well as the game move. A player-side variation without the flag (a rejected try like `dragon-g4` 18…Rac8) is never drilled, so a mistake can't be trained as if it were the move.

Because of this, `playAutoMove` must run its branch check before handing the board over — it re-enters itself for the user's turn rather than enabling the board inline. Do not "optimise" that back into a direct `setPosition` call; player-side variations would silently stop being drilled.

**Learn mode navigates variations as a stack.** `learn.stack` holds one frame per nesting level; the top frame (or the main line when empty) is what Back/Next step through. Each frame rebuilds its position by replaying `basePath` from the initial position, so switching between sibling variations is just pop-and-push. The alts bar shows two groups: the siblings of the level you are in (highlighted, click to switch) and any sub-variation of the move just played (click to descend). `⋯` marks a variation that has sub-variations inside it.

**Hint button hidden by default; visible at `?admin`.** Navigate to `http://localhost:5173/openings.html?admin` to show the Hint button. Three stages: (1) blue circle on the from-square, (2) blue arrow from→to, (3) auto-play.

**Picking a line.** `openings.html` without `?line=` is the **picker**: the lines grouped by the opponent's first move (Против 1.e4 / 1.d4 / 1.c4, За белых), defined once as `GROUPS` in `src/openings/lines.js`. Each entry is a plain link to `openings.html?line=<id>` (the `id` field of the data file), so every line is bookmarkable and both the browser's back button and the header's «← Дебюты» return to the list — there is no in-page line switcher any more (it was a dropdown). The bare `?admin` flag is carried across those links. Matching is case-insensitive; an unknown id logs a warning and shows the picker. The line is resolved before `initBoard` is called, since board orientation comes from its `playerColor`. In the trainer the line's name sits above a full-width Изучение / Тренировка switch.

**chessground FEN note.** `cg.set({fen: chess.fen()})` works correctly — chessground stops parsing at the first space in the FEN string, so the full chess.js FEN can be passed directly.

## Opening progress

Each line's history is kept in localStorage under `openings.v1` (`src/openings/store.js`; pure functions with the date passed in, tested in `test/openings-store.test.js`). Learn mode records nothing; Practice records every mistake, hint and completion.

Restart-on-mistake shapes the definitions: a completed run is *always* mistake-free, since after a mistake only a run from move 1 counts (the shorter retry is partial — see above). So:

- A **practice session** runs from entering Practice (or the end of the previous completion) until the line is completed, across the restarts and partial retries mistakes cause. «Заново» mid-run continues it — otherwise a restart would wipe the mistakes.
- A completion is **clean** when the session had no mistake and no hint. Hints count because the third stage plays the move for you.
- **«Выучено»** = `LEARNED_STREAK` (3) clean completions in a row. A mistake resets the streak at once.
- **Due for review**: `INTERVALS` by clean streak — 0, 1, 2, 4, 7, then 14 days after the last practice. A streak of 0 (recent mistakes) is due straight away. Lines never practised are «новая», not due. This is deliberately a simple schedule, not a full spaced-repetition algorithm.
- Mistakes are counted **per move** (`mistakesAt`, keyed by main-line ply or side-line position, with a readable label such as «12…Rfc8» or «4…Nxe4 (ответвление)»), so the trainer can say where the line keeps slipping.

Where it shows: a chip on every picker entry (новая / N из 3 / повторить / выучено ✓), a «Повторить сегодня» group at the top of the picker (most overdue first), a progress strip under the move list (completions and how many were clean, the clean streak, total mistakes, when last practised, the most-missed move), a completion message with the streak, the home card («Выучено N из 10», plus the first due line or the next new one), and every line on the stats page.

Verified end to end by playing Morra — whose drilled 4.cxd4 Nxe4 branch is part of the run — once cleanly and once with a mistake on move 1.

## Opening data

One JSON file per line, listed in `LINES` in `src/openings/lines.js` (grouped as `GROUPS`; that order is the picker's order). Each file is `{ id, title, subtitle, playerColor, notesBy?, moves }`.

Each move entry: `{ moveIndex, player, from, to, san }`. `san` strings are authoritative — they were verified against chess.js. `from`/`to` coordinates are derived from them.

Optional per-move fields:

| Field | Meaning |
|---|---|
| `note` | Prose shown in the note bar once the move has been played |
| `noteBy` | Who wrote the note: `coach` or `editor` — overrides the file's `notesBy` (see below) |
| `glyph` | `!`, `!?`, `!!`, `↑` … appended to the SAN in the move list and variation text |
| `alternatives` | Variations that **replace** this move — see below |

**Variations.** `alternatives` is an array of `{ label?, drill?, moves }`. Each `moves` entry has the same shape as a main-line move minus `moveIndex`, so variations nest to any depth (`dragon-g4.json` goes three deep).

- `label` — attribution or prose from the source (`"(Стец)"`, `"плохо"`).
- `labelBy` — who wrote the label, as `noteBy`.
- `drill: true` — practise this variation. Anything without the flag is Learn-mode study material only.

**Whose words a note is.** Notes and labels come from two hands: the **coach** — the source game's own commentary, the default — and the **editor**, i.e. explanations written for the trainer. The opening trainer tags editor notes «пояснение» and styles them blue-grey and upright, against the coach's warm yellow italic (editor labels in the alts bar are likewise upright and blue-grey). It used to be the language that told them apart (coach Russian, editor English); since everything became Russian the marking has to be explicit.

- A file whose notes are all editorial sets `"notesBy": "editor"` once at the top: the five theory lines and `english.json`.
- Inside the coach's annotated games, individual editorial notes carry `"noteBy": "editor"` (and labels `"labelBy": "editor"`): the Alapin's 14…Rd8, 19…Rb8 and closing notes and its «ход партии — ошибка» label; the dragon-h5 closing note; dragon-kb1's reorder note on 10…Ne5 and the drawn-game note on 38…Nb3.
- Judgement calls, in case the source says otherwise: dragon-h5's «Ход партии. Сильнее было 22…Nxf4!» and its bare «…f6» are treated as the **coach's** (they transcribe the annotator's marks, like dragon-kb1's «Неточно! Сильнее 26…Nh5»), while the Alapin's «"Правильно!" В партии было 14…Bb7 — ошибка» is **editorial** — our sentence quoting the coach's word.

`npm run validate` rejects a misspelt source value and a `noteBy`/`labelBy` left behind without its note or label, since either would silently show one voice as the other.

Run `npm run validate` any time after editing the JSON. It replays every variation at every depth through chess.js; `--verbose` lists each move. It reads every `.json` in `data/openings/` and in `data/openings/archive/`: 850 moves across the twelve files as of the last import. Replay, note-source, drill and transposition checks cover the archive too, so an archived line can be restored as it is; the cross-line check below covers only the offered lines, since an archived one cannot contradict what is taught.

It then runs a **cross-line consistency check**: if two lines ask the user to play a different move from the same position, Practice would punish whatever the other line taught, so that is a hard error. Only the player's own moves are compared (the opponent's side is played for them, so the Sicilians answering 1.e4 with `…c5` do not clash with the Italian's `…e5`, which the computer plays), and only main lines — within one line a variation deliberately differs from the main move at the same position. This is the check that caught the 13.h5 / 11.Kb1 clash at move 10; it now runs automatically rather than living in a scratch script.

The one exception is a **declared divergence**, listed in `DIVERGENCES`: a position where two lines answer differently because they are different *defences* rather than two takes on the same one. The list is empty while the Caro-Kann is archived; its entry (the Sicilians answer 1.e4 with `…c5`, `caro-kann.json` with `…c6`) is kept in a comment beside `DIVERGENCES` and must go back when the line does. Each declaration names the full set of answers it permits, so an answer nobody declared is still a hard error (adding a French later fails until someone writes down that a third answer to 1.e4 is intended), and a declaration whose position no longer diverges is reported **stale**, because an exemption covering nothing is a hole in the check that nobody would notice.

If any file fails to replay, the cross-file checks are skipped rather than run on positions that cannot be trusted — they used to crash with a stack trace on top of the clean error.

Then two checks over the `drill` flag, both hard errors:

- **Drilled but rejected.** Every top-level `drill: true` variation has its `label` and the notes on its own moves matched against `REJECTIONS`, a word list in the script. Both cases previously caught by hand trip it — `dragon-g4`'s `плохо` label and the «Мне не нравится» note closing its 22.g5 line. It reads only the variation's *own* prose: nested variations are never drilled, so a rejection inside one is study material (`dragon-g4` has exactly that three levels down). The list is deliberately conservative — `нельзя` is absent because a drilled line legitimately explains why some *other* move fails, `слабее` is listed rather than the stem `слаб` so "слабость" does not trip it, and `плохо` carries a negative lookbehind so «неплохо» reads as the praise it is, and a lookahead so only the bare word matches — `chekhover`'s «Хороший конь против плохого слона!» is about the opponent's bishop.
- **Inert drill flag.** A `drill: true` below the top level never reaches `startBranching`, so it silently does nothing while reading as "this is drilled" to whoever edits next. Move it up or drop it.

Last, **declared transpositions** in `TRANSPOSITIONS`: two main lines asserted to reach one position, compared on the first four FEN fields. There is one entry, the `morra` → `alapin` claim below (it still runs, with `morra` archived).

All four checks were verified to fire by breaking the data deliberately, not just to pass on it; so was the note-source check.

En passant and promotion need no special handling: moves are stored as `from`/`to` and replayed with `chess.move({from, to, promotion: 'q'})`, which resolves both, and the board is re-set from `chess.fen()` after every move so a pawn captured en passant disappears correctly. `alapin.json` contains an en passant capture in a sub-variation, and `dragon-h5`'s closing note a promotion.

## Archived lines

In November 2026 the coach asked that Aleksei study **only the lines he gave**. Those are the annotated games — `dragon-kb1`, `dragon-g4`, `dragon-h5`, `alapin`, the two Closed Sicilians, the Chekhover and the two King's Indian Attack lines added after the request — and they are what the picker offers, plus `english.json` (a game score the user supplied; its notes are editorial). Everything else moved to `data/openings/archive/`, out of `lines.js` but not deleted:

- the five theory lines written for the trainer — `moscow`, `closed-sicilian`, `morra`, `caro-kann`, `kings-indian`;
- `dragon-main-line` and `italian-giuoco`, the first two lines (May 2026). Neither has a single note and the history does not say where the moves came from, so they were archived as of unknown source. (This file used to count the Italian among the coach's annotated games; with no commentary in it, that was not supported.)

Saved progress for archived lines stays in localStorage, unused; `?line=<archived id>` falls back to the picker. To restore a line: move its file back up, import it in `lines.js` and add it to a group — and for the Caro-Kann, restore its `DIVERGENCES` entry. The sections below still describe the archived lines, since they would come back as they are.

## Three kinds of line

**Annotated games** (`dragon-g4`, `dragon-h5`, `dragon-kb1`, `alapin.json`, `closed-g2-*.json`, `chekhover.json`, `kia-french*.json`) come from game scores with the coach's Russian commentary. The commentary is the point — it is why the moves are understood rather than memorised.

**Theory lines** (`moscow.json`, `closed-sicilian.json`, `morra.json`, `caro-kann.json`, `kings-indian.json`) were authored to fill repertoire holes: 1.d4 had no answer at all, and `3.Bb5+` / `2.Nc3` / the Smith-Morra are common replies the Dragon lines never reach. Every move is standard main-line theory verified through chess.js, but there is no game behind them and no coach's commentary — their notes are explanatory and editorial (`"notesBy": "editor"`), so they show tagged «пояснение» rather than as the coach's words. They were written in English at first and translated to Russian in November 2026 along with the rest of the UI. Two consequences worth knowing:

- They are short on purpose (6–15 of the player's moves). Without a game to follow there is no natural end, so they stop where the setup is complete and the plan is stated in a closing note.
- The *choice* of line is a judgement call, not a fact. If the coach teaches a different anti-Sicilian, replace them rather than adding alongside — two answers to one position is exactly what the cross-line check forbids, unless the two are different defences and the divergence is declared.

`caro-kann.json` is the one line that is not filling a hole: it is a **second, complete answer to 1.e4** alongside the Sicilian, added on request. Worth being explicit that this is a repertoire decision, not just another file — over the board only one of `…c5` and `…c6` gets played, so the two lines are alternatives to choose between rather than a syllabus to learn end to end. It is the reason `DIVERGENCES` exists. The main line is the Classical `4…Bf5` (14 Black moves, ending castled with the plan stated), and White's two serious tries at move 3 are drilled branches: the Advance `3.e5` and the Panov `3.exd5 cxd5 4.c4`, with the quieter Exchange `4.Bd3` nested inside the Panov as Learn-only material. `3.Nd2` needs no branch — it transposes after `…dxe4 Nxe4`.

**A bare game score** — `english.json` so far — is the third kind, and the one to be careful with. It arrived as a plain move list with no commentary at all: a complete game, 1.c4 e5 to `26…Bf5#`, Black mating. The moves are therefore *what was played*, not what theory recommends, and the notes are written here rather than sourced, so they are editorial like the theory lines. Two things follow that do not apply to the other kinds:

- **Black's attack works because White let it.** A won game is not a repertoire. The line is worth drilling for the attacking pattern — …f5, …Qe8-h5, the …Rf6-h6 lift, the …g5-g4 lever, the sacrifice on f2 — not as a claim that 1.c4 e5 forces mate. The closing note says as much.
- **The finish really is forced**, which is worth knowing before trusting any such claim: from `22…Qh2+` White has exactly one legal reply at every turn until mate (`Kf1`, `Kxf2`, `Ke3`, `Ke4`). That was checked by enumeration, not assumed from the fact that the game ended there.

At 26 Black moves it is the second-longest line after `dragon-kb1`, but unlike the truncated games it ends on checkmate, which is its own reward under restart-on-mistake. Check markers again come from chess.js: the source score omitted five (`13.Nxf6+`, `22…Qh2+`, `23…Rxf2+`, `24…Rf6+`, `25…Qh6+`).

`morra.json` deliberately transposes: after `1.e4 c5 2.d4 cxd4 3.c3 Nf6 4.e5 Nd5 5.Nf3 Nc6 6.cxd4 d6` the position is identical to `alapin.json` after its own move 6, so declining the gambit lands in a line already drilled. The harness asserts the two FENs match, so the claim in the closing note cannot silently rot.

## Editorial decisions on the imported games

The three annotated Dragons and the Alapin were transcribed from PDF game scores. Where the source and a usable trainer disagreed, these calls were made — revisit them before re-importing:

**Move orders were normalised so the lines don't contradict each other.** `dragon-h5` and `dragon-kb1` reach an identical position after 10.O-O-O. The source played 10…Ne5 in one and 10…Qa5 in the other — and the h5 notes explicitly warn against 10…Qa5. `dragon-kb1` was therefore reordered to 10…Ne5 11.Kb1 Qa5 12.Bb3 Rfc8, a transposition verified to reach the same FEN by move 13. Both lines now train the same reply. **If you add another Dragon, check this first** — two lines demanding different moves from one position means Practice punishes the user for what the other line taught.

A different opening reaching the same position as another line is *not* the same problem: `alapin.json` and `italian-giuoco.json` differ at move 1 (1…c5 vs 1…e5), which is fine — the user picks the line from the picker, and lines are never matched against each other at runtime. Only a same-opening clash in a position a learner could confuse matters. Note the Italian needs no declaration for this while the Caro-Kann does: in the Italian the player is White, so its `1…e5` is played *for* them and never compared, whereas `…c6` is the player's own move sitting in the same position as the Sicilians' `…c5`.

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

Demoting `14…Bb7` left the line with no drilled variation at all — the only annotated line where Practice never branched. The two **White** deviations now carry `drill: true`: `14.Qe4` (9 Black moves, ends `=`) and `15.Bg5` (4 Black moves). Black's answer to a White deviation is exactly what wants memorising, and neither is a line the annotator rejects, so both are fair game where `14…Bb7` is not. Neither has a `label` — the source gave none, and inventing prose for one would put words in the annotator's mouth; `sideLineIntro()` builds the banner from SAN, so an unlabelled branch still announces itself as «14.Qe4 вместо 14.Re1».

A note on reading the source here, since the bracket nesting is easy to misread. The PDF shows `[14… Rd8 — правильно! 15. Ng5]`, then `[15… Qxe5 16.Bxh7+ Kf8 …]` below it, then the game's `15.Ng5 Bxg5`. That second bracket is the **continuation of the `Rd8` line**, not an alternative to the game's `15…Bxg5`: after `14…Bb7 15.Ng5 Qxe5 16.Bxh7+`, the move `Kf8` is *illegal* — the rook still occupies f8. It is only playable because `Rd8` vacated the square. `15.Ng5` appearing in both places is just White's plan being the same either way; what differs is Black's answer to it (`15…Qxe5` after `Rd8`, `15…Bxg5` in the game).

**Inferior game moves stay in the main line.** They are marked `?!` with a note, and the annotator's improvement is a drilled side line — `dragon-h5` 22…axb3 and `dragon-kb1` 26…Rb4. (`alapin` 14…Bb7 is *not* an example: `правильно!` on its alternative made that one an outright error, so it was demoted out of the main line per the rule above.) Promoting the improvement instead is not possible: those variations are 3- to 11-ply fragments that never rejoin the game, so promoting them would truncate 20+ moves of annotated play.

**The two Closed Sicilians** (`closed-g2-qd2`, `closed-g2-f4`) arrived in November 2026 as two screenshots of the coach's ChessBase notes, with his instructions: the 7.Qd2 game «полностью», the 7.f4 analysis «до 10 хода». Both are 1.e4 c5 2.Nc3 Nc6 3.g3 g6 4.Bg2 Bg7 5.d3 e6 6.Be3 d6, then the two plans; the 7.f4 sheet names 7.Qd2 as «второй план игры».

- `closed-g2-qd2` is the whole game, 46 Black moves to `46…Re3#` — the longest run in the trainer, kept whole because the coach said so; ending on mate softens it. Its 17th move is the **knight** `17.Nf4`, not the pawn (easy to misread in the scan; 21.Nh3 is only legal after it). chess.js added nine check marks the score lacks.
- `closed-g2-f4` stops after `10…d5!` as instructed. The coach's analysis past that point (11.exd5 / 11.e5, 13.Ne5 / 13.Nxd4, to `15…Rc8=`) is kept verbatim in an editorial closing note, like the Alapin's and dragon-h5's tails.
- Every bracketed White deviation with a Black answer is drilled (8.f4, 8.Nf3, 9.Bxd4 in the game; 9.d4, 10.Bf2, 10.Qd2 in the analysis). Nested lines (8…Nd4 «в такой редакции плохо», 12.Qb3) are Learn-only. The `9.d4` label «Преждевременно» is about *White's* move, which is why it is drilled.
- `△` («с идеей») became a note («С идеей O-O.», «С идеей …Nf6!»); evaluation signs (`=`, `±`, `∓`) are glyphs, as `=` already was.

**The Chekhover** (`chekhover.json`) is the coach's notes on 1.e4 c5 2.Nf3 d6 3.d4 cxd4 4.Qxd4, and it is a **White** line: the commentary speaks for White («и атакуем», «Хороший конь против плохого слона!», `13.Rxd5!` refuting `12…Nd5?`), and every bracket is a Black try with White's answer. So `playerColor` is white and all nine Black tries are drilled (2…Nc6, 4…a6, 6…bxc6, 8…e5, 12…Qa5, 12…Nd5?, 13…h6, 13…Bxg2, 15…Rxd1+), which makes a full run 59 White moves. The one player-side bracket, `22.Qe3` «на борьбу!» against the main line's drawish `22.Qxd5 Bxd5=`, is drilled too — the coach recommends it, and it is one move. The nested 9…Nd7, 11…Nd7 and 11.Bg5 / 11.Rd1 lines are Learn-only. The 2…Nc6 bracket transposes into the main line after 7.Qxd4 (checked by FEN); an editorial note says so.

**The King's Indian Attack** (`kia-french.json`; titled «Староиндийское начало», the Russian name the coach uses — «королевско-индийская атака» is a calque nobody says) is the coach's annotated game Лой — Каряка, 2010 (1.e4 e6 2.d3 d5 3.Nd2 c5 4.Ngf3 …, Black won), sent as one screenshot with the instruction «до 28 хода и вариант в скобочках». It is a **White** line — the commentary speaks for White («Закрываем игру!», «Важный размен слонов!», «Лучшая редакция для белых»). Read as: the game to `27…Rb6`, then the coach's move-28 bracket in place of the losing `28.Rab1`:

- Main line ends `28.Re3!! Ba6 29.Rae1` («с последующей комбинацией Nf6»). The bracket's other choice, `28.Nf6!` … `31.Bxc8!!` … `34.Re1+-`, is a drilled player-side variation, so a run asks for both.
- The game itself from `28.Rab1` to `45…Qxh6` (0:1) is kept as a Learn-only variation of move 28, labelled «Ход партии» (editorial), with the coach's brackets inside it.
- Drilled Black tries: `10…Qc7` (to `18.d4±`), `23…Rb2` (`24.Ne3`), `27…Rb2` (to `32.Qf6`). Learn-only: the player-side `8.e5` («Можно»), `22.N1h2`, `25.N1h2`, and every nested bracket. A full run is 50 White moves.
- The note «с идеей Kd1 вытесняя ладью» uses Russian piece letters: К is конь, so it is written `Nd1`.

**The video line** (`kia-french-c5.json`) came as a 23-minute screen recording of the coach's ChessBase board («Староиндийское начало», his lesson for ChessLike.ru): no notation on screen, commentary spoken. The moves were recovered from the picture, not transcribed by hand:

1. ffmpeg decodes 4 frames a second as raw RGB; each of the 64 squares (board at x/y 25–643, 77.25 px a square in the 668 px frame) is matched against templates cut from the initial position, the king and queen templates for the missing square colour synthesised by swapping the background.
2. A position counts once it holds for two frames, which drops drags in progress and the cursor.
3. Each new position is resolved against chess.js: a legal move from the current node, or a return to a node already seen (the coach stepping back to show a variation), or two quick moves. All 279 positions resolved; nothing was guessed.
4. First-played continuation = main line, later ones = alternatives, as ChessBase itself orders them.

The commentary was then transcribed locally with whisper.cpp (`brew install whisper-cpp`, model `~/.cache/whisper/ggml-large-v3-turbo.bin`, `-l ru` with a prompt of chess words; 23 minutes in about 90 s) and condensed into the notes, which stay the **coach's** — they are his spoken words, trimmed, not explanations of ours. It is his own game from a local tournament, and the audio settled what the board alone could not:

- **The game to `36.Rxc6`** (the opponent resigned) is the main line, with two improvements the coach names drilled beside it, as with the Dragons: `24.Nf6+!` («фактически выигрывал партию», against the game's `24.Nh6+`) and `31.Rc5!` («наиболее точно»; after the game's `31.Bxe6?!` Black could have escaped to a draw with `32…Kh7!`).
- Black's tries are drilled: 1…d6, 3…Nc6 («правильно» — he calls the game's `3…d6` an inaccuracy that loses a tempo), 12…Na5 (more accurate than the game's 12…Qb6), 15…b4, 32…Kh7!, 33…Kh6. A full run is 65 White moves.
- Inside 3…Nc6 the board order was 8.Be3 first, but he prefers `8.d4`, so that is the variation's main move and 8.Be3 is nested.
- `2…d5`, the main move against which he plays Nbd2, is Learn-only here: it is the setup of the Лой — Каряка line, labelled so (editorially).
- 11.Nc3, 14.Nc5 and 21.Rac1 are «также хорошо / тоже хороший ход» — equal alternatives, not improvements, so Learn-only.
- One place where his words and the board disagree: for 14.Nc5 he says «конь d7», but the board shows `14…Nb7` (a knight on a5 cannot reach d7). The board wins.

**Only the author's own commentary becomes a `note`.** The generated English diagram captions in the PDFs ("zwischenzug wins the exchange") are not the annotator's words and are left out; a move the source marks with `!` gets a `glyph` instead.

## «Вопрос тренера» (quiz)

Added December 2026 for the problem Practice does not solve: Aleksei could finish most lines in Practice and forgot them days later, and in lessons the coach asks out of order — «ты сыграл так-то, ты в этой позиции — твой ход?». Practice only ever reaches a position by playing the whole line up to it. The quiz asks single positions, shuffled across lines.

- **Questions** (`items.js`, pure): one per player move on a main line or a *drilled* top-level side line — exactly what Practice drills — of the lines he has **started** in Practice (a line never practised is not asked). The first player move of a line is skipped. Positions are keyed by the first four FEN fields, so a position two lines share is asked once, and every move the lines play there is right (a drilled improvement and the game move it improves on are both accepted; and when he plays the `?`-marked one the quiz says «Так было в партии: … Сильнее — …» instead of «Верно!»). `buildItems` walks each line once (one `Chess` per line and per drilled side line) — replaying every position from move 1 took ~900 ms, too slow for the home card, which calls it to count due positions. 402 positions over the ten lines.
- **Screen:** the line, the moves that led here (scrolled to the end), «Ты в этой позиции. Твой ход?», the board from his side. One try: a right move shows «Верно!» and the coach's note on it; a wrong move or «Не помню» puts the board back, draws the right move(s) as green arrows and shows the note.
- **Session:** `SESSION_SIZE` (10) positions; the missed ones come back once at the end («Ещё раз»).
- **Scheduling** (`store.js`, `quiz.v1`): a Leitner box per position. Right → up a box, asked again in `BOX_DAYS` (0, 1, 3, 7, 14, 30) days; wrong → box 0, due today; a missed position got right on its re-ask moves to tomorrow (box stays 0). Only first answers are counted. A session takes due positions first (most overdue), then new ones round-robin across lines and in line order, then the soonest-due; then shuffles.
- **Daily task:** `isDayDone` — `SESSION_SIZE` first answers today. The home card shows «Сегодня: N из 10» or «Задание дня выполнено ✓», and how many positions are due.

## «Дневник» (daily task)

Added December 2026 at the parent's request: a daily habit with streak medals, and a prize the parent gives. Aleksei also solves puzzles on chesstempo.com, so the task spans both:

- **The day's task:** the quiz (`SESSION_SIZE` first answers today, read from `quiz.v1` — the diary does not copy it), ChessTempo tactics ≥ `TACTICS_GOAL` (3) and endgames ≥ `ENDGAMES_GOAL` (5).
- **ChessTempo has no API** (only a manual spreadsheet export in its user guide), and with no backend nothing could fetch it anyway. So he enters the counts with − / +, and the **parent checks them against the real account**: the parent's screen exports the days (a period of 7 / 30 days or all) as one base64 string (UTF-8 JSON `{ v: 1, exported, days: [{ date, tactics, endgames, quiz, quizCorrect, status }] }`, `exportDays`). Paste it to Claude, which decodes it with `node scripts/diary-decode.js <string>` (or `pbpaste | …`) and compares it with the ChessTempo history in Chrome, logged in. The approvals are then made by hand on the parent's screen. (A screenshot upload was built first and dropped, December 2026: a picture proves less than the account does.) He can fill in **yesterday** too, for a day recorded late; the quiz itself can only be taken on the day. «Скопировать» uses `execCommand('copy')` inside the tap, since the clipboard API is missing over plain http and hangs on a permission prompt elsewhere.
- **Verification:** «Для родителей» opens the parent's screen behind a PIN (set on first use, 4–8 digits). There the parent sees every day — quiz count and the two numbers (editable) — and approves or rejects it. The PIN only keeps a child out, so it is stored as a small FNV hash (`crypto.subtle` does not exist over plain http, i.e. the LAN dev address). If the child changes a day after it was approved, it goes back to «ждёт проверки»; a rejection stays until the parent lifts it (otherwise one tap on «+» would undo it). There is no PIN reset: a forgotten PIN means clearing `pinHash` from `diary.v1` by hand.
- **Streak freeze** (the child asked for it): he starts with `FREEZE_START` (1), earns one more every `FREEZE_EVERY` (7) days of streak, holds at most `FREEZE_MAX` (2); one is used automatically on each missed day while he has a streak. A frozen day keeps the streak but adds nothing to it, and shows ❄ in the calendar. A rejected day is refused rather than missed, so no freeze covers it. All of it is derived by walking the history (`timeline`), never stored — so filling in yesterday late gives the freeze back, and today in progress neither breaks the streak nor burns a freeze.
- **Streak and medals count at once** — every complete day not rejected — so the reward is immediate. Medals go by the **best** streak (from `timeline`), so a broken streak never takes one away: ♟ Пешка 3, ♞ Конь 7, ♝ Слон 14, ♜ Ладья 30, ♛ Ферзь 60, ♚ Король 100 days.
- **The prize counts only approved days**, in total (not consecutive) since the parent set it. Consecutive was considered and dropped: a pending day sitting between approved ones would make the count jump until it was checked; the streak already rewards consecutive days.
- A five-week calendar colours each day: approved, done (awaiting the check), partial, rejected, frozen.
- `diary.v1` = `{ days: { date: { tactics, endgames, status } }, pinHash, prize: { text, days, setOn } }`. Pure rules in `store.js`, tested in `test/diary-store.test.js`.

## Home page and home-screen app (PWA)

`index.html` is the home page: a «Задание дня» card for the diary, then one big card per trainer (`openings.html`, `quiz.html`, `threat-scan.html`), each with a line of progress read straight from that trainer's localStorage, so the home page keeps no state of its own (it re-reads on `pageshow` too, since the back button can restore it from the bfcache). Under the cards a «Статистика» button opens `stats.html`: every opening line with its status chip, completions, clean runs, mistakes, when it was last practised and its most-missed move (each row links into the line), then a Threat Scan summary — level, positions, clean positions, hints, the most-missed category and the per-category counts — with a link to that trainer's own, more detailed stats screen. Like the home page it only reads the trainers' stores. Every page has a «← Главная» link in a shared `.page-header`, because an app launched from the home screen has no browser back button.

The **whole app** installs to a phone home screen as «Шахматы»; the **iPhone** is the primary device. There is no install button on iOS — it is Safari → Share → *На экран «Домой»*, ideally from the home page. iOS reads the head of whichever page is added — `apple-touch-icon` (180 px, must be opaque: iOS renders transparency black and rounds the corners itself), `apple-mobile-web-app-capable`, `-title`, `-status-bar-style: default` — so **every page carries the same PWA head block**. `public/manifest.webmanifest` (`id` and `scope` `./`, `start_url` `./index.html`, standalone, portrait; URLs relative to the manifest so the Pages base path works) serves Android/desktop and gives iOS 16.4+ the display mode. Absolute `/icons/…` and `/manifest.webmanifest` hrefs in the HTML are rewritten with the base by Vite — check `dist/*.html` if the base changes.

The icon is original artwork (not the board's CC BY-SA piece set): a magnifying glass over a blue board finds a knight, and the four squares it attacks glow red with move dots — the threat you are meant to spot. The knight faces those squares. Sources are `public/icons/icon.svg` and `icon-maskable.svg` (board and art scaled together into the 80 % safe zone, for Android), rendered to PNG at 180/192/512 and 32 for the favicon. They were rendered with headless Chrome; any SVG rasteriser will do, but re-check the 180 has no alpha (`sips -g hasAlpha`).

**Service worker, hand-rolled** (no PWA plugin dependency). `src/shared/sw.js` is a template; the `service-worker` plugin in `vite.config.js` runs after every production build, lists every file in `dist/` (except SVG sources), and writes `dist/sw.js` with that precache list and a cache name hashed from the files' contents. Navigations are network-first (a new deploy appears on the next launch — verified: the first reload after a rebuild showed the new text), everything else cache-first (asset names are content-hashed). The new worker installs, takes over, and deletes old `chess-trainer-*` caches. `src/shared/pwa.js` registers it from every page, **only in production** (`import.meta.env.PROD`) so it never fights Vite's dev server, and asks for `navigator.storage.persist()`. Service workers need https (or localhost): over the LAN address the app installs and runs standalone but has no offline support; on GitHub Pages it has.

Verified offline (production preview with the deploy base, network cut after first load): home, openings (with `?line=`), Threat Scan, and the old-URL redirect all render from cache.

## Threat Scan trainer ("Поиск угроз")

A separate page, `threat-scan.html`, reached from the home page. It trains board awareness: Aleksei misses opponent threats and hangs pieces, so each position makes him find *everything* before moving on. Pure chess.js analysis, no engine. Built as a second Vite entry (`vite.config.js` → `rollupOptions.input`) rather than a mode inside `main.js`, so the opening trainer was not restructured; the two pages share only `src/shared/board.js`.

It persists to localStorage under its own key, `threatScan.v1` (settings, difficulty, seen ids, the current session and lifetime stats; every access in try/catch). Unlike the opening trainer, a mistake does **not** restart anything — the point is finding everything, not reciting a sequence.

**Flow per position** (Aleksei always plays the side to move; the board is oriented that way):

1. **Висячие фигуры.** Tap pieces to mark, press Проверить. Correct set = every non-king piece, either colour, that is attacked and either outnumbered (fewer defenders than attackers) or attacked by something cheaper (P1 N3 B3 R5 Q9). Kings count as attackers/defenders but never as "cheaper". Green = right, red = wrong mark, orange = missed — orange only after two failed checks. Counter "Найдено X из N". Each failed check is one mistake.
2. **Что хочет соперник?** The position with the turn flipped (ep square cleared). He drags the opponent's pieces; the move is not played and the board snaps back. All legal destinations are offered, not only the forcing ones — otherwise the dots give the answer away. Correct set = every check or capture, keyed by from+to so the four promotion choices of one pawn move are one item. Found moves become chips and red arrows. A non-forcing entry is a mistake; Подсказка puts a yellow circle on a missing move's piece. **Skipped** when the side to move is in check — the flipped position would be illegal (chess.js loads such a FEN without complaint, so `flipTurn` tests it explicitly). 22 of the 504 positions skip it.
3. **Твой ход.** He plays any legal move; it is blunder-checked, and the puzzle's solution is shown as a green arrow if he played something else.

**Blunder rule — two deviations from the literal spec**, both to stop it crying wolf at a child. The spec says "blunder if the opponent has mate in one or a capture whose SEE wins ≥ 2". `checkBlunder` additionally (a) nets out what his own move just captured, so an even trade (he takes a knight, they take a bishop) is not flagged, and (b) never flags the dataset's `bestMove` — puzzle solutions are often sacrifices that a static count calls losing. `see()` itself is spec-literal; the adjustments live only in the wrapper.

**Analysis is v1-simple on purpose:** direct attacks only, pinned pieces still count as attackers/defenders in Step 1, no x-rays in the hanging rule. SEE does recompute attackers after each capture (so batteries resolve) and handles promotion captures (+8), en passant, and the king being unable to recapture onto a defended square. Two chess.js facts the code depends on: en passant moves carry flag `e`, not `c`, so captures are read from `move.captured`; and `attackers()` ignores en passant, so `attackersOf` adds it.

**Difficulty** starts at 900, +50 after a clean position (no mistakes, no hints), −50 after 3+ mistakes, clamped 800–1500. The next position is a random pick among the six unseen ones nearest the current level; when all are seen the history resets. **Повторить** replays a position: it is recorded in stats but does not move the level or the session counter.

**Stats** per session and lifetime, both persisted (a tablet evicting the tab must not reset "Позиция 7 из 10"). Step clocks pause while Stats or Settings is open. Tracked: positions, clean positions, average time and mistakes per step, hints, and missed items by category — own hanging piece, opponent hanging piece, missed check, missed capture. A missed item counts once per position: Step 1 counts pieces still unmarked at a failed check, Step 2 counts moves revealed by a hint. The most-missed category heads the stats screen.

Settings: session length 5/10/15 (default 10), optional timer 1/2/3 min shown as a soft bar with no penalty, reset level. `?pos=<puzzle id>` opens one position directly. There is no sound — the repo has no Web Audio module to reuse.

**Positions** come from the Lichess puzzle database (CC0) via `scripts/build-threat-positions.js`, which reads the CSV from stdin (`zstd -dc lichess_db_puzzle.csv.zst | npm run build:threat-positions`). Keep the CSV out of the repo. Each entry is `{ id, fen, rating, themes, bestMove }`: `fen` is the position *after* the puzzle's first move (what the solver sees), `bestMove` the solution's first move in UCI. Filters: rating 800–1500; one of `hangingPiece fork pin discoveredAttack mateIn1` as a whole theme token; rating deviation ≤ 90, popularity ≥ 85, ≥ 300 plays. Then 36 per 50-point band (14 bands → 504, i.e. 50 sessions of 10 before anything repeats; raised from 22/308 on request), round-robin across themes, most popular first. Positions with more than 5 hanging pieces or 8 opponent checks/captures are dropped as tedious. Output is deterministic for a given CSV. The run that produced the shipped file (November 2026 export, 6.19 M rows):

```
hanging set size   0:107  1:147  2:128  3:76  4:39  5:7
forcing set size   0:9  1:56  2:74  3:100  4:82  5:59  6:47  7:40  8:15  skip:22
dropped            >5 hanging 44, >8 forcing 262 (of ~5,600 analysed)
```

`npm test` covers attackers/defenders, the hanging rule, the forcing-move set and SEE on hand-built positions: a pin, en passant, a promotion capture, king-adjacent pieces, a battery, a forced losing first capture, and the blunder wrapper (back-rank mate, hung queen, even trade, best-move exemption). The expected values were worked out by hand before the code ran — the one disagreement was a hand-analysis miss (…Qa7+ along the a7–g1 diagonal), recorded in the test.

**Storage on iPhone.** Threat Scan keeps everything in localStorage — settings, level, seen ids, current session, lifetime stats — plus `current`, the id of the position in progress: iOS kills a backgrounded home-screen app freely, and on relaunch that position reopens from Step 1 instead of being silently skipped. `navigator.storage.persist()` is requested. Note that an installed iOS web app has its **own storage, separate from Safari's** — stats made in Safari do not appear in the home-screen app (and the LAN dev address and the deployed site are separate origins again).

**Phone layout.** Threat Scan's Stats/Settings are 48 px icon buttons so the header stays one row, and a `max-height: 720px` media query tightens the chrome so «Проверить» is visible without scrolling on an installed iPhone SE (375×647). chessground's file letters are re-anchored to each square's corner: its default (centred, strip shifted 24 px) puts every letter in the neighbouring column on a phone-sized board and caused an 8 px horizontal scroll. Both fixes, with the reset, buttons and board sizing, live in `src/shared/base.css`, which every page imports before its own stylesheet.

## Hard rules

- **No new frameworks** — vanilla JS, vanilla CSS, ES modules only.
- **No backend** — everything runs client-side.
- **No TypeScript migration** — plain JS is sufficient.
- **No telemetry** — this is a private tool.
- **No big refactors without discussion** — the architecture is intentional; propose changes in a comment here before touching structure.
- **Code in English, UI in Russian.** Identifiers and comments are English; everything the player sees is Russian (switched over on request in November 2026). Move notation stays Latin SAN (`Qh2`, `Bb5+`), as the coach writes it. Line titles are Russian in the data files; «за белых / за чёрных» is derived from `playerColor`, not stored in the title.
- **Never commit `node_modules/` or `dist/`.**

## Future work (do not start without explicit ask)

- White-side variations after move 7 (Be2 classical, Bc4 Yugoslav alternative).
- Training as White against the Dragon.
- PGN import — paste a PGN, get a trainer for that line.
- A real spaced-repetition algorithm (per-move scheduling from `mistakesAt`) in place of the fixed `INTERVALS`.
- Threat Scan: positions from Aleksei's own games (PGN upload); engine analysis (Stockfish WASM); pin/x-ray-aware defender counting; quiet (non-capture) threats.
