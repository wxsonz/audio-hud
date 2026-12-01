// A page of fake elements for the layout tests: #main, #parking and the 13
// module elements, with class toggles, flex-grow and appendChild that moves.
import type { t_dom } from "../../../ui/page/index.ts";
import { MODULE_IDS } from "../../../ui/layout/layout_defs.ts";

export type t_fake_el =
{
	id: string;
	classes: Set<string>;
	style: { flexGrow: string };
	parentElement: t_fake_el | null;
	children: t_fake_el[];
	classList: { toggle: (name: string, on: boolean) => void };
	appendChild: (child: t_fake_el) => void;
};

export function fake_el(id: string): t_fake_el
{
	/* 1. the element, whose methods act on itself */
	const el: t_fake_el = {
		id,
		classes: new Set<string>(),
		style: { flexGrow: "" },
		parentElement: null,
		children: [],
		classList:
		{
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
	parking: t_fake_el;
	el: (id: string) => t_fake_el;
};

export function fake_page(): t_fake_page
{
	/* 1. one element per module, tiles by id */
	const main = fake_el("main");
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
		main, parking, spec_wrap: mods.get("spec"),
		radar_wrap: mods.get("radar"), tiles,
	} as unknown as t_dom;

	return { dom, main, parking, el: (id) => mods.get(id) as t_fake_el };
}
