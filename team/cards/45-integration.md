# Card 45: integration: delete the flat files, flip the launchers, full check

model: sonnet
wave: 4
depends on cards: 43 (server/main.ts), 44 (ui/main.ts) (all built and green before you start)

## You may edit
- everything listed here and nothing else; you are the only worker running now.

## Read first
- `team/COMMON.md`, `AGENTS.md`, `decisions/` (all), `PLAN.md`, `README.md`

## Steps
1. `npm run check:final` lists what is still transitional. Fix by doing the steps below, not by editing the check.
2. Repoint every remaining `tests/golden/subject_*.ts` at the new folders (all but `subject_*` of cards you did not wait for should already be). Delete `tests/golden/hud_cut.ts`.
3. Delete the old flat files: `server.ts dsp.ts hud.ts worker.ts index.html test/`; restyle `tools/probe.ts` (the last style finding of `tools/`) and make it import `dsp/engine/index.ts`; remove `"test/*.test.ts"` from the `test` script of `package.json`; move `theme.json` to `data/theme.json` (the `theme_route` default); remove `tsconfig.legacy_dom.json` and the legacy entries of `tsconfig.node.json` / `tsconfig.dom.json`; remove the transitional import in `server/main.ts` if still there.
4. Launchers: `audio-hud` and `audio-hud.ps1` start `server/main.ts` (already do); check `serve` mode, `--watch`, `install.sh`, `win/setup.ps1`; `audio-hud` must also run `npm ci --omit=dev`-free (no install needed at run time: there are no runtime dependencies).
5. Docs, same change as the code (PLAN-6): `README.md` (Run, Tests -> `npm test`, Layout section from `AGENTS.md`), `PLAN.md` (the Files table and rule 3 text for decision 007: idle draws nothing; keep every other rule), `shared/FIELDS.md` if a field moved.
6. Goldens changed on purpose: list each in the commit message; `git diff --stat tests/golden/data` must show only those.
7. `npm run check` passes (typecheck, arch, build, test, size, style). Quote its last lines in your report.
8. Measure idle (PROOF-7), same method as PLAN.md "Performance backlog": Spotify paused, HUD on screen, 10 s, CPU per thread of the renderer, GPU process, the worker, `server/main.ts`, `kwin_wayland`; before = the user's live copy `/home/wxz/_dot/audio-hud` running, after = this worktree. Write both tables in `decisions/007-idle-draws-nothing.md` with the method.
9. Write the PROOF-10 list for the human in your report: for each tile, the key to press and what to look at; the five PLAN.md rule-3 situations (visible, hidden, other desktop, Simple Grid open, idle).

## Do not
- re-record a golden to make it pass; weaken a check; touch `/home/wxz/_dot/audio-hud` (the live copy: read-only)

## Done when
`npm run check` and `npm run check:final` pass, the page runs against `server/main.ts`, and the report has the numbers and the human's list.


## Carried over from finished cards: add to the human's look-and-feel list
- card 29 (ui/radar): the radar square is sized from its canvas's css height (not the main element): check it is still square and the same size as before.
- card 36/38: hover readouts on every tile and the chain still show the old text.
- card 27 (ui/lane): the lane canvas (ghost, played/unplayed, playhead, colours) has no golden: compare it by eye with the old one.
- card 28 (ui/spectrogram): colours, scrolling, axis chips and pause/unpause: compare by eye with the old one.
