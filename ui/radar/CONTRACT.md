# CONTRACT: ui/radar/

## Job
Draw the 360 degree stereo radar: bands as arcs by direction and level, with a fading trail.

## Owns
- `radar.ts`

## Publishes (others may use this, and only this)
- `radar_create(deps) -> t_radar_ui`: `t_radar_ui` = `t_drawer` (id `radar`, speed `fast`) plus `resize()`
- `t_radar_ui.resize()`: size both canvases square to their css height (ui/layout fits the radar box: side by side or vertical) and redraw the background rings and labels

## Uses
- `shared/ui_context.ts`: views
- `shared/`: `RADAR_BANDS RADAR_FLOOR FMIN LOG_SPAN`
- `lib/`: `lib_clamp lib_ease`
- `ui/format`: `format_hz format_signed format_num`

## Behaviours (one test each, tests/ui/radar/)
- **B1** Each frame fades the old trail with `destination-out` at `ease(dt, 0.16)`, then draws each band with radius above 1 px as an arc: radius `clamp((lev + gain - (-66)) / 60, 0, 1) * R`, angle from `atan2(x, y)`, spread `max(0.05, (1 - focus) * pi)`.
- **B2** With the `stereo` palette the arc colour is `dir_rgb(x, y)`, else the band's frequency colour.
- **B3** The background has rings at -54 -42 -30 -18 -6 dB, 8 spokes, and the FRONT / BACK / L / R labels (short labels under 260 css px).
- **B4** `readout(x, y)` names the nearest arc within 14 px: `Hz · centre | n° L/R · phase · dB`, else the explanation text.
- **B5** `radar_display()` is not used here: the trail itself is the smoothing (as before).

## Rules here
- Reads `feed.radar()` (raw arrays), `view.spec_gain_db()` and `theme`; writes only its canvases.

## Done when
- `npm run check:folder ui/radar` passes.
