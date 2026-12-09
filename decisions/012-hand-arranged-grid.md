# 012 A layout can be arranged by hand on a 24 x 24 grid

Status: accepted
Date: 2026-12-09

## Context
Layouts were dealt: the shown modules in slot order, into 1-4 equal lines, each module's share of its line from the width tables (glance, nerd, full) times its factor. Moving meant HTML drag and drop (a static picture of the module, a drop mark) and sizing meant `<` `>`. The human asked for direct manipulation: the module itself follows the pointer and keeps drawing; its edges resize it; a module may span rows and columns (a full 2D grid, fixed columns and rows); every change shows.

## Choice
- **A board, beside the lines.** A slot may carry `cell: {x, y, w, h}` in whole units of a 24 x 24 board, in the side-by-side frame (a vertical layout shows it transposed, so `v` still works). A layout is arranged by hand exactly when every slot has a cell and they tile the board; otherwise it is dealt as before (all old files, goldens and the browser geometry tests are unchanged).
- **Freeze on first touch.** The first pointer drag turns the dealt lines on screen into cells: each edge rounded to the nearest unit (touching modules keep touching); each hidden slot (nerd-only, chain) takes the far half of the shown one before it.
- **The board stays tiled.** Edits are swap (drop on a module's centre), insert (drop on its edge band: take that half), resize (move the whole straight edge an edge belongs to, every module keeping 2 units), remove and add. A hole is taken by the neighbours of one side whose spans fit it exactly; a hidden slot's hole is filled the same way at draw time only, so showing it again brings the layout back.
- **Sizes hold across nerd levels** on a board (the width tables only shape dealt lines). `g` deals again (the hand arrangement gives way), `R` resets.
- **Every change glides** (FLIP in `ui/layout`: a transform from the old box, 180 ms, compositor only: no canvas draws, rule 3 holds) and is named in a short label; the grid shows while arranging and briefly after a layout key.
- The pointer work is a folder of its own, `ui/arrange`; `ui/controls` keeps the keys, menus and pickers.

## Why
Swap and split keep any arrangement reachable without a free-form collision solver; a tiled board never has gaps to explain. Keeping the dealt mode untouched means nothing changes for anyone who never drags.
