// ui/nowplaying: the public face of the player, the audio chain and the
// capture source. Contract: CONTRACT.md.
export { nowplaying_create } from "./nowplaying.ts";
export type
{
	t_events_source, t_nowplaying, t_nowplaying_deps,
} from "./nowplaying.ts";
export
{
	nowplaying_gain_db, nowplaying_source_query,
} from "./nowplaying_rules.ts";
