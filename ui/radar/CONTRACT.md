# CONTRACT: ui/radar/

## Job
Draw the 360 degree stereo radar: bands as arcs by direction and level, with a fading trail; with its left–right map on, also each band as a dash by balance and pitch.

## Owns
- `radar.ts`, `radar_map.ts` (pure: the map's plot, dashes, dots and background)

## Publishes (others may use this, and only this)
- `radar_create(deps) -> t_radar_ui`: `t_radar_ui` = `t_drawer` (id `radar`, speed `fast`) plus `resize()`
- `t_radar_ui.resize()`: size both canvases square to their css height (ui/layout fits the radar box: side by side or vertical), or to the box's css width and height with the map on, and redraw the background rings and labels (and the map's)

## Uses
- `shared/ui_context.ts`: views
- `shared/`: `RADAR_BANDS RADAR_FLOOR RADAR_MAP_SHARE FMIN LOG_SPAN`
- `lib/`: `lib_clamp lib_ease`
- `ui/format`: `format_hz format_signed format_num`

## Behaviours (one test each, tests/ui/radar/)
- **B1** Each frame fades the old trail with `destination-out` at `ease(dt, 0.16)`, then draws each band with radius above 1 px as an arc: radius `clamp((lev + gain - (-66)) / 60, 0, 1) * R`, angle from `atan2(x, y)`, spread `max(0.05, (1 - focus) * pi)`.
- **B2** With the `stereo` palette the arc colour is `dir_rgb(x, y)`, else the band's frequency colour.
- **B3** The background has rings at -54 -42 -30 -18 -6 dB, 8 spokes, and the FRONT / BACK / L / R labels (short labels under 260 css px).
- **B4** `readout(x, y)` names the nearest arc within 14 px: `Hz · centre | n° L/R · phase · dB`, else the explanation text.
- **B5** `radar_display()` is not used here: the trail itself is the smoothing (as before).
- **B6** With the map on (`view.radar_map()`), the canvas is cut in two: the square first (at the top of a high canvas, at the left of a wide one, centred across, its side at most the long side / (1 + `RADAR_MAP_SHARE`)), the map in the rest; the square's trail, arcs and labels stay in the square. With the map off the whole canvas is the square, as before.
- **B7** The map's part fades at `ease(dt, 0.5)`, after the square's own fade: it shows where a sound has been in the last second.
- **B8** On the map each band is a dash: across at its balance `x` (-1 hard left, +1 hard right, kept inside the plot), at its own row (band 0 at the bottom), half-width `max(0.03, (1 - y) / 2) / 2` of the plot (in phase short, no phase half the plot, out of phase all of it), alpha `frac * (1 - 0.6 * width share)` (`frac` as the arc's radius), in the arc's colour (B2); a band under 4 % of the level scale is not drawn.
- **B9** A band out of phase (`y < 0`) is drawn dotted: dots of 3 css px with gaps of 3 (a broken line says so in any palette).
- **B10** The map's background: its two edges and a middle line, a rule and a name at 100, 1k and 10k Hz, and `L`, `left · right by pitch`, `R` over the plot.
- **B11** `readout(x, y)` on the map names the band of the row under the pointer (the line of B4) when it is above the floor, else the map's explanation text.
- **B12** `resize()` with the map on sizes both canvases to the box's css width and height; off, square to the css height (B6).

## Rules here
- Reads `feed.radar()` (raw arrays), `view.spec_gain_db()`, `view.radar_map()` and `theme`; writes only its canvases.

## Done when
- `npm run check:folder ui/radar` passes.
