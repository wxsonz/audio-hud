// A stand-in for the system programs the server starts (pactl, pw-record,
// busctl, ...). The test puts a shell shim per name on PATH; each shim runs:
//   node server_fake_exec.ts <name> <args...>
// It logs the call, then answers from $FAKE_DIR/scenario.json. Nothing here
// touches the real session (PROOF-9).
import { appendFileSync, existsSync, readFileSync, unlinkSync } from "node:fs";

type t_scenario = Record<string, any>;

const [name, ...args] = process.argv.slice(2);
const dir = process.env.FAKE_DIR ?? "";

function scenario(): t_scenario
{
	return JSON.parse(readFileSync(`${dir}/scenario.json`, "utf8"));
}

function say(text: string | Buffer): void
{
	process.stdout.write(text);
}

function pause_ms(ms: number): Promise<void>
{
	return new Promise((resolve) => setTimeout(resolve, ms));
}

async function main(): Promise<void>
{
	appendFileSync(`${dir}/calls.log`, JSON.stringify({ cmd: name, args }) + "\n");
	const sc = scenario();

	if (name === "pactl")
	{
		if (args[0] === "get-default-sink")
			say("alsa_output.test\n");
		else if (args.includes("sinks"))
			say(JSON.stringify(sc.sinks));
		else if (args.includes("sink-inputs"))
			say(JSON.stringify(sc.sink_inputs));
	}
	else if (name === "pw-metadata")
		say(sc.metadata);
	else if (name === "pw-top")
		say(sc.pw_top);
	else if (name === "pw-cli")
		say(sc.pw_cli_nodes);
	else if (name === "pw-dump")
		say(JSON.stringify(sc.pw_dump));
	else if (name === "easyeffects")
		say(sc.ee_bypass);
	else if (name === "busctl")
		say_busctl(sc);
	else if (name === "gdbus")
		await watch(sc);
	else if (name === "pw-record")
	{
		say(Buffer.from(sc.pcm_bytes as number[]));
		await pause_ms(sc.record_keep_ms ?? 0);
	}
}

/* busctl --user --json=short call <dest> <path> <iface> <method> ... */
function say_busctl(sc: t_scenario): void
{
	const dest = args[3];
	const path = args[4];
	const method = args[6];

	if (dest !== "org.kde.KWin")
	{
		say(JSON.stringify(sc.mpris));
		return;
	}
	if (!sc.kwin)
		process.exit(1);
	if (path === "/VirtualDesktopManager")
		say(JSON.stringify({ type: "v", data: [{ type: "s", data: sc.kwin.current }] }));
	else if (path === "/WindowsRunner" && method === "Match")
		say(JSON.stringify({ type: "a(sssida{sv})", data: [[["0_win-1", "audio-hud"]]] }));
	else if (path === "/KWin" && args[8] === "win-1")
	{
		say(JSON.stringify({
			type: "a{sv}",
			data: [{
				resourceClass: { type: "s", data: "chrome-127.0.0.1__-Default" },
				desktops: { type: "as", data: sc.kwin.window_desks },
				minimized: { type: "b", data: false },
			}],
		}));
	}
}

/* gdbus monitor: silent until the test drops $FAKE_DIR/poke_<which>, then
 * prints one line (which = mpris or kwin) */
async function watch(sc: t_scenario): Promise<void>
{
	const is_mpris = args.includes("org.mpris.MediaPlayer2.spotify");
	const poke = `${dir}/poke_${is_mpris ? "mpris" : "kwin"}`;

	for (;;)
	{
		await pause_ms(40);
		if (!existsSync(poke))
			continue;
		unlinkSync(poke);
		if (is_mpris)
			say("/org/mpris/MediaPlayer2: org.freedesktop.DBus.Properties"
				+ ".PropertiesChanged ('org.mpris.MediaPlayer2.Player', {}, [])\n");
		else if (sc.kwin)
			say("/VirtualDesktopManager: org.kde.KWin.VirtualDesktopManager"
				+ ".currentChanged ('x')\n");
	}
}

void main();
