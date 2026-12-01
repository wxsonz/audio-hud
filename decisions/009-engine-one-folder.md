# 009 dsp/engine is one folder, split into files along its section seams

Status: accepted
Date: 2026-12-01

## Context
The old `Engine` class is 840 lines of state and methods. Its sections (per-sample meters, spectra per hop, rhythm, harmony, outputs) share one clock (`n`, `hops`), one ring buffer and call each other (`onsetFrame` calls `slow`, `push` calls `hop`).

## Choice
One job ("analyse PCM on the audio clock"), so one folder `dsp/engine/`, with a `t_engine` state object and free functions split into six files at the old section comments (`engine_state`, `engine_loudness`, `engine_spectrum`, `engine_rhythm`, `engine_harmony`, `engine_view`). The pure parts that have no engine state become their own folders: `dsp/fft`, `dsp/theory`, `dsp/transfer`. Field names keep their spelling (decision 004).

## Why
SHAPE-1 and CODE-2: split by idea, along the seams that exist, never finer. Five engine folders would each need the others' state and would publish internals (SHAPE-3). The goldens (`tests/golden/engine_*.json`, byte for byte per 100 ms chunk) are the proof that the move changed nothing (PROOF-3).
