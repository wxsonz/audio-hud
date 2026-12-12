# CONTRACT: ui/view/

## Job
Hold the user's view choices (nerd level, depth per module, focus, pause, spectrogram tilt, gain and band alignment, the radar's left–right map, beat offset, help) and remember them.

## Owns
- `view.ts`; the localStorage keys `nerd`, `tilt`, `gain`, `offset`, `smooth`, `align`, `radar.map`

## Publishes (others may use this, and only this)
- `view_create(store) -> t_view`: `t_view` = `t_view_view` plus the requests below
- requests: `set_nerd_level(n)`, `next_nerd_level()`, `set_depth(id, d)`, `reset_depths()`, `set_paused(b)`, `toggle_tilt()`, `tone_smooth()` / `set_tone_smooth(name)`, `spec_align()` / `set_spec_align(on)`, `radar_map()` / `set_radar_map(on)`, `reload_look()` (tilt, gain, smoothing and alignment read from the store again), `add_spec_gain_db(d)`, `shift_offset_ms(d)`, `set_fps(n)`, `focus()` / `set_focus(i)`, `help_on()` / `toggle_help()` / `close_help()`
- `hint_seen() -> boolean`, `mark_hint_seen()`: the first-run tip was shown (the `hint` key, saved as `1`)
- `view_max_depth(id) -> number`: 0 for `radar track chain`, else 2

## Uses
- `lib/`: `lib_store_create lib_clamp`
- `shared/ui_context.ts`: `t_view_view`
- `shared/`: `TONE_SMOOTH`

## Behaviours (one test each, tests/ui/view/)
- **B1** When the store holds `nerd=2`, then `nerd_level()` is 2; garbage or missing is 0; the value is clamped to 0..2.
- **B2** When `next_nerd_level()` is called, then the level goes 0 to 1 to 2 to 0 and is saved.
- **B3** When `set_depth(id, d)` is called, then `depth(id)` is `d` limited to `view_max_depth(id)`; `reset_depths()` sets all to 0.
- **B4** When `toggle_tilt()` is called, then `tilt()` flips and is saved as `1`/`0`; the default is true (`tilt` is true unless the store says `0`).
- **B5** When `add_spec_gain_db(6)` is called, then `spec_gain_db()` goes up by 6 and is saved; likewise `shift_offset_ms`.
- **B6** `paused`, `focus`, `help_on`, `fps` start as false, -1, false, 0 and are not saved.
- **B7** When `mark_hint_seen()` is called, then `hint_seen()` is true and the store holds `hint=1`; before, it is false.
- **B8** When `set_tone_smooth(name)` is called, then `tone_smooth()` is that name and the store holds `smooth=<name>`; a name not in `TONE_SMOOTH`, stored or given, reads as the first row (`fast`), the default.
- **B9** When the store's `tilt`, `gain`, `smooth` and `align` change underneath (another window, ui/look) and `reload_look()` is called, then `tilt()`, `spec_gain_db()`, `tone_smooth()` and `spec_align()` read the new values, by the same rules as at start; nothing is written.
- **B10** When `set_spec_align(on)` is called, then `spec_align()` is `on` and the store holds `align=on` or `align=off`; a stored value other than `on`, or none, reads as off, the default.
- **B11** When `set_radar_map(on)` is called, then `radar_map()` is `on` and the store holds `radar.map=on` or `radar.map=off`; any other stored value, or none, reads as off, the default. It is the window's own (the module's shape): not a look key, so `reload_look()` does not read it.

## Rules here
- FLOW-1: nobody else writes these. Callers ask (`controls`), this folder applies.

## Done when
- `npm run check:folder ui/view` passes.
