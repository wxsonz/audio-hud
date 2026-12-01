# Common rules for every card

You are a worker moving one folder of audio-hud to the Code Book. You have this file, your card, and the files your card names. The full book is `~/_research/software/me/code-book.md` (chapters `book-code.md`, `book-flow.md`, `book-proof.md`, `book-web-ts.md` if you want the reasons); this page is enough to do the work.

## The job in one line
Copy the old code named in your card into your folder, restyle it, put its state in objects instead of module-level `let`s, fill the stubs of `index.ts`, write the tests of the contract, and prove nothing changed with the goldens. Do not change what the code computes.

## Style (a script checks all of it: `npm run style`)
- **Allman braces**: every `{` and `}` of a block on its own line. `} else {` is two lines. Object and type literals may stay inline when short.
- **Tabs** for indentation (counted as 4 columns). **80 columns** at most. A line that must be longer ends with `// style-ok: <reason>` (it is reported, not hidden).
- **snake_case** for functions, variables and file names: `fft_create`, `row_count`, `format_num.ts`. Functions are `<folder>_<verb>[_<noun>]`. Constants are `UPPER_SNAKE`. Types are `t_<name>`. Property names of data that is already stored or sent (`t_stats` keys, `TPmax`) keep their spelling (decision 004).
- **Numbered steps**: a function longer than about 15 lines is a list of steps, each named by a comment: `/* 1. read the chain */`. Locals used by several steps are declared at the top; a step's own locals are declared at its step.
- **No nested ternaries** (use `if` or a lookup table). **No top-level `let`/`var`** (state lives in the object your `<folder>_create` returns, or in a parameter). **No `any`**, no `@ts-ignore`. At most **4 parameters** (more means an object is missing). No `class`.
- **Imports** carry the extension (`./x.ts`). A folder imports another folder only through its `index.ts`; `shared/` and `lib/` only through theirs (`shared/index.ts`; `shared/ui_context.ts` for the ui views).
- A file starts with 1 to 3 comment lines saying what it does. Comments say why, or name a step. No commented-out code.
- Check at the edge, trust inside: validate what comes from outside (a file, the network, a message) where it enters; inside, no `if` guard for the impossible.
- A function that is long but reads straight through is fine. Do not split it just to make it shorter (CODE-2). Review flags are 60 lines per function and 500 lines per file (800 is the limit); over a flag, check it is still one idea.

### Restyle example
Old (`hud.ts`):
```ts
const glide = (cur: number, to: number, k: number): number => (Number.isFinite(cur) && Number.isFinite(to) && cur > -200 && to > -200 ? cur + (to - cur) * k : to);
function word(v: number, steps: [number, string][], last: string): string {
  for (const [lim, w] of steps) if (v < lim) return w;
  return last;
}
```
New:
```ts
export function feed_glide(cur: number, to: number, k: number): number
{
	if (!Number.isFinite(cur) || !Number.isFinite(to))
		return to;
	if (cur <= -200 || to <= -200)
		return to;
	return cur + (to - cur) * k;
}
```
Same answers, simple branches, no ternary.

## State
The old code kept state in module-level `let`s and class fields. New code: a `t_<thing>` object created by `<folder>_create(deps)` and passed to the functions that use it. Everything the code needs from the world (a clock, `fetch`, `document`, the pixel ratio, a storage) comes in as a field of `deps`; tests pass fakes (PROOF-9). Nothing reads `Date.now()`, `performance.now()`, `process.env` or `Math.random()` inside logic: the time comes as an argument. Property names of the old state objects (for example the fields of the old `Engine`) may keep their spelling (decision 004).

## Tests
- `node:test` + `node:assert/strict`. One test per behaviour of your CONTRACT (`B1`..), named after it. The skeleton is `tests/<folder>/<name>.test.ts`; each starts as `{ todo: true }`: write the body and a full title, then remove the `todo`. `check:folder` fails while a `todo` is left.
- Goldens: `tests/golden/` holds what the OLD code produced. `golden_check(name, value)` compares byte for byte; `golden_read(name)` reads one for your own comparison. NEVER run with `GOLDEN_UPDATE=1` unless your card says so.
- If your card has an adapter (`tests/golden/subject_*.ts`), point it at your folder's `index.ts` and map the old names; do not edit the golden tests or their data.
- Fakes for ui views and a recording canvas: `tests/support/ui_fakes.ts`. Fake system programs and a temp HOME: `tests/golden/server_harness.ts` (`make_shims`), `server_fixtures.ts`.
- Tests never touch the real session: no real `pw-*`, no real `~/.config`, no network.

## UI cards: old global to new view
`hud.ts` read module-level variables. Each one now has one owner folder and a read-only view (`shared/ui_context.ts`); a tile or drawer receives them in its `deps` (`feed`, `player`, `library`, `theme`, `surface`, `view`).

| Old | New |
|---|---|
| `S`, `XS` | `feed.stats()`, `feed.dsp_load()` |
| `tempo`, `beatWall`, `barWall`, `barMs` | `feed.tempo()`, `feed.beat_wall_ms()`, `feed.bar_wall_ms()`, `feed.bar_ms()` |
| `ee`, `st` | `feed.ee_curve()`, `feed.stream_status()` |
| `rX rY rLev`, `rXd rYd rLevd` | `feed.radar()`, `feed.radar_display()` |
| `LT`, `LTd`, `balD`, `toneD` | `feed.long_term_db()`, `feed.long_term_display()`, `feed.balance_display()`, `feed.tone_display()` |
| `odf` + `odfN`; `histM histS histP hCount` | `feed.odf()`; `feed.loudness_history()` |
| `nowP`, `chain`, `trackPos()`, `playing()`, `eeActive`, `gainDb`, `tap`, `src`, `mixedOthers()`, `chainApps()` | `player.now()`, `.chain()`, `.track_pos_s()`, `.is_playing()`, `.ee_active()`, `.gain_db()`, `.tap()`, `.sources()`, `.mixed_others()`, `.apps()` |
| `library`, `trackInfo`, `accMean(k)`, `pct(f, v)`, `libBal()` | `library.library()`, `.track_info()`, `.mean(k)`, `.percentile(f, v)`, `.balance_medians()` |
| `T`, `OK() WARN() BAD()`, `rgba`, `dirRgb`, `freqRgb`, `bandColor`, `LUT`, `palName`, `C_BG C_LO C_MID C_HI` | `theme.roles()`, `.ok() .warn() .bad()`, `.rgba`, `.dir_rgb`, `.freq_rgb`, `.band_colors()`, `.lut()`, `.palette_name()`, `.rgb("bg" \| "lo" \| "mid" \| "hi")` |
| `dpr`, `font(px)`, `tag(...)`, `fX`, `freqTicks`, `logRow` | `surface.dpr()`, `.font(px)`, `.tag(ctx, { txt, x, y, col, align })`, `.freq_x`, `.freq_ticks`, `.log_row` |
| `gain` (spectrogram), `tilt`, `nerdLvl`, `nerd`, `full`, `depth[id]`, `offsetMs`, `fps`, `paused` | `view.spec_gain_db()`, `.tilt()`, `.nerd_level()`, `.nerd_level() > 0`, `.nerd_level() === 2`, `.depth(id)`, `.offset_ms()`, `.fps()`, `.paused()` |
| `lab(id)` | `deps.carries_values(id)` |
| `fmt sgn hz mmss esc pad short ck` | `format_num format_signed format_hz format_mmss format_escape format_pad format_key_short format_key_chord` |
| `clamp ease fin pdb` | `lib_clamp lib_ease lib_is_finite lib_pdb` |
| `noteOf` | `theory_note_of` |
| `mark("id")` | `deps.mark(["id"])` where a folder is given one; tiles do not mark (the feed does) |

## Commands (worktree root)
| Command | What |
|---|---|
| `npm run check:folder <folder>` | typecheck, architecture, tests, size and style of ONE folder (and its tests). Your gate. |
| `node --test "tests/<folder>/**/*.test.ts"` | just your tests |
| `npm run golden` | every golden (old code and new code side by side) |
| `npm run check` | everything (fails until all cards are done; not your gate) |

## Old code
The old flat files stay in the worktree root until the integration card: `server.ts dsp.ts hud.ts worker.ts index.html test/`. Read them, copy from them, never edit or delete them. Line numbers in cards are of the committed versions.

## When stuck (PLAN-8)
If the contract is unclear or wrong, stop and say so with the change you propose; do not guess across a boundary. After two failed attempts at the same approach, stop and report with the output (PROOF-5), do not retry blind. If a stub you depend on throws `not built yet` and your card did not list its card as a dependency, stop and report.

## Commit
One commit per card, message `<folder>: <what>`, ending with a blank line and your own `Co-Authored-By:` attribution line. Run `npm run check:folder <folder>` first. Do not push.

## Report (PLAN-7)
```
CHANGED   files or folders
DID       behaviours built (B1, B2 ...), each with the test that proves it
DECIDED   choices the rules answered, one line each
CHECKS    each command you ran: pass | fail, last lines
UNSURE    guesses, anything you did not check, any signature or contract change
```
Never claim a check passed that you did not run.
