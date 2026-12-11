# audio-hud

A live analysis strip under Spotify: spectrogram, stereo radar, R128 loudness, rhythm, tone, harmony. The product rules are in [PLAN.md](PLAN.md); how to use it is in [README.md](README.md).

## Code design
Follow my Code Book: ~/_research/software/me/code-book.md (read it first, then the chapters it names). Kind: web (TypeScript on Node, no framework).
Check command: `npm run check`. One folder's gate: `npm run check:folder <folder>` (for example `ui/format`).
Differences from the book: the browser gets type-stripped `.ts`, not an esbuild bundle (decisions/003); property names of stored or sent data keep their spelling (004); tables are TS arrays, not CSV (006); per-frame state of canvas tiles lives in the tile object (002). Every other difference is a decision file in `decisions/`.

## Run and check
```
npm install                      # once: typescript and @types/node (dev only; there are no runtime dependencies)
./audio-hud                      # Linux: server + Chromium app window (see README for taps)
npm run check                    # typecheck, arch, build, test, size, style
npm run check:folder ui/format   # the same, for one folder and its tests
npm run golden                   # the pinned outputs of the pre-migration code (tests/golden)
node --test "tests/ui/format/**/*.test.ts"   # one folder's tests
```
`npm test` includes `tests/ui/main/browser.test.ts` (TS-7): the real page in headless Chromium (`chromium` on PATH), driven by the project's own `tests/ui/cdp.ts`, with the server on the golden shims; about 10 s, run in parallel with the rest.
`npm run check:final` also fails while anything is still transitional (old flat files, stubs, shims); it passes now and must stay passing.

## Layout (one job per folder; each has CONTRACT.md and an index.ts, the only thing others import)
```
shared/            constants, tables and every shape that crosses a folder or a process; FIELDS.md
lib/               small helpers that know nothing about audio-hud
dsp/               the pure analysis core: it also runs inside the browser worker
  fft/ theory/ engine/ transfer/
server/            the local HTTP server; main.ts is its only wiring file
  config/ exec/ http/ assets/ events/ kwin/ theme/ layout/ look/ chain/ mpris/ capture/ tracklog/ win/ update/
ui/                the page; main.ts is its only wiring file
  page/ surface/ theme/ format/ view/ look/ feed/ nowplaying/ playlog/ audio_clock/ schedule/ layout/
  controls/ arrange/ hover/ faces/ lane/ spectrogram/ radar/ winbar/ update/ tile_*/
tests/<folder>/    tests mirror the tree; tests/golden pins what the pre-migration code did (its subject_*.ts map the old names to the new folders; do not edit the goldens); tests/support has fakes
tools/check/       the check scripts (PROOF-4)
decisions/         one file per choice that changes the shape (SHAPE-8)
data/              data we write: theme.json (the app's own theme)
docs/              CHECK-BY-EYE.md: what a human looks at after a change that tests cannot see
```
Read the top first (PLAN-2): this file, `shared/FIELDS.md`, the two wiring files, then the CONTRACT.md of the folder you touch.

## Rules that are easy to break here
- PLAN.md rules 1-4 are product behaviour: the PipeWire quantum is read, never set; every number names its tap; DSP runs on the audio clock; the page draws only what changed.
- Logic is pure and takes the world as a parameter: no `process.env`, clock, `document` or `fetch` inside a folder's logic (checked by `npm run arch`).
- The golden files in `tests/golden/data` are re-recorded only on purpose, with the reason in the commit (PROOF-6).
