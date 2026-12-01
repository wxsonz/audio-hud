// The code the transfer golden runs against: dsp/transfer/index.ts.
// The golden itself (transfer.test.ts) must not change.
import {
	transfer_create,
	transfer_push_a,
	transfer_push_b,
	transfer_update,
} from "../../dsp/transfer/index.ts";
import type {
	t_transfer,
	t_transfer_result,
} from "../../dsp/transfer/index.ts";

export type t_subject_transfer = t_transfer;

export function subject_transfer_create(): t_subject_transfer
{
	return transfer_create();
}

export function subject_transfer_push_a(
	x: t_subject_transfer, f: Float32Array): void
{
	transfer_push_a(x, f);
}

export function subject_transfer_push_b(
	x: t_subject_transfer, f: Float32Array): void
{
	transfer_push_b(x, f);
}

export function subject_transfer_update(
	x: t_subject_transfer): t_transfer_result | null
{
	return transfer_update(x);
}
