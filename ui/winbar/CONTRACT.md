# CONTRACT: ui/winbar/

## Job
On Windows, make the lane the window's title bar: drag, maximise and the three window buttons.

## Owns
- `winbar.ts`

## Publishes (others may use this, and only this)
- `winbar_start(deps) -> Promise<boolean>`: asks `/win`; when the server answers 200, adds the `winui` class, asks for the clip, and wires drag, double-click and buttons; true on Windows, false elsewhere

## Uses
- nothing from other folders

## Behaviours (one test each, tests/ui/winbar/)
- **B1** When `/win` answers 404 (Linux), then nothing is wired and the result is false.
- **B2** When it answers 200, then `app` gets `winui`, `POST /win?cmd=clip` is sent once, a left mouse-down on the lane (not on the title, artist or buttons) sends `drag`, a double-click sends `max`, a button with `data-w` sends that command.
- **B3** A failing request is ignored.
- **B4** When it answers 200, then a mouse-down or a double-click on `#menuBtn` (the lane's menu button) does not start a drag or a maximise.

## Rules here
- Cannot be run on Linux: test with fake `fetch` and plain event objects.

## Done when
- `npm run check:folder ui/winbar` passes.
