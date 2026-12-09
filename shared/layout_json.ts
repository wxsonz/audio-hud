// ~/.config/audio-hud/layout.json (GET/PUT /layout). Hand-editable.
// The server only checks that `layouts` is an array; the page sanitises.

/* a module's place on the board of a hand-arranged layout: whole grid units
	(GRID = 24 each way) from the top left, side-by-side frame (decision 012) */
export type t_grid_cell = { x: number; y: number; w: number; h: number };

/* w: your size factor (width, or height when vertical); nerd: only shown in
	nerd mode; cell: its place once the layout is arranged by hand (every
	slot has one, or none has) */
export type t_slot =
	{ id: string; w: number; nerd?: boolean; cell?: t_grid_cell };

/*
 * vertical: true = top to bottom, false = side by side; absent = auto: top
 * to bottom while the module area is taller than it is wide.
 * lines: 2..4 rows (side by side) or columns (vertical) the shown modules are
 * dealt into, in slot order, as evenly as they go; absent = 1.
 */
export type t_layout =
{
	name: string;
	slots: t_slot[];
	vertical?: boolean;
	lines?: number;
};

/* which apps the capture listens to: all, only these, all but these */
export type t_sources =
{
	mode: "all" | "only" | "except";
	/* app names, lower case */
	apps: string[];
};

export type t_layout_file =
{
	cur: number;
	layouts: t_layout[];
	sources?: t_sources;
};
