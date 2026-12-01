// server/mpris: the player's state over MPRIS, published as `now`.
// Moved from server.ts lines 64-120, 204-205. Contract: CONTRACT.md.
import type { t_exec } from "../exec/index.ts";
import type { t_now } from "../../shared/index.ts";

export type t_mpris_deps =
{
	exec: t_exec;
	publish: (name: "now", json_text: string) => void;
	player_name: string;
	has_clients: () => boolean;
};

export type t_mpris = { refresh: () => void };

export function mpris_start(deps: t_mpris_deps): t_mpris
{
	throw new Error("not built yet");
}

export function mpris_read_now(
	exec: t_exec, player_name: string): Promise<t_now>
{
	throw new Error("not built yet");
}

export function mpris_now_key(n: t_now): string
{
	throw new Error("not built yet");
}
