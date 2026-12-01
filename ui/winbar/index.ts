// ui/winbar: the lane as the Windows title bar.
// Moved from hud.ts lines 2052-2065. Contract: CONTRACT.md.

export type t_winbar_deps =
{
	fetch: (url: string, init?: RequestInit) => Promise<{ ok: boolean }>;
	app: HTMLElement;
	lane: HTMLElement;
	controls: HTMLElement;
};

export function winbar_start(deps: t_winbar_deps): Promise<boolean>
{
	throw new Error("not built yet");
}
