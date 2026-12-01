// Small number and storage helpers that know nothing about audio-hud (SHAPE-1).
// Moved unchanged from dsp.ts lines 36-45 and hud.ts lines 20-33.

export function lib_clamp(v: number, lo: number, hi: number): number
{
	if (v < lo)
		return lo;
	if (v > hi)
		return hi;
	return v;
}

/* mean of an array-like; 0 when empty */
export function lib_mean(a: ArrayLike<number>): number
{
	let sum = 0;

	for (let i = 0; i < a.length; i++)
		sum += a[i];
	return a.length ? sum / a.length : 0;
}

/* smoothing factor for a step of dt seconds, time constant tau */
export function lib_ease(dt_s: number, tau_s: number): number
{
	return 1 - Math.exp(-dt_s / tau_s);
}

/* amplitude to dB */
export function lib_db(a: number): number
{
	return 20 * Math.log10(a + 1e-12);
}

/* power to dB */
export function lib_pdb(p: number): number
{
	return 10 * Math.log10(p + 1e-20);
}

/* mean-square energy to LUFS (ITU-R BS.1770) */
export function lib_lufs(energy: number): number
{
	return -0.691 + 10 * Math.log10(energy + 1e-20);
}

export function lib_is_finite(v: unknown): v is number
{
	return typeof v === "number" && Number.isFinite(v);
}

/* the part of Storage the page uses; null when the browser has none */
export type t_storage =
{
	getItem: (key: string) => string | null;
	setItem: (key: string, value: string) => void;
};

export type t_store =
{
	get: (key: string) => string | null;
	set: (key: string, value: string) => void;
};

/* a prefixed key-value store that never throws (private mode, blocked) */
export function lib_store_create(
	prefix: string, storage: t_storage | null): t_store
{
	/* 1. one read and one write, each guarded once */
	const get = (key: string): string | null =>
	{
		try
		{
			return storage ? storage.getItem(`${prefix}.${key}`) : null;
		}
		catch
		{
			return null;
		}
	};
	const set = (key: string, value: string): void =>
	{
		try
		{
			storage?.setItem(`${prefix}.${key}`, value);
		}
		catch
		{
			/* private mode or full: the setting just does not persist */
		}
	};

	/* 2. the store */
	return { get, set };
}
