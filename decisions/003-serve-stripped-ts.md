# 003 The browser gets type-stripped `.ts` modules, not an esbuild bundle

Status: accepted
Date: 2026-12-01

## Context
TS-1 names esbuild for the browser bundle. Today `server.ts` strips types on request (`node:module` `stripTypeScriptTypes`) and the page imports modules directly. The Windows launcher runs a portable Node with no `npm install`; the README promises no runtime dependencies.

## Choice
Breaks TS-1 ("esbuild for the browser bundle"): keep serving `.ts` files with types stripped. `server/assets` serves `/ui/*`, `/dsp/*`, `/shared/*`, `/lib/*` from an allow-list; imports carry `.ts` and the browser fetches those URLs. The worker is `new Worker("/ui/audio_clock/worker_entry.ts", { type: "module" })`. `npm run build` is `tools/check/browser_graph.ts`: it walks the import graph from the page and the worker and proves every file strips, every import resolves, and nothing outside the four browser folders or any `node:` module is reached. `tsconfig` has `erasableSyntaxOnly`, so what Node strips is exactly what TypeScript allows.

## Why
- No dependency (SHAPE-6): esbuild would give a bundle and minifying we do not need on localhost, and it needs a platform binary on Windows.
- The bytes the tests import are the bytes the browser runs: no build output to go stale (SHAPE-7).
- Cost, measured here (stripTypeScriptTypes, 20 runs, Node 26.10): `hud.ts` 125 KB in 13.6 ms, `dsp.ts` 73 KB in 6.1 ms, everything about 22 ms per page load; about 45 module requests to 127.0.0.1. No bundle step to cache. Re-measure in the browser if load time ever matters (PROOF-7).
Revisit if the module count passes about 150 or a dependency is added.
