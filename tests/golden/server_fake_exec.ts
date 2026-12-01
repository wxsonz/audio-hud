// A stand-in for the system programs the server starts (pactl, pw-record,
// busctl, ...). The test puts a shell shim per name on PATH; each shim runs:
//   node server_fake_exec.ts <name> <args...>
// It logs the call, then answers from $FAKE_DIR/scenario.json. Nothing here
// touches the real session (PROOF-9).
import { appendFileSync, existsSync, readFileSync, unlinkSync } from "node:fs";

type t_kwin = { current: string; window_desks: string[] };

type t_scenario =
{
	sinks: unknown;
	sink_inputs: unknown;
	metadata: string;
	pw_top: string;
	pw_cli_nodes: string;
	pw_dump: unknown;
	pcm_bytes: number[];
	ee_bypass: string;
	mpris: unknown;
	kwin: t_kwin | null;
	record_keep_ms?: number;
};

const [name, ...args] = process.argv.slice(2);
const dir = process.env.FAKE_DIR ?? "";

function scenario(): t_scenario
{
	const text = readFileSync(`${dir}/scenario.json`, "utf8");

	return JSON.parse(text) as t_scenario;
}

function say(text: string | Buffer): void
{
	process.stdout.write(text);
}

function say_json(value: unknown): void
{
	say(JSON.stringify(value));
}

function pause_ms(ms: number): Promise<void>
{
	return new Promise((resolve) => setTimeout(resolve, ms));
}

function say_pactl(sc: t_scenario): void
{
	if (args[0] === "get-default-sink")
		say("alsa_output.test\n");
	else if (args.includes("sinks"))
		say_json(sc.sinks);
	else if (args.includes("sink-inputs"))
		say_json(sc.sink_inputs);
}

/* the answers of org.kde.KWin, by object path */
function say_kwin(kwin: t_kwin | null): void
{
	/* 1. which object is asked */
	const path = args[4];
	const method = args[6];
	const info = (data: unknown): void =>
	{
		say_json({ type: "a{sv}", data: [data] });
	};

	if (!kwin)
		process.exit(1);
	if (path === "/VirtualDesktopManager")
		say_json({ type: "v", data: [{ type: "s", data: kwin.current }] });
	else if (path === "/WindowsRunner" && method === "Match")
		say_json({ type: "a(sssida{sv})", data: [[["0_win-1", "audio-hud"]]] });
	else if (path === "/KWin" && args[8] === "win-1")
		info({
			resourceClass: { type: "s", data: "chrome-127.0.0.1__-Default" },
			desktops: { type: "as", data: kwin.window_desks },
			minimized: { type: "b", data: false },
		});
}

/* busctl --user --json=short call <dest> <path> <iface> <method> ... */
function say_busctl(sc: t_scenario): void
{
	if (args[3] === "org.kde.KWin")
		say_kwin(sc.kwin);
	else
		say_json(sc.mpris);
}

/* gdbus monitor: silent until the test drops $FAKE_DIR/poke_<which>, then
 * prints one line (which = mpris or kwin) */
async function watch(): Promise<void>
{
	/* 1. which program this is, and the file that wakes it */
	const is_mpris = args.includes("org.mpris.MediaPlayer2.spotify");
	const poke = `${dir}/poke_${is_mpris ? "mpris" : "kwin"}`;
	const changed = "org.freedesktop.DBus.Properties.PropertiesChanged";
	const current = "org.kde.KWin.VirtualDesktopManager.currentChanged";

	for (;;)
	{
		await pause_ms(40);
		if (!existsSync(poke))
			continue;
		unlinkSync(poke);
		if (is_mpris)
			say(`/org/mpris/MediaPlayer2: ${changed} ('player', {}, [])\n`);
		else
			say(`/VirtualDesktopManager: ${current} ('x')\n`);
	}
}

async function main(): Promise<void>
{
	/* 1. log the call, read the scenario */
	const call = JSON.stringify({ cmd: name, args });

	appendFileSync(`${dir}/calls.log`, `${call}\n`);
	const sc = scenario();

	/* 2. answer as the program would */
	if (name === "pactl")
		say_pactl(sc);
	else if (name === "pw-metadata")
		say(sc.metadata);
	else if (name === "pw-top")
		say(sc.pw_top);
	else if (name === "pw-cli")
		say(sc.pw_cli_nodes);
	else if (name === "pw-dump")
		say_json(sc.pw_dump);
	else if (name === "easyeffects")
		say(sc.ee_bypass);
	else if (name === "busctl")
		say_busctl(sc);
	else if (name === "gdbus")
		await watch();
	else if (name === "pw-record")
	{
		say(Buffer.from(sc.pcm_bytes));
		await pause_ms(sc.record_keep_ms ?? 0);
	}
}

void main();
