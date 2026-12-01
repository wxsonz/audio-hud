# Card 09: ui/page

model: haiku
wave: 1
depends on cards: none

## You may edit only
- `ui/page/**`
- `tests/ui/page/**`
Everything else is read-only for you. Other workers are editing other folders at the same time.

## Read first (and nothing else you do not need)
- `team/COMMON.md` (rules, commands, report format)
- `ui/page/CONTRACT.md` (the job and the behaviours B1..) and `ui/page/index.ts` (the stub: these signatures are the contract)
- `shared/FIELDS.md` rows for the fields you read or write
- the old code listed below, in the worktree root

## Job
Hold the page's markup and styles and look up its elements once, typed.

## Move this old code (copy it, restyle it, do not delete the original: the integration card deletes the flat files)
- `index.html` (whole): `<style>` lines 8-115 -> `ui/page/style.css`; the body -> `ui/page/index.html` with `<script type="module" src="/ui/main.ts">` and a `<link rel="stylesheet" href="/ui/page/style.css">` (keep the `translate="no"` and notranslate meta, the favicon, the title)
- `hud.ts` lines 127-151 (`$`, element lookups, `tile()`, `TILES`), 132-135 (`setText`, `setHtml`), 960-963 (`setTile`)
- Comments in the old CSS that say `hud.ts` must now say the right folder (e.g. `ui/faces`).

## Judgement notes
- `WeakMap` cache for `page_set_html` is state: keep it inside a closure created per `page_dom` call, not at module level.

## Publish
Fill the bodies of the stubs in `ui/page/index.ts` (re-export from your inner files). Keep every published name and signature. If a signature must change, change `CONTRACT.md` in the same commit and say so in your report: another worker may be using the stub.

Published surface (from the contract):
- `page_dom(doc) -> t_dom`: every element the page uses, by role; throws at start if one is missing (the markup is ours)
- `page_set_tile(tile_dom, view)`: write the header word, the numbers line and the warn/alert class of a tile, only when they changed
- `page_set_text(el, text)`, `page_set_html(el, html)`: write only when different (keeps text selections alive)
- types `t_dom`, `t_tile_dom`, constant `TILE_IDS`

## Proof
- `tests/golden/data/server_static_routes.json` (`page_is_index_html`) is re-recorded by the integration card, not by you.
- Write the tests of `tests/ui/page/*.test.ts`: one per behaviour B1..B4, named after it; remove the `todo` from each when its body is written. The skeleton is already there and currently todo.
- `node --test "tests/ui/page/**/*.test.ts"` must pass with no todo left.

## Commands (run from the worktree root)
```
npm run check:folder ui/page     # typecheck, arch, tests, size, style for your folder
node --test "tests/ui/page/**/*.test.ts"
```
Commit when `check:folder` is green: one commit, message `ui/page: <what>`, ending with a blank line and your own `Co-Authored-By: <your model name> <noreply@anthropic.com>` line.

## Do not
- edit another folder's code, `shared/`, `lib/`, the stubs of other folders, the CONTRACTs of other folders, `tests/golden/data/*` (except as a card above says), or any old flat file (`server.ts dsp.ts hud.ts worker.ts index.html test/`)
- import another folder's inner files: only `<folder>/index.ts`
- weaken, skip or loosen a test or check; re-record a golden to make it pass (PROOF-6)
- add a dependency, a framework, a global `let`, a timer you were not told about

## Done when
`npm run check:folder ui/page` passes, the goldens above pass, and your report (COMMON.md) lists each B with the test that proves it.
