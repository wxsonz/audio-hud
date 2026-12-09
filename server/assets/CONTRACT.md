# CONTRACT: server/assets/

## Job
Serve the page and the browser's TypeScript modules with their types stripped.

## Owns
- `assets.ts`

## Publishes (others may use this, and only this)
- `assets_routes(repo_dir) -> t_route_entry[]`: `GET /` (ui/page/index.html), `GET /ui/*`, `/dsp/*`, `/shared/*`, `/lib/*`, `GET /icon.svg` (data/icon.svg, `image/svg+xml`, the bytes as they are)

## Uses
- `server/http`: `t_route_entry`

## Behaviours (one test each, tests/server/assets/)
- **B1** When `/` is asked, then 200, `text/html; charset=utf-8`, `cache-control: no-store`, the bytes of `ui/page/index.html`.
- **B2** When `/ui/x/y.ts` exists, then 200, `text/javascript; charset=utf-8`, the file with TypeScript types stripped (`node:module` `stripTypeScriptTypes`).
- **B3** When a `.css` file below `ui/` is asked, then it is sent as `text/css`.
- **B4** When the path has `..`, a NUL, or ends in anything but `.ts` or `.css`, then 404.
- **B5** When the folder is not `ui`, `dsp`, `shared` or `lib` (for example `server/main.ts`), then 404: server code never leaves the machine's browser.
- **B6** When a file is missing, then 404; when it cannot be stripped (syntax error), then 500; both `cache-control: no-store`.
- **B7** When `/icon.svg` is asked, then 200, `image/svg+xml`, `cache-control: no-store`, the bytes of `data/icon.svg` unchanged; when the file is missing, then 404.

## Rules here
- Allow-list, not block-list. `shared/ui_context.ts` and every `.ts` below `ui/` is served; nothing else. The icon is the one file outside those folders, and only that path.

## Done when
- `npm run check:folder server/assets` passes.
