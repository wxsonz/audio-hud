// ~/.config/audio-hud/layout.json (GET/PUT /layout). Hand-editable.
// The server only checks that `layouts` is an array; the page sanitises.

/* w: your width factor; nerd: only shown in nerd mode */
export type t_slot = { id: string; w: number; nerd?: boolean };

export type t_layout = { name: string; slots: t_slot[] };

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
