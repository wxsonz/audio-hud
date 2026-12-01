// dsp/theory: Euclidean rhythms E(k,n). The necklace's names are
// theory_groove.ts (theory_name_groove).

/* Euclidean rhythm E(k,n): k hits spread as evenly as possible over n steps
 * (E(3,8) = tresillo) */
export function theory_euclid(k: number, n: number): number[]
{
	const out: number[] = [];

	for (let i = 0; i < n; i++)
	{
		if (Math.floor((i * k) / n) !== Math.floor(((i - 1) * k) / n))
			out.push(i);
	}
	return out;
}
