// ~/.config/audio-hud/layout.json (GET/PUT /layout). Hand-editable.
// The server only checks that `layouts` is an array; the page sanitises.

/* w: your size factor (width, or height when vertical); nerd: only shown in
	nerd mode */
export type t_slot = { id: string; w: number; nerd?: boolean };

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
