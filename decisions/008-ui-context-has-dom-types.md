# 008 shared/ui_context.ts is DOM-typed

Status: accepted
Date: 2026-12-01

## Context
SHAPE-4 puts every shared type in one place, and `shared/` is imported by the server, the worker and the page. The views the ui folders give each other mention `HTMLCanvasElement` and `CanvasRenderingContext2D`.

## Choice
Breaks "shared/ has no DOM" for one file: `shared/ui_context.ts` is DOM-typed, left out of the node and worker tsconfigs, and importable only by `ui/` and the tests (a check, `no_cross`, enforces it). Every other file of `shared/` stays free of DOM and `node:` types.

## Why
The alternative is a second shared folder for ui types, or duck-typed canvas interfaces that hide what the tiles really call. One file with a clear rule is smaller than either.
