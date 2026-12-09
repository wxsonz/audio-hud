# CONTRACT: ui/arrange/

## Job
Arrange the modules with the pointer: the centre of a module carries it, an edge resizes it, every step shown at once (decision 012).

## Owns
- `arrange.ts` (listeners, the one press going on), `arrange_zone.ts` (pure: zone, landing, labels)

## Publishes (others may use this, and only this)
- `arrange_create(deps) -> t_arrange`: `deps = { main, layout, hover, viewport, later }`
- `t_arrange.install(win)`: `pointerdown/move/up/cancel` and `lostpointercapture` on `#main`, Escape (capture phase) on `win`; `t_arrange.active() -> boolean`
- pure: `zone_of(x, y, box, inner) -> t_zone`, `inner_sides(box, main)`, `drop_of(ux, uy, cells, held) -> t_drop | null`, `drop_key(drop)`, `drop_label(drop, title, target_title)`, `size_label(title, cell)`; `EDGE_PX DROP_EDGE DRAG_PX`

## Uses
- `ui/layout`: `t_layout_ui` (`freeze snapshot restore arrange cells hold overlay def defs`), `GRID`, `glide_box`, `glide_from`, `t_side`
- `ui/hover` through `deps.hover` (`show hide pause`)

## Behaviours (one test each, tests/ui/arrange/)
- **B1** `zone_of`: within `EDGE_PX` (or a quarter of a small module) of an edge that is not the border of `#main` is that edge; anywhere else is the centre.
- **B2** `drop_of`: over another module's centre is a swap; within `DROP_EDGE` of its side is an insert on that side; over the carried module's own place, or nothing, is null.
- **B3** Hovering a module marks it: `grab` in the centre, `edge-<side>` near a movable edge; leaving clears it.
- **B4** A press that moves under `DRAG_PX` is a click: no layout call.
- **B5** Past `DRAG_PX` on the centre, the layout is frozen, the module is `held` (fixed, following the pointer), the hover is paused; each new landing restores the board at the press and makes one `arrange` (swap, or insert; an insert the target is too small for is a swap), shows its cell on the overlay and its label; letting go keeps it, clears `held`, glides the module into its cell and leaves the label for `LABEL_MS`.
- **B6** Past `DRAG_PX` on an edge, the edge moves as many units as the pointer has travelled: each new unit restores the board and makes one `resize` to it (it pushes modules at their least along); the label gives the size in units.
- **B7** Escape or a cancelled pointer during a drag restores the layout from before the press (a dealt layout is dealt again); a drag let go over its own place does too.

## Rules here
- Every change goes through `ui/layout` edits (FLOW-1). No layout math here: only where the pointer is.

## Done when
- `npm run check:folder ui/arrange` passes.
