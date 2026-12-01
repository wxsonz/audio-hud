// server/mpris: the player's state over MPRIS, published as `now`.
// Contract: CONTRACT.md. The code lives in mpris.ts.
export type { t_mpris, t_mpris_deps } from "./mpris.ts";
export { mpris_now_key, mpris_read_now, mpris_start } from "./mpris.ts";
