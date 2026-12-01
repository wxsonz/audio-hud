// ui/faces: pure packing of a face's cells into columns, rows and a font size.
// Moved from hud.ts lines 1034, 1318-1325, 1337-1389 (vlen, colsW .. plan).
import { lib_clamp } from "../../lib/index.ts";

export type t_pack_rows = { cols: number; rows: number };

export type t_plan_input =
{
	id: string;
	mode: string;
	prios: number[];
	lens: number[];
	w: number;
	h: number;
	key: string;
};

export type t_plan =
{
	key: string;
	mode: string;
	lens: number[];
	shown: number[];
	cols: number;
	px: number;
	pic: number[];
	face: number[];
};

/* type floor 10 px: content yields, never the type */
const FLOOR = 10;
const CAP = 13;
/* width of one character in em, line height in em, column gap in em */
const CHW = 0.61;
const LH = 1.25;
const GAP = 1.1;
const MIN_PIC: Record<string, number> = {
	loud: 56, rhythm: 64, tone: 56, bal: 70, stereo: 52, chain: 44, func: 62,
	scale: 54,
};
/* round pictures: beside their text in full mode */
export const FACE_ROUND: ReadonlySet<string> = new Set(["harm", "neck"]);

/* the text a reader sees: tags dropped, each entity one character */
export function face_visible_length(html: string): number
{
	return html.replace(/<[^>]+>/g, "").replace(/&[a-z#0-9]+;/g, "x").length;
}

/* grid width in em: per-column max-content + gaps */
export function face_cols_width(lens: number[], c: number): number
{
	let w = (c - 1) * GAP;

	for (let j = 0; j < c; j++)
	{
		let m = 0;

		for (let i = j; i < lens.length; i += c)
			m = Math.max(m, lens[i]);
		w += m * CHW;
	}
	return w;
}

export function face_pack_fill(
	lens: number[], w: number, h: number): { cols: number; px: number }
{
	let best = { cols: 1, px: 0 };

	for (let c = 1; c <= Math.min(4, lens.length); c++)
	{
		const by_h = h / (Math.ceil(lens.length / c) * LH);
		const px = Math.min(by_h, w / face_cols_width(lens, c));

		if (px > best.px + 0.2)
			best = { cols: c, px };
	}
	return best;
}

export function face_pack_rows(
	lens: number[], w: number, px: number): t_pack_rows | null
{
	let best: t_pack_rows | null = null;

	for (let c = 1; c <= Math.min(4, lens.length); c++)
	{
		if (face_cols_width(lens, c) * px > w)
			continue;
		const rows = Math.ceil(lens.length / c);

		if (!best || rows < best.rows)
			best = { cols: c, rows };
	}
	return best;
}

/* the indexes of the cells whose priority is at most max_p */
function up_to(prios: number[], max_p: number): number[]
{
	return prios.map((p, j) => (p <= max_p ? j : -1)).filter((j) => j >= 0);
}

function pick(lens: number[], ix: number[]): number[]
{
	return ix.map((j) => lens[j]);
}

/* width of the round or wide picture beside the text (side mode) */
function picture_width(input: t_plan_input): number
{
	const { id, mode, w, h } = input;

	if (mode === "num")
		return 0;
	if (FACE_ROUND.has(id))
		return Math.min(h, w * 0.55);
	if (id === "track")
		return Math.min(h, w * 0.48);
	return w * 0.56;
}

/* num and side: the text fills a box beside (or over) the picture */
function plan_flat(input: t_plan_input): t_plan
{
	const { mode, prios, lens, w, h, key } = input;
	const base = { key, mode, lens };
	const num = mode === "num";

	/* 1. the picture's width, so the text's width */
	const pic_w = picture_width(input);
	const fw = num ? w : w - pic_w - 6;
	let last: t_plan | null = null;

	/* 2. the most cells that still reach the type floor */
	for (const max_p of [3, 2, 1])
	{
		const sh = up_to(prios, max_p);

		/* a tile may have no headline cells: keep the smallest non-empty set */
		if (!sh.length)
			continue;
		const r = face_pack_fill(pick(lens, sh), fw, h);

		last = {
			...base, shown: sh, cols: r.cols, px: lib_clamp(r.px, 7.5, CAP),
			pic: [0, 0, pic_w, h], face: [w - fw, 0, fw, h],
		};
		if (r.px >= FLOOR)
			return last;
	}

	/* 3. none reached the floor: the last try, or an empty face */
	if (last)
		return last;
	return {
		...base, shown: [], cols: 1, px: CAP,
		pic: [0, 0, num ? 0 : w, h], face: [0, 0, num ? w : 0, h],
	};
}

/* stack: the picture on top, the text takes only the rows it needs */
function plan_stack(input: t_plan_input): t_plan
{
	const { id, mode, prios, lens, w, h, key } = input;
	const base = { key, mode, lens };

	/* 1. the picture keeps half the tile at least */
	const max_face = Math.max(0, Math.min(h - (MIN_PIC[id] ?? 50), h * 0.5));

	/* 2. the largest type and the most cells that fit in max_face */
	for (const px of [11, 10])
	{
		for (const max_p of [3, 2, 1])
		{
			const sh = up_to(prios, max_p);

			if (!sh.length)
			{
				return {
					...base, shown: [], cols: 1, px,
					pic: [0, 0, w, h], face: [0, h, w, 0],
				};
			}
			const r = face_pack_rows(pick(lens, sh), w, px);

			if (!r)
				continue;
			const fh = Math.ceil(r.rows * px * LH) + 2;

			if (fh <= max_face)
			{
				return {
					...base, shown: sh, cols: r.cols, px,
					pic: [0, 0, w, h - fh - 3], face: [0, h - fh, w, fh],
				};
			}
		}
	}

	/* 3. nothing fits: headline cells only, the type shrinks to the box */
	let sh = up_to(prios, 1);

	if (!sh.length)
		sh = up_to(prios, 2).length ? up_to(prios, 2) : up_to(prios, 3);
	const r = face_pack_fill(pick(lens, sh), w, max_face);

	return {
		...base, shown: sh, cols: r.cols, px: lib_clamp(r.px, 7.5, CAP),
		pic: [0, 0, w, h - max_face - 3], face: [0, h - max_face, w, max_face],
	};
}

export function face_plan(input: t_plan_input): t_plan
{
	if (input.mode !== "stack")
		return plan_flat(input);
	return plan_stack(input);
}
