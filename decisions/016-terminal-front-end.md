# 016 A second front end that draws in a terminal, with characters only

Status: proposed
Date: 2026-12-12

## Context
The page needs a browser: a Chromium app window, or the pane inside Spotify. The owner works in a terminal (Ghostty, inside tmux) and wants the same HUD in a pane there. Terminal image protocols do not pass through tmux, so the picture has to be made of characters.

## Choice
- **`tui/` is a second front end, next to `ui/`.** `./audio-hud tui` starts it. It is a client of the same local server (`/pcm`, `/events`, `/layout`, `/library`, …), as the page is. It has its own wiring file, `tui/main.ts`, the only file there that takes Node's world (`process`, timers, `fetch`).
- **The tiles are not written again.** Every picture of the page is drawn with a small part of the 2D canvas (rectangles, lines, arcs, text, image data). `tui/raster` is a stand-in for that part: the tiles of `ui/tile_*`, `ui/spectrogram`, `ui/radar` and `ui/lane` draw on it unchanged. `tui/` imports `ui/` folders through their `index.ts`; `ui/` never imports `tui/`.
- **One cell is 12 x 24 device pixels** (`CELL_W`, `CELL_H` in `shared/tui.ts`), so a pixel is square whatever the glyphs, and the device pixel ratio is 24 / 9: a row of cells is 9 css px, the row height of the tiles' small labels. A tile 48 x 16 cells believes it is 216 x 144 css px, a size the tiles already handle.
- **Shapes become block glyphs, text stays text.** `tui/glyph` turns the pixels under a cell into one character with a foreground and a background colour: sextants (2 x 3) by default, octants (2 x 4), quadrants, half blocks or braille by choice. A `fillText` is not rasterized: `tui/raster` puts it on the cell grid as real characters.
- **The frame is terminal text.** A tile's title, header words, numbers line and face cells are written as characters by `tui/frame`; `tui/deal` gives every module its box from the same saved layouts the page uses.
- **Only changed cells are written** (`tui/term`): PLAN rule 4 holds in the terminal too.
- **The DSP runs in the same process**, through `ui/audio_clock`'s `clock_create` (it takes its world as a parameter); `tui/world` gives it and the other owners what the browser gave them.

## The folders and what each publishes
Shapes that cross folders are in `shared/tui.ts` (`t_grid`, `t_box`, `t_pixels`, `t_raster_text`, `t_run`, `t_key`, `t_glyph_set`, `t_tui_colours`).

- `tui/raster`: `raster_create() -> t_raster`. `t_raster = { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; set_cells(cols, rows): void; pixels(): t_pixels; texts(): t_raster_text[] }`. Also `raster_colour(css: string) -> [r, g, b, a]`.
- `tui/glyph`: `glyph_paint(grid: t_grid, box: t_box, px: t_pixels, set: t_glyph_set): void` (the picture's cells into the box of the grid) and `glyph_texts(grid: t_grid, box: t_box, texts: t_raster_text[]): void` (its texts over them).
- `tui/term`: `term_grid(cols, rows) -> t_grid`, `term_clear(grid, box?)`, `term_width(text) -> number`, `term_put(grid, col, row, runs: t_run[], max_cols) -> number` (the columns written), `term_runs(html, colours: t_tui_colours) -> t_run[]`, `term_diff(prev: t_grid | null, next: t_grid) -> string`, `term_enter() -> string`, `term_leave() -> string`, `term_keys(bytes: string) -> t_key[]`.
- `tui/deal`: `deal_boxes(input: t_deal_input) -> t_dealt[]` (each shown module's box on the screen).
- `tui/frame`: `frame_plan(...)` (a module's box cut into title row, picture, cells, numbers row), `frame_tile(...)`, `frame_lane(...)`, `frame_help(...)`: the text of the frame written into the grid.
- `tui/world`: `world_events(...)` (the server's event stream for `ui/nowplaying`), `world_worker(...)` (the clock in this process, as the page's worker), `world_storage()`, `world_style()`.

## Why
Reusing the tiles keeps one source for every picture and every number: a change to a tile shows in both front ends, and the tiles' tests cover both. A stand-in for the canvas is small (about 25 calls are used) and testable without a terminal. Characters work in every terminal and through tmux; an image protocol would not.

## Given up
- Resolution: a cell shows two colours and 2 x 3 or 2 x 4 blocks. Fine detail (the radar's thin arcs, the spectrogram's rows) is coarser than in the browser.
- Text sizes: every text is one cell high; the big numerals are bold instead of big.
- The pointer work of the page (drag to arrange, menus) is not in the first version: keys only.
