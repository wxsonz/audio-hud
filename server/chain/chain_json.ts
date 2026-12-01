// server/chain: checks at the edge for what the system programs print. A
// wrong shape becomes an empty answer here, so the readers inside trust it.
export type t_obj = Record<string, unknown>;

/* a JSON value as an object; anything else is an empty object */
export function as_obj(v: unknown): t_obj
{
	if (typeof v !== "object" || v === null || Array.isArray(v))
		return {};
	return v as t_obj;
}

/* a JSON array as a list of objects; anything else is an empty list */
export function as_list(v: unknown): t_obj[]
{
	if (!Array.isArray(v))
		return [];
	return (v as unknown[]).map(as_obj);
}

/* text as JSON, or null when it does not parse */
export function json_parse(text: string): unknown
{
	try
	{
		const v: unknown = JSON.parse(text);

		return v;
	}
	catch
	{
		return null;
	}
}

/* a field that should be text, or the fallback */
export function text_or(v: unknown, fallback: string): string
{
	return typeof v === "string" ? v : fallback;
}

/* a number that JSON can hold: NaN and the infinities become null */
export function finite_or_null(v: number): number | null
{
	return Number.isFinite(v) ? v : null;
}
