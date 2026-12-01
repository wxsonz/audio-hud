// Synthetic test signals (interleaved stereo Float32 at 48 kHz) and a helper
// that feeds an engine in chunks. The generators live with the goldens.
export * from "../golden/signals.ts";

/* push a signal in chunks of `chunk` frames, as the worker would */
export function feed(
	push: (pcm: Float32Array) => void, sig: Float32Array,
	chunk = 4096): void
{
	for (let i = 0; i < sig.length; i += chunk * 2)
		push(sig.subarray(i, Math.min(sig.length, i + chunk * 2)));
}
