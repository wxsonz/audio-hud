// A page of fake elements for the layout tests: #main, its 4 lines, #parking
// and the 13
// module elements, with class toggles, flex-grow, a size and appendChild that
// moves.
import type { t_dom } from "../../../ui/page/index.ts";
import { MODULE_IDS } from "../../../ui/layout/layout_defs.ts";

export type t_fake_el =
{
	id: string;
	classes: Set<string>;
	style: { flexGrow: string; width: string; height: string };
	/* the css size the element reports (only #main's is read) */
	clientWidth: number;
	clientHeight: number;
	parentElement: t_fake_el | null;
	children: t_fake_el[];
	classList:
	{
		toggle: (name: string, on: boolean) => void;
		contains: (name: string) => boolean;
	};
	appendChild: (child: t_fake_el) => void;
};

export function fake_el(id: string): t_fake_el
{
	/* 1. the element, whose methods act on itself */
	const el: t_fake_el = {
		id,
		classes: new Set<string>(),
		style: { flexGrow: "", width: "", height: "" },
		clientWidth: 0,
		clientHeight: 0,
		parentElement: null,
		children: [],
		classList:
		{
			contains: (name) => el.classes.has(name),
			toggle(name, on)
			{
				if (on)
					el.classes.add(name);
				else
					el.classes.delete(name);
			},
		},
		appendChild(child)
		{
			const old = child.parentElement;

			if (old)
				old.children = old.children.filter((c) => c !== child);
			child.parentElement = el;
			el.children.push(child);
		},
	};

	return el;
}

export type t_fake_page =
{
	dom: t_dom;
	main: t_fake_el;
	lines: t_fake_el[];
	parking: t_fake_el;
	el: (id: string) => t_fake_el;
};

export function fake_page(): t_fake_page
{
	/* 1. one element per module, tiles by id */
	const main = fake_el("main");
	const lines = [0, 1, 2, 3].map((i) => fake_el(`line${i}`));
	const parking = fake_el("parking");
	const mods = new Map<string, t_fake_el>();
	const tiles: Record<string, { sec: t_fake_el }> = {};

	for (const id of MODULE_IDS)
		mods.set(id, fake_el(id));
	for (const id of MODULE_IDS)
	{
		if (id !== "spec" && id !== "radar")
			tiles[id] = { sec: mods.get(id) as t_fake_el };
	}

	/* 2. the dom the owner reads */
	const dom = {
		main, lines, parking, spec_wrap: mods.get("spec"),
		radar_wrap: mods.get("radar"), tiles,
	} as unknown as t_dom;

	for (const line of lines)
		main.appendChild(line);
	return {
		dom, main, lines, parking, el: (id) => mods.get(id) as t_fake_el,
	};
}
