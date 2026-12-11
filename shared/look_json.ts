// The look settings the windows of one place share (decisions 014, 015): the
// keys of the page's store that the server keeps in look.json (look.<place>
// .json for a place other than main) and sends back as the SSE event `look`.
// FIELDS.md has their meanings.

/* the shared keys, spelled as the page's store has them */
export const LOOK_KEYS: readonly string[] = [
	"palette.ghostty", "palette.app", "palette.even", "tilt", "gain",
	"smooth", "align",
];

/* a value longer than this is not a setting and is dropped */
export const LOOK_VALUE_MAX = 64;

/* the look file and the `look` event: a string per key of LOOK_KEYS (a key
 * nobody set is absent) */
export type t_look_file = Record<string, string>;

/* the look event: every place's settings, by place name */
export type t_look_event = Record<string, t_look_file>;

/* a place: a name for a group of windows with their own layout and look
 * (decision 015); main is where every window starts */
export const PLACE_MAIN = "main";

/* a place name: lowercase letters, digits and dashes, at most 32; it names
 * files, so nothing else is accepted */
export const PLACE_PATTERN = /^[a-z0-9][a-z0-9-]{0,31}$/;

/* the boot event: an id that is new at every start of the server; a page
 * that sees it change reloads (the server may run newer code) */
export type t_boot = { id: string };
