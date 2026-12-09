# CONTRACT: ui/hover/

## Job
Show the hover tooltip: place it, hide it, and ask the canvas under the pointer for its text.

## Owns
- `hover.ts`; the tooltip's visibility and the last pointer position

## Publishes (others may use this, and only this)
- `hover_create(deps) -> t_hover`: `deps = { tip, areas, readouts, canvas_of, dpr, viewport }`; listens to `mousemove` and `mouseleave` on the areas
- `viewport: () => { w, h }` is the window's inner size, read at each placement (added to the stub: the placement must not read `window`)
- `t_hover.show(text, x, y)`, `t_hover.hide()`, `t_hover.visible() -> boolean`, `t_hover.refresh()` (re-ask for the last pointer position), `t_hover.pause(on)` (while a module is arranged)

## Uses
- nothing from other folders (the readouts come in as `deps`)

## Behaviours (one test each, tests/ui/hover/)
- **B1** When the pointer moves over a `.mod` or the lane, then the module's readout is asked with the pointer position in device pixels relative to that module's canvas, and the answer is shown near the pointer.
- **B2** When the text is empty, then the tooltip is hidden.
- **B3** The tooltip sits 14 px right and above the pointer; when it would leave the window it flips left or below; it never goes off the top-left.
- **B4** When the pointer leaves the areas, then the tooltip hides.
- **B5** `refresh()` does nothing when the tooltip is hidden (the stats loop calls it at 10 Hz).
- **B6** When the tooltip shows a tip of the controls (`show`), then `refresh()` leaves it until it is hidden or the pointer moves.
- **B7** While `pause(true)`, a pointer move or leave changes nothing and `refresh()` asks nothing; a tip shown with `show` stays.

## Rules here
- Knows no tile by name: modules are found by `data-m` (or `lane`), the text comes from `deps.readouts[id]`.

## Done when
- `npm run check:folder ui/hover` passes.
