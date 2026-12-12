// The shapes that cross the folders of the terminal front end (tui/,
// decision 016): the screen as a grid of cells, a picture as pixels and
// texts, a module's box, a key. No DOM types here.

/* A picture is drawn on a canvas stand-in in device pixels: one cell of the
 * terminal is CELL_W x CELL_H of them (1:2, so a pixel is square), and a
 * row of cells is 9 css px high, the row of the tiles' small labels. */
export const CELL_W = 12;
export const CELL_H = 24;
export const TUI_DPR = CELL_H / 9;

/* how a cell shows the picture: 1x2 half blocks, 2x2 quadrants, 2x3
 * sextants, 2x4 octants, or 2x4 braille dots */
export const GLYPH_SETS = ["sext", "oct", "quad", "half", "braille"] as const;
export type t_glyph_set = typeof GLYPH_SETS[number];

/* a colour is 0xRRGGBB; COLOUR_OWN is the terminal's own fg or bg */
export const COLOUR_OWN = -1;
export const ATTR_BOLD = 1;
export const ATTR_DIM = 2;

/* The screen, or a part of it: one entry per cell, row after row.
 * ch: the code point; 0 = the right half of a wide character before it. */
export type t_grid =
{
	cols: number;
	rows: number;
	ch: Uint32Array;
	fg: Int32Array;
	bg: Int32Array;
	attr: Uint8Array;
};

/* a rectangle of cells on the screen */
export type t_box = { col: number; row: number; cols: number; rows: number };

/* a picture's pixels: RGBA, straight alpha, row after row; alpha 0 where
 * nothing was drawn (the terminal's own background shows there) */
export type t_pixels = { w: number; h: number; data: Uint8ClampedArray };

/* one text a picture wrote, already on the picture's cell grid */
export type t_raster_text =
{
	col: number;
	row: number;
	text: string;
	fg: number;
	bold: boolean;
};

/* a run of text in one style */
export type t_run = { text: string; fg: number; attr: number };

/* what the keyboard or the mouse said */
export type t_key =
	| { t: "key"; name: string }
	| { t: "mouse"; kind: "move" | "down" | "up" | "wheel_up" | "wheel_down";
		col: number; row: number; button: number };

/* the colours the frame is written in, from the theme's roles */
export type t_tui_colours =
{
	fg: number;
	dim: number;
	hot: number;
	warn: number;
	bad: number;
	line: number;
};
