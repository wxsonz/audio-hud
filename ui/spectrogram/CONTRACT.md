# CONTRACT: ui/spectrogram/

## Job
Draw the spectrogram: keep the history of dB columns and paint it as a scrolling heatmap with its frequency axis.

## Owns
- `spectrogram.ts`, `spectrogram_paint.ts`; the column history ring (`HCOLS` = 4096 columns of `ROWS` values) and the pending count

## Publishes (others may use this, and only this)
- `spectrogram_create(deps) -> t_spectrogram`: `t_spectrogram` = `t_drawer` (id `spec`, speed `fast`) plus the requests below
- `t_spectrogram.add_columns(cols: t_cols)`: append to the ring, count them as pending
- `t_spectrogram.add_gap(n)`: append `n` silent columns (-300 dB); used when `first_hop` jumps; at most `HCOLS`
- `t_spectrogram.resize()`: rebuild the row tables for the canvas size and repaint everything; `redraw()`: repaint (palette, gain or tilt changed); `draw_axis()`

## Uses
- `shared/ui_context.ts`: views
- `shared/`: `ROWS FMIN FMAX LOG_SPAN HOP RATE`, `t_cols`
- `dsp/theory`: `theory_note_of`
- `ui/format`: `format_hz format_signed format_num`

## Behaviours (one test each, tests/ui/spectrogram/)
- **B1** When columns arrive, then `draw` shifts the canvas left by the pending count and paints only the new columns; when pending is at least the width, then it repaints the whole canvas.
- **B2** A pixel's colour is the maximum dB of the rows it covers, plus tilt (per-Hz density when `tilt()` is off) and the gain, scaled over -90..-6 dB into the palette lookup table; the `stereo` palette colours by direction and darkens by level.
- **B3** When the canvas is resized, then the history survives: columns are re-read from the ring, newest at the right edge; columns older than the ring read as background.
- **B4** The axis draws lines at 50 100 200 500 1k 2k 5k 10k with chips, skipping labels closer than 12 px.
- **B5** `readout(x, y)` gives `Hz · note ±cents · dB (per 1/26 oct, pink-flat | per Hz) · s ago`.
- **B6** `add_gap(n)` followed by columns paints the gap as background.

## Rules here
- FLOW-1: only this folder writes the history. The ring and the row tables live in the `t_spectrogram` object.

## Done when
- `npm run check:folder ui/spectrogram` passes.
