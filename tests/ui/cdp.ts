// The project's own DevTools helper (TS-7): start a headless Chromium, open a
// page, evaluate in it, wait for an expression, send keys and clicks. No
// Playwright or Puppeteer: Node's WebSocket speaks the protocol directly.
import { spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";

/* the browser's flags; --disable-extensions always (TS-7) */
const FLAGS = [
	"--headless=new", "--disable-extensions", "--no-first-run",
	"--no-default-browser-check", "--disable-gpu", "--mute-audio",
	"--remote-debugging-port=0", "--window-size=1700,800",
];
/* a cold CI runner can take over 10 s to bring Chromium up the first time */
const LAUNCH_MS = 30_000;
const LAUNCH_TRIES = 2;
const CALL_MS = 10_000;

type t_msg =
{
	id?: number;
	method?: string;
	params?: Record<string, unknown>;
	result?: unknown;
	error?: { message: string };
	sessionId?: string;
};
type t_thrown = { text: string; exception?: { description?: string } };
type t_waiter = { resolve: (v: unknown) => void; reject: (e: Error) => void };

export type t_browser =
{
	proc: ChildProcess;
	dir: string;
	ws: WebSocket;
	next_id: number;
	waiting: Map<number, t_waiter>;
	/* events by session id ("" for the browser itself) */
	on_event: Map<string, (msg: t_msg) => void>;
};

export type t_page =
{
	browser: t_browser;
	target: string;
	session: string;
	/* console errors, uncaught exceptions and failed loads, as text */
	errors: string[];
};

/* one protocol call; the answer's result, or a thrown error */
export function cdp_call(
	b: t_browser, method: string, params: Record<string, unknown> = {},
	session = ""): Promise<unknown>
{
	/* 1. send with a fresh id; the reader settles the promise */
	const id = ++b.next_id;
	const msg: t_msg = { id, method, params };

	if (session)
		msg.sessionId = session;
	return new Promise((resolve, reject) =>
	{
		const timer = setTimeout(
			() => reject(new Error(`cdp: no answer to ${method}`)), CALL_MS);

		b.waiting.set(id, {
			resolve: (v) =>
			{
				clearTimeout(timer);
				resolve(v);
			},
			reject: (e) =>
			{
				clearTimeout(timer);
				reject(e);
			},
		});
		b.ws.send(JSON.stringify(msg));
	});
}

/* the ws:// address Chromium prints on stderr once it listens */
function cdp_address(proc: ChildProcess): Promise<string>
{
	return new Promise((resolve, reject) =>
	{
		/* 1. give up after LAUNCH_MS or when it exits */
		let text = "";
		const timer = setTimeout(
			() => reject(new Error(`chromium did not start:\n${text}`)),
			LAUNCH_MS);

		/* 2. read stderr until the line is there */
		proc.stderr?.on("data", (d: Buffer) =>
		{
			text += d.toString();
			const m = /DevTools listening on (ws:\/\/\S+)/.exec(text);

			if (!m)
				return;
			clearTimeout(timer);
			resolve(m[1]);
		});
		proc.on("exit", () => reject(new Error(`chromium exited:\n${text}`)));
	});
}

export async function cdp_launch(): Promise<t_browser>
{
	for (let i = 1; ; i++)
	{
		/* 1. a launch that fails has already been killed whole */
		try
		{
			return await cdp_launch_once();
		}
		catch (e)
		{
			/* 2. so it can be tried again, up to LAUNCH_TRIES */
			if (i >= LAUNCH_TRIES)
				throw e;
			console.error(`cdp: launch ${i} failed, again: ${e}`);
		}
	}
}

/* kill Chromium's whole process group and drop its profile */
function cdp_kill(proc: ChildProcess, dir: string): void
{
	try
	{
		process.kill(-(proc.pid ?? 0), "SIGKILL");
	}
	catch
	{
		proc.kill("SIGKILL");
	}
	rmSync(dir, { recursive: true, force: true });
}

async function cdp_launch_once(): Promise<t_browser>
{
	/* 1. Chromium on a throwaway profile, in its own process group; if it
	   never answers, it is killed here, or it keeps the test run alive */
	const dir = mkdtempSync(`${tmpdir()}/audio-hud-cdp-`);
	const args = [...FLAGS, `--user-data-dir=${dir}`, "about:blank"];
	const proc = spawn("chromium", args,
		{ stdio: ["ignore", "ignore", "pipe"], detached: true });
	let ws: WebSocket;

	try
	{
		ws = new WebSocket(await cdp_address(proc));
	}
	catch (e)
	{
		cdp_kill(proc, dir);
		throw e;
	}
	const b: t_browser = {
		proc, dir, ws, next_id: 0, waiting: new Map(), on_event: new Map(),
	};

	/* 2. answers settle their call; events go to their session */
	ws.addEventListener("message", (ev: MessageEvent) =>
	{
		const msg = JSON.parse(String(ev.data)) as t_msg;
		const w = msg.id === undefined ? undefined : b.waiting.get(msg.id);

		if (w)
		{
			b.waiting.delete(msg.id ?? 0);
			if (msg.error)
				w.reject(new Error(msg.error.message));
			else
				w.resolve(msg.result);
			return;
		}
		b.on_event.get(msg.sessionId ?? "")?.(msg);
	});
	try
	{
		await new Promise((resolve, reject) =>
		{
			ws.addEventListener("open", resolve);
			ws.addEventListener("error",
				() => reject(new Error("cdp: no socket")));
		});
	}
	catch (e)
	{
		ws.close();
		cdp_kill(proc, dir);
		throw e;
	}
	return b;
}

/* the text of one error event, or "" when the event is not an error */
function cdp_error_text(msg: t_msg): string
{
	const p = msg.params ?? {};

	/* 1. an uncaught exception, then console.error, then a failed load */
	if (msg.method === "Runtime.exceptionThrown")
	{
		const d = p.exceptionDetails as t_thrown;

		return `exception: ${d.exception?.description ?? d.text}`;
	}
	if (msg.method === "Runtime.consoleAPICalled" && p.type === "error")
	{
		const args = p.args as { value?: unknown; description?: string }[];

		return `console: ${args.map((a) =>
			String(a.value ?? a.description)).join(" ")}`;
	}
	if (msg.method === "Log.entryAdded")
	{
		const e = p.entry as { level: string; text: string; url?: string };

		if (e.level === "error")
			return `log: ${e.text} ${e.url ?? ""}`.trim();
	}
	return "";
}

/*
 * A new tab on `url`, with errors collected from before the first script.
 * `before_load` is evaluated in the page before any of its own scripts.
 */
export async function cdp_open(
	b: t_browser, url: string, before_load = ""): Promise<t_page>
{
	/* 1. a blank tab, attached as its own session */
	const target = await cdp_call(b, "Target.createTarget",
		{ url: "about:blank" }) as { targetId: string };
	const attached = await cdp_call(b, "Target.attachToTarget",
		{ targetId: target.targetId, flatten: true }) as { sessionId: string };
	const page: t_page = {
		browser: b, target: target.targetId, session: attached.sessionId,
		errors: [],
	};
	let loaded: () => void = () => undefined;
	const load = new Promise<void>((resolve) =>
	{
		loaded = resolve;
	});

	/* 2. listen, then go */
	b.on_event.set(page.session, (msg) =>
	{
		const text = cdp_error_text(msg);

		if (text)
			page.errors.push(text);
		if (msg.method === "Page.loadEventFired")
			loaded();
	});
	for (const domain of ["Runtime", "Log", "Page"])
		await cdp_call(b, `${domain}.enable`, {}, page.session);
	if (before_load)
		await cdp_call(b, "Page.addScriptToEvaluateOnNewDocument",
			{ source: before_load }, page.session);
	await cdp_call(b, "Page.navigate", { url }, page.session);
	await load;
	return page;
}

/* the value of `expr` in the page (promises are awaited) */
export async function cdp_eval<T>(page: t_page, expr: string): Promise<T>
{
	const r = await cdp_call(page.browser, "Runtime.evaluate", {
		expression: expr, returnByValue: true, awaitPromise: true,
	}, page.session) as { result: { value: T }; exceptionDetails?: t_thrown };
	const e = r.exceptionDetails;

	if (e)
		throw new Error(
			`cdp_eval ${expr}: ${e.exception?.description ?? e.text}`);
	return r.result.value;
}

/* wait until `expr` is truthy in the page; throws after timeout_ms */
export async function cdp_wait(
	page: t_page, expr: string, timeout_ms = 5000): Promise<void>
{
	const end = Date.now() + timeout_ms;

	while (Date.now() < end)
	{
		if (await cdp_eval<boolean>(page, `!!(${expr})`))
			return;
		await new Promise((r) => setTimeout(r, 50));
	}
	throw new Error(`cdp_wait: still false after ${timeout_ms} ms: ${expr}`);
}

/* one key press, as the user types it (`key` is KeyboardEvent.key) */
export async function cdp_key(page: t_page, key: string): Promise<void>
{
	const text = key.length === 1 ? key : "";

	for (const type of ["keyDown", "keyUp"])
		await cdp_call(page.browser, "Input.dispatchKeyEvent",
			{ type, key, text: type === "keyDown" ? text : "" }, page.session);
}

/* one click at a page point with the left or right button */
export async function cdp_click(
	page: t_page, x: number, y: number, button = "left"): Promise<void>
{
	await cdp_call(page.browser, "Input.dispatchMouseEvent",
		{ type: "mouseMoved", x, y, button: "none" }, page.session);
	for (const type of ["mousePressed", "mouseReleased"])
		await cdp_call(page.browser, "Input.dispatchMouseEvent",
			{ type, x, y, button, clickCount: 1 }, page.session);
}

/*
 * A left-button drag from one page point to another in `steps` moves;
 * `during` runs before the release (the module is still carried).
 */
export async function cdp_drag(page: t_page, from: [number, number],
	to: [number, number], during?: () => Promise<void>): Promise<void>
{
	/* 1. press where it starts */
	const mouse = (type: string, x: number, y: number, button: string) =>
		cdp_call(page.browser, "Input.dispatchMouseEvent",
			{ type, x, y, button, buttons: button === "left" ? 1 : 0,
				clickCount: 1 }, page.session);
	const steps = 8;

	await mouse("mouseMoved", from[0], from[1], "none");
	await mouse("mousePressed", from[0], from[1], "left");

	/* 2. move there, then let go */
	for (let i = 1; i <= steps; i++)
	{
		const x = from[0] + (to[0] - from[0]) * i / steps;
		const y = from[1] + (to[1] - from[1]) * i / steps;

		await mouse("mouseMoved", x, y, "left");
	}
	if (during)
		await during();
	await mouse("mouseReleased", to[0], to[1], "left");
}

/* close a tab: its streams count against the 6 connections per host */
export async function cdp_close_page(page: t_page): Promise<void>
{
	page.browser.on_event.delete(page.session);
	await cdp_call(page.browser, "Target.closeTarget",
		{ targetId: page.target });
}

export function cdp_close(b: t_browser): void
{
	/* 1. the socket, the whole process group, the profile */
	b.ws.close();
	cdp_kill(b.proc, b.dir);
}
