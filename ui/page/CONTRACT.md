# CONTRACT: ui/page/

## Job
Hold the page's markup and styles and look up its elements once, typed.

## Owns
- `index.html`, `style.css`, `page.ts`

## Publishes (others may use this, and only this)
- `page_dom(doc) -> t_dom`: every element the page uses, by role; throws at start if one is missing (the markup is ours)
- `page_set_tile(tile_dom, view)`: write the header word, the numbers line and the warn/alert class of a tile, only when they changed
- `page_set_text(el, text)`, `page_set_html(el, html)`: write only when different (keeps text selections alive)
- types `t_dom`, `t_tile_dom`, constant `TILE_IDS`

## Uses
- `shared/`: `t_tile_view`

## Behaviours (one test each, tests/ui/page/)
- **B1** When `page_dom` runs on `index.html`, then every id in `TILE_IDS` has a section, canvas, header em, numbers line and face element, and `lines` holds the 4 line elements of `#main` (`#line0`..`#line3`).
- **B2** When a tile's view has not changed, then `page_set_tile` writes nothing (no DOM mutation).
- **B3** `index.html` loads `/ui/main.ts` as a module and `/ui/page/style.css`; nothing else.
- **B4** `style.css` equals the old `<style>` block of `index.html` (the same rules, moved); the block is kept as `tests/ui/page/old_style.css` since the old file is gone. A deliberate style change updates both.

## Rules here
- The only folder that knows element ids. DOM is passed in (`doc`), never read from `document` at import time.

## Done when
- `npm run check:folder ui/page` passes.
