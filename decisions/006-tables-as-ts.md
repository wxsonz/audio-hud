# 006 Tuned tables stay typed TS arrays, not CSV

Status: accepted
Date: 2026-12-01

## Context
FLOW-4 says numbers someone tunes live in `data/*.csv` with a doc, loaded at start. In audio-hud the tables (`BAL`, `WIDTH_BANDS`, `PRIOR`, `PROGRESSIONS`, `MODES`, chord templates, the module width tables, the explanation words of the functions tile) are read by the engine in a Worker, by the page, and by `node --test`.

## Choice
Breaks FLOW-4's CSV default on purpose: the tables are `const` TS arrays in the folder that uses them (`shared/tables.ts` when more than one folder reads them), typed, with units in their comments and a row in `shared/FIELDS.md`. Thresholds buried in DSP code (for example "0.5 s", "35 dB") stay constants named in place; moving them to a table is a later, measured change.

## Why
A CSV would need a parser and an async load before the worker can start, in three environments, to hold about 100 rows that change a few times a year. The tables are pinned by goldens (`shared_constants.json`, `theory_names.json`), which catches an accidental edit. Revisit if a table grows past a few hundred rows or a user wants to edit one without code.
