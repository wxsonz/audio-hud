# CONTRACT: ui/theme/

## Job
Hold the colours: the theme roles, the heatmap palettes and the colour mappings built from them.

## Owns
- `theme.ts` (roles, `apply`, scheme choice), `theme_palettes.ts` (palette stops from roles, the lookup table), `theme_colour.ts` (`hex`, `rgba`, direction and frequency colours)

## Publishes (others may use this, and only this)
- `theme_create(deps) -> t_theme`: `deps = { store, root_style, prefers_dark, on_change }`; `t_theme` = `t_theme_view` plus the setters below
- `t_theme.apply(roles)`: take a roles object (merged over `APP_DEFAULT`), set the CSS variables, rebuild palettes and colours, call `on_change`
- `t_theme.resolve(json_text)`: parse a `/theme` reply, pick `schemes.single`, else dark or light by `prefers_dark`, else the first, else `app`; restore the saved palette for that source; `apply`
- `t_theme.next_palette() -> string`, `t_theme.set_palette(name)`: cycle `theme flame magma ice viridis spectral mono stereo`; saved per source (`palette.ghostty` / `palette.app`)
- `theme_hex(h) -> number[]`, `theme_rgba(h, a) -> string`: pure (old `hex`, `rgba`)
- constants `APP_DEFAULT`, `PALETTE_NAMES`

## Uses
- `lib/`: `lib_clamp lib_store_create`
- `shared/ui_context.ts`: `t_theme_view`
- `shared/`: `RADAR_BANDS`

## Behaviours (one test each, tests/ui/theme/)
- **B1** `theme_hex` and `theme_rgba` give what the old `hex` and `rgba` gave (`tests/golden/ui_theme.test.ts`).
- **B2** When `apply` is called, then `--bg --fg --dim --line --hot --bad --warn --panel --selbg --selfg` are set on the root, and `on_change` runs once.
- **B3** `ok()`, `warn()`, `bad()` are the roles green, yellow, red; accent is never returned for them (colour grammar, PLAN.md).
- **B4** When the palette is `theme`, then the 6 stops are built from `bg surface2 blue accent yellow fg` as before; `viridis` stays fixed.
- **B5** `dir_rgb(0, 1)` is the `fg` colour and `dir_rgb(-1, 0)` the `blue` role colour (full focus), as before; `freq_rgb` runs red, yellow, cyan.
- **B6** When `resolve` gets bad JSON, then the defaults stay and nothing throws.
- **B7** When the scheme source changes between ghostty and app, then the saved palette of the new source is used.

## Rules here
- `dir_rgb` and `freq_rgb` return a shared scratch array (as before, a hot path); callers read it at once. The scratch arrays live in the `t_theme` object, not at module level.
- No fetching and no timer: the page calls `resolve` when `/theme` changes (decision 007).

## Done when
- `npm run check:folder ui/theme` passes; `tests/golden/ui_theme.test.ts` passes with `subject_ui_theme.ts` pointed at the folder.
