// ui/lane: the empty state. Nothing plays and nothing is heard, or the capture
// has not started: then a calm line says what to do. Pure: the page passes
// what it knows (the player, the level, the stream, the source and the tap).
import type { t_sources } from "../../shared/index.ts";
import type { t_stream_state } from "../../shared/ui_context.ts";

/* a spectrum level at or under this is silence (the -70 dB of "heard") */
export const EMPTY_LEVEL_DB = -70;

export type t_empty_input =
{
	playing: boolean;
	/* the latest spectrum level in dB; null before any stats arrived */
	level: number | null;
	stream: t_stream_state;
	sources: t_sources;
	/* the tap the page asks for: "track" or "heard" */
	tap: string;
};

export type t_empty = { on: boolean; sub: string };

/* what is listened to, in words a person reads */
function empty_heard(input: t_empty_input): string
{
	/* 1. the apps the user picked, not the tap */
	if (input.sources.mode !== "all")
		return "the apps you picked (f to change)";
	/* 2. the tap point, then the sink's own description when known */
	const words = input.tap === "heard"
		? "what you hear" : "what plays before Easy Effects";
	const desc = input.stream.desc;

	return desc ? `${words} · ${desc}` : words;
}

export function lane_empty(input: t_empty_input): t_empty
{
	/* 1. silent: no level yet, or not above the heard threshold (NaN too) */
	const silent = input.level === null || !(input.level > EMPTY_LEVEL_DB);
	const live = input.stream.track === "live";

	/* 2. the line shows when nothing plays and the capture is silent or
		not started */
	return {
		on: !input.playing && (!live || silent),
		sub: `listening to: ${empty_heard(input)}`,
	};
}
