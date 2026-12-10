// server/main.ts: the one wiring file of the server (SHAPE-4): reads the
// environment once, starts each source, lists the routes, listens.
import { homedir } from "node:os";
import { dirname } from "node:path";
import { assets_routes } from "./assets/index.ts";
import { capture_route } from "./capture/index.ts";
import { chain_default_quantum, chain_start } from "./chain/index.ts";
import { config_read } from "./config/index.ts";
import { events_create } from "./events/index.ts";
import { exec_create } from "./exec/index.ts";
import { http_create } from "./http/index.ts";
import { kwin_start } from "./kwin/index.ts";
import { layout_routes } from "./layout/index.ts";
import { look_start } from "./look/index.ts";
import { mpris_start } from "./mpris/index.ts";
import { theme_route, theme_watch } from "./theme/index.ts";
import { tracklog_open, tracklog_routes } from "./tracklog/index.ts";
import {
	update_file_store, update_fetch_tag, update_read_version, update_start,
} from "./update/index.ts";
import { win_start } from "./win/index.ts";
import type { t_route_entry } from "./http/index.ts";

/* 1. the settings, once */
const repo_dir = dirname(import.meta.dirname);
const config = config_read(process.env, process.platform, homedir(), repo_dir);

/* 2. the programs and the open streams; the graph's quantum is only read */
const exec = exec_create();
const events = events_create();
const quantum = await chain_default_quantum(exec);
/* this start's id: a page that sees it change reloads (decision 015); the
 * clock and the pid are read here, in the shell */
events.publish("boot", JSON.stringify({
	id: `${Date.now().toString(36)}-${process.pid}`,
}));
const has_clients = (): boolean => events.client_count() > 0;
/* the update check: asked once a day while a page is connected */
const update = update_start({
	enabled: config.update_check,
	current: update_read_version(config.repo_dir),
	store: update_file_store(config.data_dir),
	fetch_tag: update_fetch_tag,
	now_ms: () => Date.now(),
	publish: (json) => events.publish("update", json),
});
const routes: t_route_entry[] = [
	...assets_routes(config.repo_dir),
	theme_route({
		cache_dir: config.cache_dir,
		app_theme_file: `${config.repo_dir}/data/theme.json`,
	}),
	...layout_routes(config.conf_dir),
	...look_start({
		conf_dir: config.conf_dir,
		publish: (json) => events.publish("look", json),
	}).routes(),
	...tracklog_routes(tracklog_open(config.data_dir)),
	events.route(),
	update.route(),
];

/* 3. the sources: Windows has its own, the rest read D-Bus and PipeWire */
if (config.is_windows)
{
	const win = win_start({
		exec,
		publish: events.publish,
		hudcap_path: config.hudcap_path,
		repo_dir: config.repo_dir,
	});

	events.on_connect(win.refresh);
	routes.push(...win.routes());
}
else
{
	const kwin = kwin_start({ exec, publish: events.publish });

	/* a new client is told "on" at once, before KWin has said anything */
	events.publish("vis", kwin.vis_json());
	const mpris = mpris_start({
		exec,
		publish: events.publish,
		player_name: config.player_name,
		has_clients,
	});
	const chain = chain_start({
		exec,
		publish: events.publish,
		has_clients,
		ee_db: config.ee_db,
		ee_presets: config.ee_presets,
		now: () => Date.now(),
	});

	events.on_connect(kwin.recheck);
	events.on_connect(mpris.refresh);
	events.on_connect(() => void chain.poll_now());
	routes.push(capture_route({
		exec, quantum: () => chain_default_quantum(exec),
	}), kwin.route());
}

/* 4. a page connected: the update check (it does nothing when not due) */
events.on_connect(() => void update.check());

/* 4b. the terminal's colours changed: tell the page */
theme_watch(config.cache_dir, () => events.publish("theme", "{}"));

/* 5. listen, say so (the golden harness waits for this line) */
const server = http_create(config.port, routes);

server.on("listening", () =>
{
	console.log(
		`audio-hud: http://127.0.0.1:${config.port} (quantum ${quantum})`);
});
/* the port is taken (a second instance): say so and exit, or the watchers
 * would keep a server with no listener alive */
server.on("error", (e) =>
{
	console.error(`audio-hud: cannot listen on ${config.port}:`, e.message);
	process.exit(1);
});

/* 6. a stray error is printed, never fatal */
process.on("uncaughtException", (e) => console.error("audio-hud:", e));
process.on("unhandledRejection", (e) => console.error("audio-hud:", e));
