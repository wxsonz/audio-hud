// The look settings every window of the page shares (decision 014): the keys
// of the page's store that the server keeps in look.json and sends back as
// the SSE event `look`. FIELDS.md has their meanings.

/* the shared keys, spelled as the page's store has them */
export const LOOK_KEYS: readonly string[] = [
	"palette.ghostty", "palette.app", "palette.even", "tilt", "gain",
	"smooth",
];

/* a value longer than this is not a setting and is dropped */
export const LOOK_VALUE_MAX = 64;

/* the look file and the `look` event: a string per key of LOOK_KEYS (a key
 * nobody set is absent) */
export type t_look_file = Record<string, string>;
