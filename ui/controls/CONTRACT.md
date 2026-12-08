# CONTRACT: ui/controls/

## Job
Turn key presses, clicks and menus into requests to the folders that own the state.

## Owns
- `controls.ts` (key dispatch), `controls_menu.ts` (right-click menu), `controls_picker.ts` (module and source pickers, drag and drop), `controls_help.ts` (help text, track card), `controls_types.ts` (deps, state and item shapes)
- the picker and menu open/closed state

## Publishes (others may use this, and only this)
- `controls_create(deps) -> t_controls`: `deps` hold the owners' request functions (view, layout, nowplaying, feed, playlog, spectrogram, hover, theme, worker post). Added to the stub: `palette_name` (the menu label), `clear_ee` (ui/feed, when nerd mode goes off), `viewport() -> { w, h }` (placement; the folder never reads `window`) and `later(ms, fn)` (the old `setTimeout` of the short tips, passed in so tests control it)
- `t_controls.key(k: string) -> boolean`: run an action for a key name (`n`, `h`, `Escape`, `1`..`4`, ...); true when the browser default must be prevented (space)
- `t_controls.install(win)`: add the `keydown`, `contextmenu`, `mousedown`, drag and double-click listeners
- `controls_help_html() -> string`, `controls_track_card(input) -> string`: pure; the caller resolves a missing title or artist to `?` (`controls` does, in the `c` key)

## Uses
- `shared/ui_context.ts`: views
- `ui/view` (its pure `view_max_depth` too), `ui/layout`, `ui/nowplaying`, `ui/feed`, `ui/playlog`, `ui/spectrogram`, `ui/hover`, `ui/theme` through the request functions passed in `deps` (types only imported)
- `ui/format`: `format_*`
- `lib/`: `lib_clamp`

## Behaviours (one test each, tests/ui/controls/)
- **B1** Keys: `n` next nerd level; `h l` move focus; `H L` move the focused module; `j k` depth; `s` swap picker; `+ =` add picker; `x` remove; `< >` width x1.2; `o` nerd-only; `v` the layout's direction: auto (by the window's shape), side by side, top to bottom; `g` the layout's lines 1-4 (rows, or columns when vertical); `R` reset layout; `1`..`4` switch layout; `a` toggle the tap (refused with a tip while an app source is on); `f` source picker; `p` palette; `t` tilt; `[ ]` gain -/+6 dB; `, .` beat offset -/+5 ms; `r` reset stats; `c` copy the track card; space pause; `?` help; `Escape` back to glance. Same effects as the old `doKey`.
- **B2** When a picker is open, then `h j k l`, arrows, Enter, space, `x` and Escape drive it (3 columns) and no other key acts; Enter chooses, Escape closes.
- **B3** When a key is pressed with Ctrl, Alt or Meta, then nothing happens.
- **B4** The right-click menu lists view, layout, the module's own actions (with its key beside each item) and audio; each item runs the same `key` action; it closes on any outside click. In a vertical layout the module items say up / down and taller / shorter instead of left / right and wider / narrower.
- **B5** `controls_track_card` gives `Title — Artist | I … LUFS (tap, vol comp …) | TP … | LRA … | PLR … | PSR … | DR … | … BPM | key (camelot) | … Hz centroid | side …%` exactly as the old card.
- **B6** Dragging a module over another shows a drop mark on its left or right half (its top or bottom half in a vertical layout); dropping calls `layout.move_slot`; double-click opens the swap picker.
- **B7** Every action goes through an owner's request function; this folder holds no view state besides what is open.

## Rules here
- FLOW-2: requests, not reaches. A key never writes another folder's data.
- Keys that existed keep their meaning (README and the help text list them).

## Done when
- `npm run check:folder ui/controls` passes.
