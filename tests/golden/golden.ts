// Golden files: record what code produces today, compare byte for byte
// (PROOF-3). Re-record only on purpose, with GOLDEN_UPDATE=1 node --test
// tests/golden/, and say why in the commit.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";

const data_dir = `${import.meta.dirname}/data`;

/* Lossless JSON: NaN, +-Infinity and -0 become strings, typed arrays lists. */
export function golden_encode(value: unknown): string
{
	return JSON.stringify(value, golden_replacer, 1) + "\n";
}

function golden_replacer(_key: string, v: unknown): unknown
{
	/* 1. numbers JSON cannot hold become strings */
	if (typeof v === "number")
	{
		if (Number.isNaN(v))
			return "NaN";
		if (v === Infinity)
			return "Infinity";
		if (v === -Infinity)
			return "-Infinity";
		if (Object.is(v, -0))
			return "-0";
		return v;
	}
	/* 2. typed arrays become lists */
	if (ArrayBuffer.isView(v) && !(v instanceof DataView))
		return Array.from(v as unknown as ArrayLike<number>);
	return v;
}

/* sha256 of the raw bytes of a typed array: exact, and small to store. */
export function golden_sha(v: ArrayBufferView): string
{
	const bytes = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);

	return createHash("sha256").update(bytes).digest("hex");
}

export function golden_sha_text(text: string | Uint8Array): string
{
	return createHash("sha256").update(text).digest("hex");
}

/* Compare `value` with tests/golden/data/<name>.json, byte for byte. */
export function golden_check(name: string, value: unknown): void
{
	/* 1. record, when asked to */
	const path = `${data_dir}/${name}.json`;
	const text = golden_encode(value);

	if (process.env.GOLDEN_UPDATE === "1")
	{
		mkdirSync(data_dir, { recursive: true });
		writeFileSync(path, text);
		return;
	}
	assert.ok(existsSync(path), `missing golden ${path}: GOLDEN_UPDATE=1`);
	const want = readFileSync(path, "utf8");

	if (want === text)
		return;
	/* 2. compare; on a difference say where it starts */
	const a = want.split("\n");
	const b = text.split("\n");
	let line = 0;

	while (line < a.length && a[line] === b[line])
		line++;
	assert.fail(
		`golden ${name} differs at line ${line + 1}\n`
		+ `  want: ${a[line]}\n  got:  ${b[line]}`);
}

/* Read a golden without comparing: for a folder's own test that checks its
 * answer against what a black-box golden recorded (e.g. the chain event). */
export function golden_read(name: string): unknown
{
	return JSON.parse(readFileSync(`${data_dir}/${name}.json`, "utf8"));
}
