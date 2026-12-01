// The explanation tables of the harmony tiles: what a chord function, a named
// progression and a mode mean. Data only.
// Moved from hud.ts lines 1130, 1160-1192.

/* the 12 scale degrees above the tonic, as written on the scale tile */
export const DEG: readonly string[] = [
	"1", "♭2", "2", "♭3", "3", "4", "♯4", "5", "♭6", "6", "♭7", "7",
];

/* the 12 pitch classes in circle-of-fifths order, C at the top */
export const FIFTHS: readonly number[] = [0, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10, 5];

export const FUNC_NOTE: Record<string, string> = {
	tonic: "home: stable, feels resolved",
	subdominant: "moves away from home, prepares the dominant",
	dominant: "tension that wants to resolve to the tonic",
	secondary: "a dominant aimed at a chord other than the tonic",
	borrowed: "taken from the parallel major/minor for colour",
	chromatic: "outside both the key and its parallel",
};

export const PROG_NOTE: Record<string, string> = {
	"Royal Road": "the J-pop staple: climbs IV→V, then lands on the "
		+ "bittersweet iii→vi instead of home",
	"Just the Two of Us": "IVmaj7–III7–vi: the III7 is a secondary dominant "
		+ "pulling into vi (丸の内サディスティック, Grover Washington Jr.)",
	Komuro: "vi–IV–V–I, the loop of 90s Komuro-family J-pop",
	Canon: "Pachelbel's stepping bass I–V–vi–iii–IV–I–IV–V",
	"Axis (I–V–vi–IV)": "the four chords of countless pop songs, in any "
		+ "rotation (in minor: i–VI–III–VII)",
	"50s / doo-wop": "I–vi–IV–V, the 'Stand by Me' loop",
	"Andalusian cadence": "descending i–♭VII–♭VI–V (flamenco, "
		+ "'Hit the Road Jack')",
	"ii–V–I": "the jazz cadence: subdominant → dominant → tonic",
	"minor plagal (borrowed iv)": "IV turns minor (iv) just before home: "
		+ "the bittersweet borrowed iv",
	"IV–V–vi": "a royal-road start that sidesteps to vi "
		+ "(deceptive cadence feel)",
	"circle of fifths (vi–ii–V–I)": "each root a 5th below the last, walking "
		+ "home (Fly Me to the Moon, 'I Will Survive')",
	"I–vi–ii–V turnaround": "the jazz / rhythm-changes turnaround: doo-wop "
		+ "with ii in place of IV",
	"Aeolian loop (i–♭VII–♭VI)": "the minor rock descent "
		+ "(All Along the Watchtower, Stairway's fanfare)",
	"Mixolydian (I–♭VII–IV)": "the classic-rock ♭VII swagger "
		+ "(Sweet Child o' Mine, Hey Jude's coda)",
	"I–IV–V": "the three chords of blues, folk and early rock'n'roll",
};

/* shown when the match forgave one slip (an extra chord, or a chord read as
	its relative) */
export const PROG_APPROX = "≈ near match: one chord was extra or misread";

export const MODE_NOTE: Record<string, string> = {
	Dorian: "natural minor with a raised 6th: minor but brighter "
		+ "(So What, Scarborough Fair)",
	Phrygian: "natural minor with a flat 2nd: dark, Spanish / metal colour",
	Lydian: "major with a raised 4th: floating, dreamy (film scores)",
	Mixolydian: "major with a flat 7th: bluesy, rock (Sweet Home Alabama)",
	"harmonic minor": "natural minor with a raised 7th: the leading tone "
		+ "that makes V major",
	"melodic minor": "natural minor with raised 6th and 7th: jazz minor",
	"Ionian (major)": "the plain major scale",
	"Aeolian (natural minor)": "the plain natural minor scale",
};

/* the theme role that colours each chord function; others use muted */
export const FUNC_ROLE: Record<string, string> = {
	tonic: "cyan",
	subdominant: "yellow",
	dominant: "orange",
	secondary: "orange",
	borrowed: "magenta",
};
