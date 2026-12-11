# CONTRACT: ui/format/

## Job
Turn numbers into the text and the words the screen shows.

## Owns
- `format.ts` (numbers, escaping), `format_words.ts` (the vocabulary), `format_tempo.ts`

## Publishes (others may use this, and only this)
- `format_num(v, d?) -> string` (old `fmt`: one decimal, "–" for NaN, infinities and below -200), `format_signed(v, d?)` (old `sgn`), `format_pad(s, n)`, `format_parts(text) -> string[]` (a header word in parts), `format_escape(s)` (old `esc`), `format_hz(f)` (old `hz`), `format_mmss(s)`
- `format_key_short(k)` (old `short`: "C major" to "C maj"), `format_key_chord(k)` (old `ck`: "F# minor" to "F#m")
- `format_word_plr(v)`, `format_word_tempo(bpm)`, `format_word_bright(hz)`, `format_word_texture(flatness)`, `format_word_width(side)`
- `format_feels_2x(tempo) -> number`: the double-time tempo when its vote is at least 0.75, else NaN (old `feels2x`)

## Uses
- `shared/`: `BPM_MAX BPM_MIN`, type `t_tempo_view`

## Behaviours (one test each, tests/ui/format/)
- **B1** Every formatter returns what the old function returned for the inputs of `tests/golden/ui_format.test.ts` (key `ui_format.json`).
- **B2** Every word function returns what the old one returned at and around each threshold (`ui_words.json`).
- **B3** When the value is not a finite number (or below -200 for `format_num`), then "–".
- **B4** `format_escape` turns `& < > "` into numeric entities and leaves everything else.
- **B5** `format_feels_2x` is NaN when the tempo is unlocked or doubling would pass `BPM_MAX`.
- **B6** `format_parts` splits at " · " and " + "; a bracket at the end of a piece is a part of its own ("B Aeolian (natural minor)" is "B Aeolian", "natural minor"), one in the middle stays; empty pieces are dropped ("" gives []).

## Rules here
- Pure. No DOM, no state. Each word function is one table of thresholds plus the shared `word` walker (FLOW-4: rows, not branches).

## Done when
- `npm run check:folder ui/format` passes; `tests/golden/ui_format.test.ts` passes with `subject_ui_format.ts` pointed at the folder.
