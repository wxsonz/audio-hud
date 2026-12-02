// ui/audio_clock: read one /pcm stream, cut it into whole stereo frames, and
// retry after 1 s while it is still wanted.
import type { t_clock_deps, t_pump } from "./audio_clock_types.ts";

/* bytes of one stereo f32 frame */
const FRAME_BYTES = 8;
const RETRY_MS = 1000;

/* append `value` to the carried bytes; hand the whole frames to the pump and
 * return the partial frame left over */
function clock_pump_feed(
	p: t_pump, carry: Uint8Array, value: Uint8Array): Uint8Array
{
	/* 1. carry + new bytes */
	let buf = value;

	if (carry.length)
	{
		buf = new Uint8Array(carry.length + value.length);
		buf.set(carry);
		buf.set(value, carry.length);
	}
	/* 2. whole frames out, the rest carried */
	const frames = Math.floor(buf.length / FRAME_BYTES);

	if (frames)
		p.on_chunk(new Float32Array(buf.slice(0, frames * FRAME_BYTES).buffer));
	return buf.slice(frames * FRAME_BYTES);
}

/* one connection: until the stream ends, fails, or is no longer wanted */
async function clock_pump_once(deps: t_clock_deps, p: t_pump): Promise<void>
{
	let reader: { cancel: () => Promise<void> } | null = null;

	try
	{
		/* 1. open, and tell the page which tap and sink answered */
		const res = await deps.fetch_pcm(p.url);

		if (!res.ok || !res.body)
			throw new Error(`http ${res.status}`);
		const rd = res.body.getReader();

		reader = rd;
		/* a newer start replaced this pump while it connected: its status
		 * must not follow the newer one's (the cleanup closes the body) */
		if (!p.alive())
			throw new Error("replaced");
		let desc = res.headers.get("x-sink-desc") ?? "";

		try
		{
			desc = decodeURIComponent(desc);
		}
		catch
		{
			/* keep raw */
		}
		p.status({
			state: "live",
			tap: res.headers.get("x-tap"),
			sink: res.headers.get("x-sink"),
			desc,
		});
		/* 2. read until done */
		let carry: Uint8Array = new Uint8Array(0);

		while (p.alive())
		{
			const { value, done } = await rd.read();

			/* a newer start may have replaced this pump while it waited */
			if (done || !value || !p.alive())
				break;
			carry = clock_pump_feed(p, carry, value);
		}
	}
	catch
	{
		/* server restarting or sink missing: the caller retries */
	}
	try
	{
		await reader?.cancel();
	}
	catch
	{
		/* already closed */
	}
}

export async function clock_pump(deps: t_clock_deps, p: t_pump): Promise<void>
{
	while (p.alive())
	{
		await clock_pump_once(deps, p);
		if (!p.alive())
			return;
		p.status({ state: "reconnecting" });
		await deps.sleep_ms(RETRY_MS);
	}
}
