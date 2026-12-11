// ui/tile_chain: the Easy Effects chain tile. The measured transfer curve with
// its coherence, the stack and stream facts, and the hover text.
import type
{
	t_cell, t_chain, t_chain_ee, t_chain_graph, t_chain_plugin,
	t_chain_stream, t_stats, t_tile, t_tile_view,
} from "../../shared/index.ts";
import { FMIN, LOG_SPAN, XF_BANDS } from "../../shared/index.ts";
import type { t_ee_curve, t_tile_deps } from "../../shared/ui_context.ts";
import { lib_clamp, lib_is_finite } from "../../lib/index.ts";
import {
	format_escape, format_hz, format_num, format_signed,
} from "../format/index.ts";
import { face_cell, face_flag } from "../faces/index.ts";

/* the curve's dB axis runs from -CURVE_DB to +CURVE_DB */
const CURVE_DB = 12;

/* plugin names as the tile shows them (others keep _ as spaces) */
const PLUG: Record<string, string> =
{
	bass_enhancer: "bass enh", equalizer: "eq", multiband_compressor: "mb comp",
	compressor: "comp", crystalizer: "crystal", stereo_tools: "stereo",
	bass_loudness: "bass loud", deesser: "de-ess", multiband_gate: "mb gate",
	echo_canceller: "echo c",
};

/* the stack of the chain; null until the first chain message */
function chain_stack(chain: t_chain | null): t_chain_ee | null
{
	return chain?.ee ?? null;
}

/* y of a dB value on the curve: 0 dB in the middle, +-CURVE_DB at the edges */
function chain_y(d: number, H: number, dpr: number): number
{
	const span = lib_clamp(d, -CURVE_DB, CURVE_DB) / CURVE_DB;

	return H / 2 - span * (H / 2 - 2 * dpr);
}

/* the biggest coherent boost or cut: its band, or -1 when there is none */
function chain_biggest(curve: t_ee_curve): { bi: number; bv: number }
{
	/* 1. scan the bands; the largest coherent one (and its sign) wins */
	let bi = -1, bv = 0;

	for (let i = 0; i < XF_BANDS; i++)
	{
		const h = curve.h[i];
		const bigger = Math.abs(h) > Math.abs(bv);

		if (curve.coh[i] > 0.8 && lib_is_finite(h) && bigger)
		{
			bv = h;
			bi = i;
		}
	}
	return { bi, bv };
}

/* what the empty curve says: only in nerd mode, and why it is empty */
function chain_missing_note(deps: t_tile_deps): string
{
	if (deps.view.nerd_level() === 0)
		return "";
	if (deps.player.tap() === "track")
		return "measuring Easy Effects…";
	return "switch to the track tap (a)";
}

/* the measured curve: one segment per pair of bands, opacity from coherence */
function chain_draw_curve(deps: t_tile_deps, curve: t_ee_curve): void
{
	/* 1. the geometry and the colours */
	const ctx = deps.ctx, dpr = deps.surface.dpr(), W = deps.canvas.width;
	const H = deps.canvas.height, accent = deps.theme.roles().accent;
	const X = (f: number): number => deps.surface.freq_x(f, W);
	const Y = (d: number): number => chain_y(d, H, dpr);

	/* 2. the segments */
	ctx.lineWidth = 1.5 * dpr;
	for (let i = 0; i + 1 < XF_BANDS; i++)
	{
		const h0 = curve.h[i], h1 = curve.h[i + 1];

		if (!lib_is_finite(h0) || !lib_is_finite(h1))
			continue;
		const f0 = FMIN * Math.exp((LOG_SPAN * (i + 0.5)) / XF_BANDS);
		const f1 = FMIN * Math.exp((LOG_SPAN * (i + 1.5)) / XF_BANDS);
		const coh = Math.min(curve.coh[i], curve.coh[i + 1]);

		ctx.strokeStyle = deps.theme.rgba(accent, lib_clamp(coh, 0.15, 1));
		ctx.beginPath();
		ctx.moveTo(X(f0), Y(h0));
		ctx.lineTo(X(f1), Y(h1));
		ctx.stroke();
	}

	/* 3. the label on the biggest coherent boost or cut, if it is 0.5 dB up */
	const { bi, bv } = chain_biggest(curve);

	if (bi < 0 || Math.abs(bv) < 0.5)
		return;
	const f = FMIN * Math.exp((LOG_SPAN * (bi + 0.5)) / XF_BANDS);
	const side = bv > 0 ? 9 : -9;

	ctx.font = deps.surface.font(9);
	deps.surface.tag(ctx,
	{
		txt: `${format_signed(bv)} dB @ ${format_hz(f)}`,
		x: lib_clamp(X(f), 34 * dpr, W - 34 * dpr),
		y: Y(bv) + side * dpr,
		col: accent,
		align: "center",
	});
}

/* the chain tile's picture: the grid and axes, then the curve if measured */
function chain_draw(deps: t_tile_deps): void
{
	/* 1. the geometry and the palette */
	const ctx = deps.ctx, dpr = deps.surface.dpr();
	const W = deps.canvas.width, H = deps.canvas.height;
	const roles = deps.theme.roles();
	const X = (f: number): number => deps.surface.freq_x(f, W);
	const Y = (d: number): number => chain_y(d, H, dpr);

	/* 2. the empty frame: rules at -6, 0 and +6 dB, and at 100, 1k, 10k */
	ctx.clearRect(0, 0, W, H);
	ctx.fillStyle = roles.surface1;
	for (const d of [-6, 6])
		ctx.fillRect(0, Math.round(Y(d)), W, Math.max(1, dpr * 0.5));
	ctx.fillStyle = roles.surface2;
	ctx.fillRect(0, Math.round(Y(0)), W, Math.max(1, dpr));
	for (const f of [100, 1000, 10000])
	{
		ctx.fillStyle = roles.surface1;
		ctx.fillRect(Math.round(X(f)), 0, Math.max(1, dpr * 0.5), H);
	}

	/* 3. the axis label, then the curve, or the note while it is missing */
	ctx.font = deps.surface.font(8);
	ctx.fillStyle = roles.muted;
	ctx.textAlign = "left";
	ctx.textBaseline = "top";
	ctx.fillText(`+${CURVE_DB}`, 2 * dpr, 1 * dpr);

	/* no stats yet: the empty frame only, whatever curve the feed holds */
	const curve = deps.feed.stats() === null ? null : deps.feed.ee_curve();

	if (curve === null)
	{
		ctx.fillText(chain_missing_note(deps), 2 * dpr, H / 2 + 4 * dpr);
		return;
	}
	chain_draw_curve(deps, curve);
}

/* the header: preset and heard-minus-track LU ("heard +3.0 LU": the heard
 * stream is 3 LU louder than the track), or the EE state; numbers */
function chain_view(deps: t_tile_deps, s: t_stats): t_tile_view
{
	/* 1. the loudness difference between the heard and the track stream */
	const dsp = deps.feed.dsp_load();
	const heard = dsp.heard;
	const loud_diff = heard && lib_is_finite(heard.I) && lib_is_finite(s.I) ?
		heard.I - (s.I - deps.player.gain_db()) : NaN;
	const lu = lib_is_finite(loud_diff) ?
		` heard ${format_signed(loud_diff)} LU` : "";

	/* 2. the header word from the stack */
	const stack = chain_stack(deps.player.chain());
	const em = stack?.active ?
		`${stack.preset ?? "EE"}${lu}` : `EE ${stack?.state ?? "off"}`;

	/* 3. the one-line numbers: engine ms per hop, its load, the fps */
	const nums = [
		`<i>dsp</i> ${format_num(dsp.dspMs, 2)}<i>ms/hop</i>`,
		`${format_num(dsp.load * 100, 1)}<i>%</i>`,
		`<i>fps</i> ${deps.view.fps()}`,
	];

	return { em: [em], nums, level: 0 };
}

/* the stream's or the sink's format as text: "float32le" to "F32" */
function chain_format_name(f: string): string
{
	return (f || "").replace("float32le", "F32").replace("s32le", "S32")
		.replace("s16le", "S16").replace("s24le", "S24");
}

/* a rate in Hz as kHz: 48000 to 48k, 44100 to 44.1k; 0 to a dash */
function chain_khz(r: number): string
{
	const digits = r % 1000 ? 1 : 0;

	return r ? `${(r / 1000).toFixed(digits)}k` : "–";
}

/* the quantum, with the default struck through when it differs */
function chain_quantum_text(graph: t_chain_graph): string
{
	if (graph.quantum === graph.defaultQuantum)
		return `${graph.quantum}`;
	return `${graph.quantum}<s>≠${graph.defaultQuantum}</s>`;
}

/* the stream's format and rate; the rate struck through if the graph
 * runs at another one */
function chain_src_text(
	stream: t_chain_stream, graph: t_chain_graph | null): string
{
	const fmt = chain_format_name(stream.format);
	const head = `${fmt} ${chain_khz(stream.rate)}`;

	if (!stream.rate || !graph?.rate || stream.rate === graph.rate)
		return head;
	return `${head}<s>→${chain_khz(graph.rate)}</s>`;
}

/* one plugin's flag: a bypassed plugin shows its name with "off" */
function chain_flag(p: t_chain_plugin): t_cell
{
	if (p.bypass)
	{
		return face_flag(
			`<i>${format_escape(PLUG[p.name] ?? p.name)} off</i>`, 3);
	}
	const name = PLUG[p.name] ?? p.name.replace(/_/g, " ");

	return face_flag(format_escape(name), 3);
}

/* the numeric face: stack, stream and sink, then a flag per plugin; the
 * priorities are the old face's (1 headline, 2 detail, 3 deep) */
function chain_cells(deps: t_tile_deps): t_cell[]
{
	/* 1. the chain's parts, the curve, the load and the fps */
	const chain = deps.player.chain();
	const stream = chain?.stream ?? null;
	const graph = chain?.graph ?? null;
	const sink = chain?.sink ?? null;
	const stack = chain_stack(chain);
	const plugins = stack?.plugins ?? [];
	const curve = deps.feed.ee_curve();
	const load = deps.feed.dsp_load().load;
	const tap = deps.feed.stream_status().tap || deps.player.tap();
	const fps = deps.view.fps();

	/* 2. the rows of the stack, the stream and the sink */
	const quantum = graph ? chain_quantum_text(graph) : "–";
	const latency = sink ? `${format_num(sink.latencyMs ?? NaN)}ms` : "";
	const xruns = sink?.xruns ? `<s>${sink.xruns}</s>` : "0";
	const src = stream ? chain_src_text(stream, graph) : "–";
	const sink_fmt = sink ? `${chain_format_name(sink.format)} ` +
		`${chain_khz(sink.rate)}` : "–";
	const align = curve ? format_num(curve.delayMs) : "–";
	const count = plugins.filter((p) => !p.bypass).length;

	const rows: t_cell[] = [
		face_cell("quantum", quantum, latency, 1),
		face_cell("xruns", xruns, "", 1),
		face_cell("src", src, "", 2),
		face_cell("vol", format_num(stream?.volumeDb ?? NaN), "dB", 2),
		face_cell("dsp", format_num(load * 100, 1), "%", 2),
		face_cell("align", align, "ms", 3),
		face_cell("sink", sink_fmt, "", 3),
		face_cell("tap", format_escape(tap), "", 3),
		face_cell("hud", String(fps), "fps", 3),
		face_cell("preset", format_escape(String(stack?.preset ?? "–")), "", 2),
		face_cell("stack", `${count}/${plugins.length}`, "on", 2),
	];

	/* 3. one flag per plugin, in the stack's order */
	return [...rows, ...plugins.map(chain_flag)];
}

/* the hover text: the stack while there is no curve, else the curve at x */
function chain_readout(deps: t_tile_deps, x: number): string
{
	/* 1. the plugins in order, a bypassed one marked (off) */
	const chain = deps.player.chain();
	const stack = chain_stack(chain);
	const names = (stack?.plugins ?? []).map((p) =>
		`${p.name.replace(/_/g, " ")}${p.bypass ? " (off)" : ""}`).join(" → ");
	const curve = deps.feed.ee_curve();

	/* 2. no curve yet: the stack, and that the curve is still measured */
	if (curve === null)
	{
		return `Easy Effects "${stack?.preset ?? "?"}": ${names || "empty"}` +
			" — measuring the curve…";
	}

	/* 3. the band under x, x in device pixels across the canvas */
	const W = deps.canvas.width;
	const f = FMIN * Math.exp((x / W) * LOG_SPAN);
	const at = (Math.log(f / FMIN) / LOG_SPAN) * XF_BANDS;
	const band = lib_clamp(Math.floor(at), 0, XF_BANDS - 1);
	const db = format_signed(curve.h[band]);
	const coh = format_num(curve.coh[band], 2);

	return `Easy Effects at ${format_hz(f)}Hz: ${db} dB · ` +
		`coherence ${coh} (1 = linear EQ, low = dynamics/saturation) · ` +
		`stream alignment ${format_num(curve.delayMs)} ms`;
}

/* the chain tile: one t_tile for id "chain", drawn at the slow rate */
export function tile_chain_create(
	deps_for: (id: string) => t_tile_deps): t_tile[]
{
	/* 1. the chain's deps, then its tile */
	const deps = deps_for("chain");
	const tile: t_tile =
	{
		id: "chain",
		speed: "slow",
		draw: () => chain_draw(deps),
		view: (s) => chain_view(deps, s),
		cells: () => chain_cells(deps),
		readout: (x) => chain_readout(deps, x),
	};

	return [tile];
}
