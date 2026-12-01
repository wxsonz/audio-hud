// dsp/transfer: Easy Effects transfer curve from the pre-EE and post-EE
// streams.
// Moved from dsp.ts lines 1303-1383 (class Transfer). Contract: CONTRACT.md.
export {
	transfer_create,
	transfer_push_a,
	transfer_push_b,
	transfer_update,
} from "./transfer.ts";
export type { t_transfer, t_transfer_result } from "./transfer.ts";
