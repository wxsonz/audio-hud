// What the fake system programs answer. Shapes copied from the real tools'
// output (pactl -f json, pw-metadata, pw-top, busctl --json=short).
import { mkdirSync, writeFileSync } from "node:fs";

const volume = (pct: number, db: string): Record<string, unknown> => ({
	"front-left": { value: 39321, value_percent: `${pct}%`, db },
	"front-right": { value: 39321, value_percent: `${pct}%`, db },
});

const sinks = [
	{
		index: 1, name: "easyeffects_sink", description: "Easy Effects Sink",
		sample_specification: "float32le 2ch 48000Hz",
	},
	{
		index: 2, name: "alsa_output.test", description: "Test Speakers",
		sample_specification: "s32le 2ch 48000Hz",
	},
];

const sink_inputs = [
	{
		index: 7, sink: 1, corked: false,
		sample_specification: "float32le 2ch 48000Hz",
		volume: volume(60, "-13.31 dB"),
		properties: { "application.name": "Spotify", "node.name": "spotify" },
	},
	{
		index: 8, sink: 1, corked: false,
		sample_specification: "float32le 2ch 48000Hz",
		volume: volume(100, "0.00 dB"),
		properties: { "application.name": "Discord", "node.name": "discord" },
	},
	{
		index: 9, sink: 2, corked: true,
		sample_specification: "float32le 2ch 48000Hz",
		volume: volume(100, "0.00 dB"),
		properties: {
			"application.name": "audio-hud", "node.name": "audio-hud-track",
		},
	},
];

const metadata = [
	"Found \"settings\" metadata 31",
	"update: id:0 key:'clock.rate' value:'48000' type:''",
	"update: id:0 key:'clock.allowed-rates' value:'[ 44100 48000 ]' type:''",
	"update: id:0 key:'clock.quantum' value:'256' type:''",
	"",
].join("\n");

const pw_top_header =
	"S   ID  QUANT   RATE    WAIT    BUSY   W/Q   B/Q  ERR  FORMAT  NAME";
const pw_top_row = "45    256  48000  11.0us   9.0us  0.02  0.01";
const pw_top_tail = "S32LE 2 48000 alsa_output.test";
const pw_top = [
	pw_top_header,
	`R   ${pw_top_row}    3  ${pw_top_tail}`,
	pw_top_header,
	`R   ${pw_top_row}    5  ${pw_top_tail}`,
	"",
].join("\n");

const pw_cli_nodes = [
	"\tid 70, type PipeWire:Interface:Node/3",
	"\t\tnode.name = \"ee_soe_equalizer#0\"",
	"\tid 71, type PipeWire:Interface:Node/3",
	"\t\tnode.name = \"ee_soe_compressor#0\"",
	"\tid 72, type PipeWire:Interface:Node/3",
	"\t\tnode.name = \"ee_soe_output_level\"",
	"",
].join("\n");

function port(id: number, node: number, dir: string, ch: string): unknown
{
	return {
		id, type: "PipeWire:Interface:Port",
		info: {
			direction: dir,
			props: { "node.id": node, "audio.channel": ch },
		},
	};
}

const pw_dump = [
	{
		id: 10, type: "PipeWire:Interface:Node",
		info: { props: { "node.name": "audio-hud-apps-1" } },
	},
	port(11, 10, "input", "FL"), port(12, 10, "input", "FR"),
	{
		id: 20, type: "PipeWire:Interface:Node",
		info: { props: {
			"node.name": "spotify", "application.name": "Spotify",
			"media.class": "Stream/Output/Audio",
		} },
	},
	port(21, 20, "output", "FL"), port(22, 20, "output", "FR"),
	{
		id: 30, type: "PipeWire:Interface:Node",
		info: { props: {
			"node.name": "discord", "application.name": "Discord",
			"media.class": "Stream/Output/Audio",
		} },
	},
	port(31, 30, "output", "MONO"),
];

export function mpris(status: string, position_us: number): unknown
{
	/* 1. the GetAll answer of a playing Spotify */
	return {
		type: "a{sv}",
		data: [{
			PlaybackStatus: { type: "s", data: status },
			Position: { type: "x", data: position_us },
			Metadata: { type: "a{sv}", data: {
				"mpris:trackid": { type: "o", data: "/com/spotify/track/abc" },
				"mpris:length": { type: "t", data: 200000000 },
				"xesam:title": { type: "s", data: "Test Song" },
				"xesam:artist": { type: "as", data: ["Artist A", "Artist B"] },
				"xesam:album": { type: "s", data: "Album" },
				"mpris:artUrl": {
					type: "s", data: "https://example.test/a.jpg",
				},
			} },
		}],
	};
}

/* the 16 raw bytes a fake pw-record sends: 2 stereo f32 frames */
const pcm_bytes = Array.from({ length: 16 }, (_, i) => i * 16 + 1);

export function base_scenario(): Record<string, unknown>
{
	return {
		sinks, sink_inputs, metadata, pw_top, pw_cli_nodes, pw_dump, pcm_bytes,
		ee_bypass: "2\n",
		mpris: mpris("Playing", 42000000),
		kwin: null,
		record_keep_ms: 0,
	};
}

/* Easy Effects settings on disk: a loaded preset and one bypassed plugin */
export function write_easy_effects(root: string): void
{
	mkdirSync(`${root}/ee_db`, { recursive: true });
	mkdirSync(`${root}/ee_presets`, { recursive: true });
	writeFileSync(`${root}/ee_db/easyeffectsrc`,
		"[Presets]\nlastLoadedOutputPreset=Test Preset\n");
	const plugins = "[soe][Equalizer#0]\nbypass=true\n\n"
		+ "[soe][Equalizer#1]\nbypass=false\n";

	writeFileSync(`${root}/ee_db/equalizerrc`, plugins);
	const order = ["equalizer#0", "compressor#0"];

	writeFileSync(`${root}/ee_presets/Test Preset.json`,
		JSON.stringify({ output: { plugins_order: order } }));
}
