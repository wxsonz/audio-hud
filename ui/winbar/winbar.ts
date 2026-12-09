// ui/winbar: the lane as the Windows title bar. /win answers 200 only on
// Windows; the buttons carry their command in data-w. Contract: CONTRACT.md.

export type t_winbar_deps =
{
	fetch: (url: string, init?: RequestInit) => Promise<{ ok: boolean }>;
	app: HTMLElement;
	lane: HTMLElement;
	controls: HTMLElement;
};

/* the song title, the artist, the buttons and the menu button keep their own
	mouse use */
const KEEP_OUT = "#lTitle, #lArtist, #winctl, #menuBtn";

/* a POST to /win; a failed one is ignored, as before */
function winbar_command(deps: t_winbar_deps, cmd: string): void
{
	void deps.fetch(`/win?cmd=${cmd}`, { method: "POST" }).catch(() => null);
}

/* the lane drags, maximises on double-click, and the buttons send data-w */
function winbar_wire(deps: t_winbar_deps): void
{
	/* 1. drag on a primary press outside the title, artist and buttons */
	deps.lane.addEventListener("mousedown", (e: MouseEvent) =>
	{
		const t = e.target as Element;

		if (e.button !== 0 || t.closest(KEEP_OUT))
			return;
		winbar_command(deps, "drag");
	});
	/* 2. double-click maximises, with the same exclusions */
	deps.lane.addEventListener("dblclick", (e: MouseEvent) =>
	{
		const t = e.target as Element;

		if (!t.closest(KEEP_OUT))
			winbar_command(deps, "max");
	});
	/* 3. a button with data-w sends its command */
	deps.controls.addEventListener("click", (e: MouseEvent) =>
	{
		const b = (e.target as Element).closest<HTMLElement>("[data-w]");
		const cmd = b?.dataset.w;

		if (cmd !== undefined)
			winbar_command(deps, cmd);
	});
}

/* true when the window is ours; anything but a 200 leaves the lane alone */
export async function winbar_start(deps: t_winbar_deps): Promise<boolean>
{
	/* 1. ask the server; a 404 (Linux) or a failed request ends here */
	const probe = await deps.fetch("/win").catch(() => null);

	if (probe?.ok !== true)
		return false;
	/* 2. style the window as a title bar and clip it once */
	deps.app.classList.add("winui");
	winbar_command(deps, "clip");
	/* 3. wire drag, double-click and the buttons */
	winbar_wire(deps);
	return true;
}
