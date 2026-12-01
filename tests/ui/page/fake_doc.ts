// A stand-in for the browser document, built from index.html by its tags
// only (no DOM library in the project). It keeps a log of every write, so a
// test can see whether a function touched the page (PROOF-9).
export type t_fake = {
	tag: string;
	id: string;
	classes: string[];
	attrs: Record<string, string>;
	parent: t_fake | null;
	kids: t_fake[];
	textContent: string;
	innerHTML: string;
	classList: {
		contains: (name: string) => boolean;
		toggle: (name: string, on?: boolean) => boolean;
	};
	getContext: (kind: string) => object;
	querySelector: (sel: string) => t_fake | null;
};

export type t_fake_page = {
	doc: Document;
	log: string[];
	by_id: (id: string) => t_fake | null;
	query: (el: t_fake, sel: string) => t_fake | null;
};

const VOID = new Set(["meta", "link", "br", "img", "input", "hr"]);

function parse_attrs(rest: string): Record<string, string>
{
	const attrs: Record<string, string> = {};

	for (const m of rest.matchAll(/([\w-]+)(?:="([^"]*)")?/g))
		attrs[m[1]] = m[2] ?? "";
	return attrs;
}

function make_el(
	tag: string, attrs: Record<string, string>, parent: t_fake | null,
	log: string[]): t_fake
{
	/* 1. the element's own state, then the element with its writes logged */
	const label = attrs.id ? `${tag}#${attrs.id}` : tag;
	const state = { text: "", html: "" };
	const el: t_fake = {
		tag,
		id: attrs.id ?? "",
		classes: (attrs.class ?? "").split(" ").filter((c) => c !== ""),
		attrs,
		parent,
		kids: [],
		get textContent(): string
		{
			return state.text;
		},
		set textContent(v: string)
		{
			state.text = v;
			log.push(`${label}.textContent`);
		},
		get innerHTML(): string
		{
			return state.html;
		},
		set innerHTML(v: string)
		{
			state.html = v;
			log.push(`${label}.innerHTML`);
		},
		classList: {
			contains: (name: string) => el.classes.includes(name),
			toggle: (name: string, on?: boolean) =>
			{
				const want = on ?? !el.classes.includes(name);

				el.classes = el.classes.filter((c) => c !== name);
				if (want)
					el.classes.push(name);
				log.push(`${label}.class ${name} ${want}`);
				return want;
			},
		},
		getContext: () => ({}),
		querySelector: (sel: string) => query(el, sel),
	};
	return el;
}

function all_under(el: t_fake): t_fake[]
{
	const out: t_fake[] = [];

	for (const kid of el.kids)
		out.push(kid, ...all_under(kid));
	return out;
}

/* one compound part of a selector: `tag`, `.class` or `tag.class` */
function matches(el: t_fake, part: string): boolean
{
	const [tag = "", ...classes] = part.split(".");

	if (tag !== "" && el.tag !== tag)
		return false;
	return classes.every((c) => el.classes.includes(c));
}

/* a descendant selector: the last part matches el, the others its ancestors */
function selects(el: t_fake, parts: string[]): boolean
{
	if (!matches(el, parts[parts.length - 1]))
		return false;
	let k = parts.length - 2;
	let node = el.parent;

	while (k >= 0 && node)
	{
		if (matches(node, parts[k]))
			k--;
		node = node.parent;
	}
	return k < 0;
}

function query(root: t_fake, sel: string): t_fake | null
{
	const parts = sel.trim().split(/\s+/);

	return all_under(root).find((el) => selects(el, parts)) ?? null;
}

/* the page as index.html describes it; `html` is the file's text */
export function fake_page(html: string): t_fake_page
{
	/* 1. read the tags into a tree, closing an element at its end tag */
	const log: string[] = [];
	const root = make_el("#document", {}, null, log);
	const stack: t_fake[] = [root];
	const text = html.replace(/<!--[\s\S]*?-->/g, "");

	for (const m of text.matchAll(/<(\/?)([a-zA-Z][\w-]*)([^>]*)>/g))
	{
		const [, close, tag, rest] = m;

		if (close === "/")
		{
			const at = stack.map((e) => e.tag).lastIndexOf(tag);

			if (at > 0)
				stack.length = at;
			continue;
		}
		const parent = stack[stack.length - 1];
		const el = make_el(tag, parse_attrs(rest), parent, log);

		parent.kids.push(el);
		if (!VOID.has(tag))
			stack.push(el);
	}
	/* 2. the document: lookups by id and by selector */
	const doc = {
		getElementById: (id: string) =>
			all_under(root).find((e) => e.id === id) ?? null,
		querySelector: (sel: string) => query(root, sel),
	};
	return {
		doc: doc as unknown as Document,
		log,
		by_id: (id: string) => all_under(root).find((e) => e.id === id) ?? null,
		query,
	};
}
