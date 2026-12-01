# CONTRACT: ui/surface/

## Job
Own the device-pixel facts of the page: the pixel ratio, the font, canvas sizing and the small drawing helpers every tile shares.

## Owns
- `surface.ts`; the last `dpr`

## Publishes (others may use this, and only this)
- `surface_create(deps) -> t_surface`: `deps = { device_pixel_ratio, theme }`; `t_surface` = `t_surface_view` plus `update()`
- `t_surface.update() -> boolean`: re-read the ratio; true when it changed
- `t_surface.dpr()`, `font(px)`, `fit(canvas)`, `tag(ctx, label)`, `freq_ticks(ctx, w, h)`, `freq_x(f, w)`, `log_row(f, h)` as in `t_surface_view`

## Uses
- `shared/ui_context.ts`: `t_surface_view t_theme_view t_tag`
- `shared/`: `FMIN LOG_SPAN`

## Behaviours (one test each, tests/ui/surface/)
- **B1** `font(10)` at ratio 2 is `20px "JetBrainsMono Nerd Font Mono", "JetBrainsMono NFM", "JetBrains Mono", ui-monospace, monospace` (the face of the Spotify theme).
- **B2** When the canvas css box times the ratio equals its bitmap, then `fit` returns false and leaves it; else it resizes (which clears it) and returns true.
- **B3** `freq_x(20, w)` is 0 and `freq_x(20000, w)` is w; `log_row(20, h)` is `h - 1` and `log_row(20000, h)` is 0.
- **B4** `tag` draws a chip of `bg` at 0.8 alpha behind the text, aligned left, centre or right at x.
- **B5** `freq_ticks` draws ticks and labels at 100, 1k, 10k only.

## Rules here
- The ratio is read through `deps.device_pixel_ratio`, never `window` (tests pass a fake).

## Done when
- `npm run check:folder ui/surface` passes.
