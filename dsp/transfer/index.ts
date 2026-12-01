// dsp/transfer: Easy Effects transfer curve from the pre-EE and post-EE
// streams.
// Moved from dsp.ts lines 1303-1383 (class Transfer). Contract: CONTRACT.md.

export type t_transfer = { readonly kind: "transfer" };

export type t_transfer_result =
{
	h: Float32Array;
	coh: Float32Array;
	delayMs: number;
};

export function transfer_create(): t_transfer
{
	throw new Error("not built yet");
}

export function transfer_push_a(x: t_transfer, pcm: Float32Array): void
{
	throw new Error("not built yet");
}

export function transfer_push_b(x: t_transfer, pcm: Float32Array): void
{
	throw new Error("not built yet");
}

export function transfer_update(x: t_transfer): t_transfer_result | null
{
	throw new Error("not built yet");
}
