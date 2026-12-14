# CONTRACT: ui/controls/

## Job
Turn key presses, clicks and menus into requests to the folders that own the state.

## Owns
- `controls.ts` (key dispatch), `controls_menu.ts` (right-click menu), `controls_picker.ts` (module and source pickers, double-click on a module), `controls_help.ts` (the help's cards, track card), `controls_types.ts` (deps, state and item shapes)
- the picker and menu open/closed state

## Publishes (others may use this, and only this)
- `controls_create(deps) -> t_controls`: `deps` hold the owners' request functions (view, layout, nowplaying, feed, playlog, spectrogram, hover, theme, worker post). Added to the stub: `palette_name` (the menu label), `clear_ee` (ui/feed, when nerd mode goes off), `viewport() -> { w, h }` (placement; the folder never reads `window`) and `later(ms, fn)` (the old `setTimeout` of the short tips, passed in so tests control it), `page() -> { href, user_agent, errors }` (the page's own facts for copy diagnostics; ui/main collects the errors), `set_tone_smooth(name)` (the tone and balance smoothing), `set_spec_align(on)` (the spectrogram's bands aligned in time), `even_contrast()` / `set_even_contrast(on)` (ui/theme: the palette's contrast), `place()`, `places()`, `go_place(name)`, `new_place()` (ui/main: the window's place, decision 015)
- `t_controls.key(k: string) -> boolean`: run an action for a key name (`n`, `h`, `Escape`, `1`..`4`, ...); true when the browser default must be prevented (space)
- `t_controls.install(win)`: add the `keydown`, `contextmenu`, `mousedown` and double-click listeners (moving and resizing with the pointer are `ui/arrange`)
- `controls_help_html() -> string` (a `<header>`, then `<section>` cards of `<kbd>` key caps and their text; ui/page/style.css lays them out), `controls_track_card(input) -> string`: pure; the caller resolves a missing title or artist to `?` (`controls` does, in the `c` key)

## Uses
- `shared/ui_context.ts`: views
- `ui/view` (its pure `view_max_depth` too), `ui/layout`, `ui/nowplaying`, `ui/feed`, `ui/playlog`, `ui/spectrogram`, `ui/hover`, `ui/theme` through the request functions passed in `deps` (types only imported)
- `ui/format`: `format_*`
- `shared/`: `TONE_SMOOTH`
- `lib/`: `lib_clamp`

## Behaviours (one test each, tests/ui/controls/)
- **B1** Keys: `n` next nerd level; `h l` move focus; `H L` move the focused module; `j k` depth; `s` swap picker; `+ =` add picker; `x` remove; `< >` width x1.2; `o` nerd-only; `v` the layout's direction: auto (by the window's shape), side by side, top to bottom; `g` the layout's lines 1-4 (rows, or columns when vertical); `R` reset layout; `1`..`4` switch layout; `a` toggle the tap (refused with a tip while an app source is on); `f` source picker; `p` palette; `t` tilt; `[ ]` gain -/+6 dB; `, .` beat offset -/+5 ms; `r` reset stats; `c` copy the track card; `D` copy the diagnostics block; space pause; `?` help; `Escape` back to glance. Same effects as the old `doKey`. A layout key (`H L x < > o v g R`) also names what changed in a short tip, and `flash_grid` shows the grid a moment (decision 012).
- **B2** When a picker is open, then `h j k l`, arrows, Enter, space, `x` and Escape drive it (3 columns) and no other key acts; Enter chooses, Escape closes.
- **B3** When a key is pressed with Ctrl, Alt or Meta, then nothing happens.
- **B4** The right-click menu lists view, layout, the module's own actions (with its key beside each item) and audio; each item runs the same `key` action; it closes on any outside click. In a vertical layout the module items say up / down and taller / shorter instead of left / right and wider / narrower.
- **B5** `controls_track_card` gives `Title — Artist | I … LUFS (tap, vol comp …) | TP … | LRA … | PLR … | PSR … | DR … | … BPM | key (camelot) | … Hz centroid | side …%` exactly as the old card.
- **B6** Double-click on a module opens the swap picker on its slot; a module is not HTML-draggable (ui/arrange carries it).
- **B7** Every action goes through an owner's request function; this folder holds no view state besides what is open.
- **B8** When the first-run tip was never seen (`view.hint_seen()` false), then `install` shows `HINT_TEXT` at the top middle, marks it seen and hides it after 6000 ms; a later install shows nothing.
- **B9** When the lane's menu button (`dom.menu_btn`) is clicked, then the right-click menu opens under it (its left and bottom edge); a second click closes it; its press does not reach the window.
- **B10** When `D` (or the menu item "copy diagnostics") runs, then the clipboard gets `controls_diagnostics(...)`: page, agent, window, tap, sink, stream, player and its status (never the title or artist), nerd level, layout (and whether hand-arranged) and the last errors; the tip says `copied diagnostics` or `clipboard blocked`.
- **B11** The audio column has `check for updates: on` or `off` (the page's setting); clicking it asks `set_update_check` for the other value.
- **B12** When the window's sources are fixed (`nowplaying.sources_locked()`), then the source picker's head says `fixed for this window`, its tip names the apps and `?only=`, and Enter and `x` change nothing.
- **B12** The module column of `tone` and `bal` has `smoothing: fast` and `smoothing: off` (the rows of `TONE_SMOOTH`), the page's setting (`view.tone_smooth()`) marked; a click asks `set_tone_smooth(name)` (ui/main saves it, sets the feed's glide and posts it to the worker). Other modules have no smoothing items.
- **B13** The audio column has `contrast: even` or `contrast: as the theme` (the palette's setting, `even_contrast()`); a click asks `set_even_contrast` for the other and repaints the spectrogram.
- **B14** The layout column ends with one item per place (`places()`), the window's own (`place()`) marked, and `new place (copy of this one)`; a click on another place asks `go_place(name)`, on its own place nothing, on the last `new_place()`.
- **B15** The help is a head line (name, what it measures, how to close) and five cards: look around, sound, layout, mouse, visualizers; every key of B1 is on it as a key cap, its text escaped; the visualizers card names modules as words, not caps.
- **B16** The module column of `spec` has `bands aligned in time`, marked when the page's setting is on (`view.spec_align()`); a click asks `set_spec_align` for the other value (ui/main saves it and posts it to the worker). Other modules have no such item.
- **B17** The module column of `radar` has `left–right map`, marked when the setting is on (`view.radar_map()`); a click asks `view.set_radar_map` for the other value, then `apply_view()` (the radar's box changes shape). Other modules have no such item.

## Rules here
- FLOW-2: requests, not reaches. A key never writes another folder's data.
- Keys that existed keep their meaning (README and the help text list them).

## Done when
- `npm run check:folder ui/controls` passes.
