# CONTRACT: ui/page/

## Job
Hold the page's markup and styles and look up its elements once, typed.

## Owns
- `index.html`, `style.css`, `page.ts`

## Publishes (others may use this, and only this)
- `page_dom(doc) -> t_dom`: every element the page uses, by role; throws at start if one is missing (the markup is ours)
- `page_set_tile(tile_dom, view)`: write the header word, the numbers line and the warn/alert class of a tile, only when they changed
- `page_set_text(el, text)`, `page_set_html(el, html)`: write only when different (keeps text selections alive)
- `page_set_on(el, on)`: the class `on` only when it differs (the empty-state line, shown by class)
- `page_set_status(el, text, level)`: the lane's status line: its text, and the class `bad` or `info` (level `""` = neither), each only when it differs
- `t_dom.lane_status` (`#laneS`, between `#laneWave` and `#laneR` in `#lane`)
- `t_dom.menu_btn` (`#menuBtn`, in `#lane`), `t_dom.empty` and `t_dom.empty_sub` (`#empty`, `#emptySub`, over `#main`)
- types `t_dom`, `t_tile_dom`, constant `TILE_IDS`

## Uses
- `shared/`: `t_tile_view`

## Behaviours (one test each, tests/ui/page/)
- **B1** When `page_dom` runs on `index.html`, then every id in `TILE_IDS` has a section, canvas, header em, numbers line and face element, and `lines` holds the 4 line elements of `#main` (`#line0`..`#line3`); `grid_overlay` and `grid_ghost` are `#gridOverlay` and `#gridGhost` inside `#main`.
- **B2** When a tile's view has not changed, then `page_set_tile` writes nothing (no DOM mutation).
- **B3** `index.html` loads `/ui/main.ts` as a module and `/ui/page/style.css`; nothing else.
- **B4** `style.css` equals the old `<style>` block of `index.html` (the same rules, moved); the block is kept as `tests/ui/page/old_style.css` since the old file is gone. A deliberate style change updates both.
- **B5** When `page_dom` runs, then `menu_btn` is `#menuBtn` in `#lane` before `#winctl`, and `empty` is `#empty` inside `#main` with `empty_sub` in it; `page_set_on` writes only when the class differs.
- **B6** `index.html` links the app icon as `/icon.svg` (the favicon); `page_set_status` writes its text and classes only when they differ, and a level of `bad` or `info` is the only class it sets.

## Rules here
- The only folder that knows element ids. DOM is passed in (`doc`), never read from `document` at import time.

## Done when
- `npm run check:folder ui/page` passes.
