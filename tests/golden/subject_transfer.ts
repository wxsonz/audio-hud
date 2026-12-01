// The code the transfer golden runs against. When dsp/transfer is built, only
// this file changes (point it at dsp/transfer/index.ts); the golden must not.
import { Transfer } from "../../dsp.ts";

export type t_transfer = Transfer;

export function subject_transfer_create(): t_transfer
{
	return new Transfer();
}

export function subject_transfer_push_a(x: t_transfer, f: Float32Array): void
{
	x.pushA(f);
}

export function subject_transfer_push_b(x: t_transfer, f: Float32Array): void
{
	x.pushB(f);
}

export function subject_transfer_update(x: t_transfer):
	{ h: Float32Array; coh: Float32Array; delayMs: number } | null
{
	return x.update();
}
