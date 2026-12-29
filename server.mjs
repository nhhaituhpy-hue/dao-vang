import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { createHash, randomInt } from "node:crypto";
// src/config/items.ts
const GOLD = [
	"gold-01",
	"gold-02",
	"gold-03",
	"gold-04",
	"gold-05"
];
const ROCK = [
	"rock-01",
	"rock-02",
	"rock-03",
	"rock-04",
	"rock-05"
];
const ITEMS = {
	"gold-small": {
		id: "gold-small",
		tag: "gold",
		weight: 1,
		value: 50,
		size: 78,
		radiusRatio: .42,
		sprites: [
			"gold-01",
			"gold-02",
			"gold-05"
		],
		sound: "gold"
	},
	"gold-medium": {
		id: "gold-medium",
		tag: "gold",
		weight: 2,
		value: 150,
		size: 110,
		radiusRatio: .42,
		sprites: GOLD,
		sound: "gold"
	},
	"gold-large": {
		id: "gold-large",
		tag: "gold",
		weight: 4,
		value: 500,
		size: 156,
		radiusRatio: .42,
		sprites: GOLD,
		sound: "gold"
	},
	"gold-giant": {
		id: "gold-giant",
		tag: "gold",
		weight: 6,
		value: 1e3,
		size: 198,
		radiusRatio: .42,
		sprites: GOLD,
		sound: "gold"
	},
	"gold-bag": {
		id: "gold-bag",
		tag: "gold",
		weight: 3,
		value: 350,
		size: 108,
		radiusRatio: .4,
		sprites: ["gold-bag"],
		sound: "gold"
	},
	"ancient-gold": {
		id: "ancient-gold",
		tag: "gold",
		weight: 5,
		value: 750,
		size: 136,
		radiusRatio: .4,
		sprites: ["ancient-gold"],
		sound: "gold"
	},
	diamond: {
		id: "diamond",
		tag: "gem",
		weight: 1,
		value: 600,
		size: 68,
		radiusRatio: .37,
		sprites: ["diamond"],
		sound: "gem"
	},
	"sun-crystal": {
		id: "sun-crystal",
		tag: "gem",
		weight: 1,
		value: 850,
		size: 72,
		radiusRatio: .37,
		sprites: ["sun-crystal"],
		sound: "gem"
	},
	"ice-crystal": {
		id: "ice-crystal",
		tag: "gem",
		weight: 2,
		value: 1100,
		size: 96,
		radiusRatio: .4,
		sprites: ["ice-crystal"],
		sound: "gem"
	},
	"diamond-pink": {
		id: "diamond-pink",
		tag: "gem",
		weight: 1,
		value: 950,
		size: 72,
		radiusRatio: .37,
		sprites: ["diamond-pink"],
		sound: "gem"
	},
	amethyst: {
		id: "amethyst",
		tag: "gem",
		weight: 1,
		value: 2600,
		size: 76,
		radiusRatio: .38,
		sprites: ["amethyst"],
		sound: "gem"
	},
	meteor: {
		id: "meteor",
		tag: "rock",
		weight: 5,
		value: 80,
		size: 98,
		radiusRatio: .4,
		sprites: ["meteor"],
		sound: "rock"
	},
	"star-shard": {
		id: "star-shard",
		tag: "treasure",
		weight: 2,
		value: 3e3,
		size: 84,
		radiusRatio: .38,
		sprites: ["star-shard"],
		sound: "treasure"
	},
	crown: {
		id: "crown",
		tag: "gem",
		weight: 2,
		value: 2400,
		size: 84,
		radiusRatio: .39,
		sprites: ["crown"],
		sound: "gem"
	},
	bullion: {
		id: "bullion",
		tag: "gold",
		weight: 3,
		value: 2100,
		size: 98,
		radiusRatio: .38,
		sprites: ["bullion"],
		sound: "gold"
	},
	idol: {
		id: "idol",
		tag: "treasure",
		weight: 4,
		value: 1500,
		size: 110,
		radiusRatio: .4,
		sprites: ["idol"],
		sound: "treasure"
	},
	spikes: {
		id: "spikes",
		tag: "trap",
		weight: 0,
		value: 0,
		size: 78,
		radiusRatio: .37,
		sprites: ["spikes"],
		sound: "trap"
	},
	"hot-gold": {
		id: "hot-gold",
		tag: "gold",
		weight: 5,
		value: 1900,
		size: 138,
		radiusRatio: .4,
		sprites: ["hot-gold"],
		sound: "gold"
	},
	ruby: {
		id: "ruby",
		tag: "gem",
		weight: 1,
		value: 1700,
		size: 74,
		radiusRatio: .38,
		sprites: ["ruby"],
		sound: "gem"
	},
	"diamond-black": {
		id: "diamond-black",
		tag: "gem",
		weight: 2,
		value: 2200,
		size: 82,
		radiusRatio: .38,
		sprites: ["diamond-black"],
		sound: "gem"
	},
	obsidian: {
		id: "obsidian",
		tag: "rock",
		weight: 5,
		value: 60,
		size: 106,
		radiusRatio: .4,
		sprites: ["obsidian"],
		sound: "rock"
	},
	pearl: {
		id: "pearl",
		tag: "gem",
		weight: 1,
		value: 1500,
		size: 74,
		radiusRatio: .38,
		sprites: ["pearl"],
		sound: "gem"
	},
	"sea-coin": {
		id: "sea-coin",
		tag: "gold",
		weight: 1,
		value: 450,
		size: 104,
		radiusRatio: .28,
		sprites: ["sea-coin"],
		sound: "gold"
	},
	chest: {
		id: "chest",
		tag: "treasure",
		weight: 5,
		value: 1800,
		size: 124,
		radiusRatio: .4,
		sprites: ["chest"],
		sound: "treasure"
	},
	"sea-mine": {
		id: "sea-mine",
		tag: "tnt",
		weight: 0,
		value: 0,
		size: 84,
		radiusRatio: .36,
		sprites: ["sea-mine"],
		sound: "tnt"
	},
	emerald: {
		id: "emerald",
		tag: "gem",
		weight: 1,
		value: 1200,
		size: 74,
		radiusRatio: .38,
		sprites: ["emerald"],
		sound: "gem"
	},
	mushroom: {
		id: "mushroom",
		tag: "plant",
		weight: 1,
		value: 0,
		size: 80,
		radiusRatio: .39,
		sprites: ["mushroom"],
		sound: "plant",
		benefit: "slowdown"
	},
	lotus: {
		id: "lotus",
		tag: "plant",
		weight: 1,
		value: 0,
		size: 80,
		radiusRatio: .4,
		sprites: ["lotus"],
		sound: "plant",
		benefit: "time"
	},
	opal: {
		id: "opal",
		tag: "gem",
		weight: 1,
		value: 700,
		size: 74,
		radiusRatio: .38,
		sprites: ["opal"],
		sound: "gem"
	},
	"dino-skull": {
		id: "dino-skull",
		tag: "junk",
		weight: 3,
		value: 20,
		size: 92,
		radiusRatio: .36,
		sprites: ["dino-skull"],
		sound: "junk"
	},
	fossil: {
		id: "fossil",
		tag: "rock",
		weight: 5,
		value: 40,
		size: 108,
		radiusRatio: .42,
		sprites: ["fossil"],
		sound: "rock"
	},
	"rock-small": {
		id: "rock-small",
		tag: "rock",
		weight: 2,
		value: 10,
		size: 78,
		radiusRatio: .43,
		sprites: ROCK,
		sound: "rock"
	},
	"rock-big": {
		id: "rock-big",
		tag: "rock",
		weight: 5,
		value: 30,
		size: 134,
		radiusRatio: .43,
		sprites: ROCK,
		sound: "rock"
	},
	bone: {
		id: "bone",
		tag: "junk",
		weight: 2,
		value: 25,
		size: 92,
		radiusRatio: .36,
		sprites: ["bone"],
		sound: "junk"
	},
	"mystery-bag": {
		id: "mystery-bag",
		tag: "mystery",
		weight: 1,
		value: 0,
		size: 74,
		radiusRatio: .4,
		sprites: ["mystery-bag"],
		sound: "bag"
	},
	tnt: {
		id: "tnt",
		tag: "tnt",
		weight: 0,
		value: 0,
		size: 84,
		radiusRatio: .36,
		sprites: ["tnt"],
		sound: "tnt"
	},
	mole: {
		id: "mole",
		tag: "animal",
		weight: 1,
		value: 60,
		size: 92,
		radiusRatio: .34,
		sprites: ["mole-1"],
		frames: [
			"mole-1",
			"mole-2",
			"mole-3",
			"mole-4"
		],
		clip: "mole",
		speed: 70,
		sound: "animal"
	},
	"mole-gem": {
		id: "mole-gem",
		tag: "animal",
		weight: 1,
		value: 800,
		size: 92,
		radiusRatio: .34,
		sprites: ["mole-gem-1"],
		frames: [
			"mole-gem-1",
			"mole-gem-2",
			"mole-gem-3",
			"mole-gem-4"
		],
		clip: "mole-gem",
		speed: 115,
		sound: "animal"
	}
};
function itemDef(kind) {
	const def = ITEMS[kind];
	if (!def) throw new Error(`Unknown item kind: ${kind}`);
	return def;
}
// src/config/tuning.ts
/** Design space shared by the simulation and the presentation layer. */
const DESIGN = {
	width: 1920,
	height: 1080
};
/** Rope origin: inside the winch drum, above the ground line (y = 270). */
const PIVOT = {
	x: 960,
	y: 232
};
const TUNING = {
	/** Fixed simulation step in seconds; rendering interpolates between steps. */
	simStep: 1 / 60,
	/** Opening swing: half-period (1.6 s at 60 Hz) so the claw finishes pointing straight down. */
	introTicks: 96,
	swing: {
		minDeg: 25,
		maxDeg: 155,
		period: 3.2,
		minPeriod: 2.2
	},
	dropSpeed: 860,
	retractSpeed: 760,
	pullBase: 960,
	pullWeightK: .52,
	pullWeightExp: 1.35,
	pullMin: 85,
	pullMax: 760,
	/** Strength drink: pull speed x1.55 for the level. */
	strengthMultiplier: 1.55,
	/** Rope length while the claw hangs clear of the winch, and when an item is banked. */
	idleLength: 76,
	collectLength: 36,
	/** The jaw bites this far ahead of the rope tip; its mouth is this wide. */
	jawOffset: 52,
	jawRadius: 20,
	grabCloseSeconds: .08,
	rearmSeconds: .15,
	/** How fast the rope eases back out to its resting length after a bank. */
	rearmSpeed: 400,
	/** The claw may not leave this rectangle (design units). */
	bounds: {
		left: 36,
		right: 1884,
		bottom: 1046
	},
	warnSeconds: 10,
	stars: [
		1,
		1.3,
		1.6
	],
	combo: { valuableMin: 100 },
	tnt: { radius: 190 },
	/** Extra rearm time after hitting a temple spike plate. */
	spikes: { delay: 1 },
	/** Sea coins drift within the open space around their original positions. */
	current: {
		amplitude: 48,
		period: 4.4
	},
	/** Free-floating objects follow a figure eight within their original clearance. */
	orbit: {
		amplitude: 62,
		period: 4.4
	},
	/** Hot front rises on elapsed play time, independently of bonus seconds. */
	lava: {
		delay: 3,
		baseY: 840,
		risePerLevel: 20,
		warningDistance: 60
	},
	/** Mining bomb: dropped from the claw. Cracks rock, junk and TNT crates inside the circle;
	* gold and gems are untouched. TNT caught in it detonates by its own chain rule. */
	bomb: {
		radius: 240,
		fuse: .6
	},
	/** Magnet: armed for the next drop. Gold and gems inside the circle slide to the claw. */
	magnet: {
		radius: 150,
		pull: 520
	},
	/** Hourglass: seconds added per use, once. */
	hourglass: { seconds: 10 },
	/** Slowdown: the pendulum swings slower for this long; the level clock keeps its pace. */
	slowdown: {
		seconds: 8,
		max: 12,
		swingScale: 2
	},
	/** Jungle plants grant slower aim or extra round time, in seconds. */
	plants: {
		slowdown: 6,
		time: 4
	},
	/** Oil: the winch pays out and rewinds an empty claw faster. Pulling power is unchanged. */
	oil: { speed: 1.35 },
	/** Double hook: after the first bite the claw may travel this far for a second item. */
	doubleHook: { reach: 145 },
	/** Blast shield: TNT blasts blocked per level. */
	blastShield: { charges: 1 }
};
// src/config/levels.ts
/**
* Seven levels per world in campaign order, then the hidden practice level.
* Seeds are the exact layouts the generator returns: they pass every fairness rule as they are.
* Targets and star goals are tuned against the balance report (npm run balance), not approved numbers.
*/
const LEVELS = [
	{
		id: "meadow-1",
		world: "meadow",
		index: 1,
		nameKey: "level.meadow.1",
		time: 65,
		target: 650,
		starTargets: [
			650,
			2e3,
			3100
		],
		seed: 27019945,
		counts: {
			"gold-small": 6,
			"gold-medium": 4,
			"gold-large": 2,
			"gold-giant": 1,
			"rock-small": 5,
			"rock-big": 1,
			diamond: 2,
			bone: 1,
			"mystery-bag": 1
		},
		tutorial: true,
		dynamites: 2
	},
	{
		id: "meadow-2",
		world: "meadow",
		index: 2,
		nameKey: "level.meadow.2",
		tipKey: "tip.meadow.2",
		time: 62,
		target: 1350,
		starTargets: [
			1350,
			2550,
			3900
		],
		seed: 272e5,
		counts: {
			"gold-small": 6,
			"gold-medium": 4,
			"gold-large": 2,
			"gold-giant": 1,
			"gold-bag": 1,
			"rock-small": 5,
			"rock-big": 2,
			diamond: 2,
			bone: 1,
			"mystery-bag": 1
		},
		dynamites: 1
	},
	{
		id: "meadow-3",
		world: "meadow",
		index: 3,
		nameKey: "level.meadow.3",
		tipKey: "tip.meadow.3",
		time: 62,
		target: 1450,
		starTargets: [
			1450,
			2400,
			3150
		],
		seed: 27300022,
		counts: {
			"gold-small": 5,
			"gold-medium": 3,
			"gold-large": 2,
			"gold-giant": 1,
			"gold-bag": 1,
			"rock-small": 10,
			"rock-big": 4,
			diamond: 1,
			bone: 3
		},
		dynamites: 1
	},
	{
		id: "meadow-4",
		world: "meadow",
		index: 4,
		nameKey: "level.meadow.4",
		tipKey: "tip.meadow.4",
		time: 58,
		target: 1600,
		starTargets: [
			1600,
			2650,
			3300
		],
		seed: 27400004,
		counts: {
			"gold-small": 5,
			"gold-medium": 4,
			"gold-large": 2,
			"gold-giant": 1,
			"rock-small": 6,
			"rock-big": 2,
			diamond: 2,
			bone: 1,
			mole: 3
		},
		dynamites: 1
	},
	{
		id: "meadow-5",
		world: "meadow",
		index: 5,
		nameKey: "level.meadow.5",
		tipKey: "tip.meadow.5",
		time: 62,
		target: 1700,
		starTargets: [
			1700,
			2500,
			3150
		],
		seed: 27500349,
		counts: {
			"gold-small": 5,
			"gold-medium": 4,
			"gold-large": 2,
			"gold-giant": 1,
			"rock-small": 6,
			"rock-big": 2,
			diamond: 2,
			bone: 1,
			tnt: 4
		},
		dynamites: 3,
		rules: ["open-tnt", "tnt-chain"]
	},
	{
		id: "meadow-6",
		world: "meadow",
		index: 6,
		nameKey: "level.meadow.6",
		tipKey: "tip.meadow.6",
		time: 48,
		target: 2050,
		starTargets: [
			2050,
			3250,
			4300
		],
		seed: 27600011,
		counts: {
			"gold-small": 5,
			"gold-medium": 3,
			"gold-large": 2,
			"gold-giant": 1,
			"gold-bag": 1,
			"rock-small": 5,
			"rock-big": 2,
			diamond: 4,
			bone: 1,
			"mystery-bag": 3,
			"mole-gem": 2
		},
		dynamites: 2
	},
	{
		id: "meadow-7",
		world: "meadow",
		index: 7,
		nameKey: "level.meadow.7",
		tipKey: "tip.meadow.7",
		time: 46,
		target: 2100,
		starTargets: [
			2100,
			3200,
			4450
		],
		seed: 27700373,
		counts: {
			"gold-small": 4,
			"gold-medium": 3,
			"gold-large": 2,
			"gold-giant": 1,
			"gold-bag": 2,
			"rock-small": 6,
			"rock-big": 2,
			diamond: 3,
			bone: 2,
			"mystery-bag": 2,
			tnt: 3,
			mole: 2,
			"mole-gem": 1
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "desert-1",
		world: "desert",
		index: 1,
		nameKey: "level.desert.1",
		tipKey: "tip.desert.1",
		time: 48,
		swingPeriod: 3.2,
		target: 2200,
		starTargets: [
			2200,
			3350,
			4250
		],
		seed: 28100014,
		counts: {
			"gold-small": 4,
			"gold-medium": 3,
			"gold-large": 2,
			"ancient-gold": 4,
			diamond: 1,
			"rock-small": 5,
			"dino-skull": 3,
			fossil: 2
		},
		dynamites: 2
	},
	{
		id: "desert-2",
		world: "desert",
		index: 2,
		nameKey: "level.desert.2",
		tipKey: "tip.desert.2",
		time: 44,
		swingPeriod: 3.2,
		target: 2400,
		starTargets: [
			2400,
			3500,
			4500
		],
		seed: 28200141,
		counts: {
			"gold-small": 4,
			"gold-medium": 4,
			"gold-large": 1,
			"ancient-gold": 2,
			"sun-crystal": 4,
			"rock-small": 6,
			"dino-skull": 3,
			fossil: 2
		},
		dynamites: 1
	},
	{
		id: "desert-3",
		world: "desert",
		index: 3,
		nameKey: "level.desert.3",
		tipKey: "tip.desert.3",
		time: 46,
		swingPeriod: 3.1,
		target: 2500,
		starTargets: [
			2500,
			3300,
			4200
		],
		seed: 28300033,
		counts: {
			"gold-small": 3,
			"gold-medium": 3,
			"gold-large": 1,
			"ancient-gold": 3,
			"sun-crystal": 3,
			"rock-small": 5,
			"dino-skull": 4,
			fossil: 5
		},
		dynamites: 3
	},
	{
		id: "desert-4",
		world: "desert",
		index: 4,
		nameKey: "level.desert.4",
		tipKey: "tip.desert.4",
		time: 44,
		swingPeriod: 3.05,
		target: 2600,
		starTargets: [
			2600,
			3700,
			4600
		],
		seed: 28400443,
		counts: {
			"gold-small": 3,
			"gold-medium": 3,
			"gold-bag": 2,
			"ancient-gold": 3,
			"sun-crystal": 3,
			diamond: 1,
			"rock-small": 4,
			"dino-skull": 3,
			fossil: 3,
			mole: 3
		},
		dynamites: 2
	},
	{
		id: "desert-5",
		world: "desert",
		index: 5,
		nameKey: "level.desert.5",
		tipKey: "tip.desert.5",
		time: 48,
		swingPeriod: 3,
		target: 2700,
		starTargets: [
			2700,
			3600,
			4400
		],
		seed: 28500168,
		counts: {
			"gold-small": 3,
			"gold-medium": 3,
			"gold-large": 1,
			"ancient-gold": 4,
			"sun-crystal": 3,
			"rock-small": 3,
			"dino-skull": 3,
			fossil: 3,
			tnt: 4
		},
		dynamites: 2,
		rules: ["open-tnt", "tnt-chain"]
	},
	{
		id: "desert-6",
		world: "desert",
		index: 6,
		nameKey: "level.desert.6",
		tipKey: "tip.desert.6",
		time: 44,
		swingPeriod: 2.95,
		target: 2900,
		starTargets: [
			2900,
			3900,
			4800
		],
		seed: 28600064,
		counts: {
			"gold-small": 3,
			"gold-medium": 3,
			"gold-bag": 2,
			"ancient-gold": 2,
			"sun-crystal": 4,
			diamond: 2,
			"rock-small": 4,
			"dino-skull": 3,
			fossil: 3,
			"mole-gem": 3
		},
		dynamites: 1
	},
	{
		id: "desert-7",
		world: "desert",
		index: 7,
		nameKey: "level.desert.7",
		tipKey: "tip.desert.7",
		time: 42,
		swingPeriod: 2.95,
		target: 3e3,
		starTargets: [
			3e3,
			4e3,
			4850
		],
		seed: 28700178,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"gold-bag": 1,
			"ancient-gold": 4,
			"sun-crystal": 4,
			diamond: 1,
			"rock-small": 3,
			"dino-skull": 2,
			fossil: 3,
			tnt: 3,
			mole: 2,
			"mole-gem": 1
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "ice-1",
		world: "ice",
		index: 1,
		nameKey: "level.ice.1",
		tipKey: "tip.ice.1",
		time: 46,
		swingPeriod: 3.2,
		target: 3100,
		starTargets: [
			3100,
			4500,
			5500
		],
		seed: 29102826,
		counts: {
			"gold-small": 3,
			"gold-medium": 3,
			"gold-large": 3,
			"ice-crystal": 3,
			opal: 6,
			"rock-small": 4,
			"rock-big": 2,
			bone: 1
		},
		dynamites: 2
	},
	{
		id: "ice-2",
		world: "ice",
		index: 2,
		nameKey: "level.ice.2",
		tipKey: "tip.ice.2",
		time: 44,
		swingPeriod: 3.1,
		target: 3200,
		starTargets: [
			3200,
			4600,
			5650
		],
		seed: 29200153,
		counts: {
			"gold-small": 3,
			"gold-medium": 2,
			"gold-large": 2,
			"gold-bag": 1,
			"ice-crystal": 4,
			"diamond-pink": 3,
			opal: 3,
			"rock-small": 4,
			"rock-big": 2,
			bone: 1
		},
		dynamites: 1
	},
	{
		id: "ice-3",
		world: "ice",
		index: 3,
		nameKey: "level.ice.3",
		tipKey: "tip.ice.3",
		time: 44,
		swingPeriod: 3.05,
		target: 3300,
		starTargets: [
			3300,
			4700,
			5800
		],
		seed: 29302521,
		counts: {
			"gold-small": 2,
			"gold-medium": 4,
			"gold-large": 2,
			"ice-crystal": 3,
			"diamond-pink": 4,
			opal: 3,
			"rock-small": 6,
			"rock-big": 4,
			bone: 2
		},
		dynamites: 3
	},
	{
		id: "ice-4",
		world: "ice",
		index: 4,
		nameKey: "level.ice.4",
		tipKey: "tip.ice.4",
		time: 44,
		swingPeriod: 3,
		target: 3400,
		starTargets: [
			3400,
			4750,
			5900
		],
		seed: 29400715,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 2,
			"ice-crystal": 4,
			"diamond-pink": 4,
			opal: 3,
			"rock-small": 3,
			"rock-big": 2,
			bone: 1,
			mole: 3
		},
		dynamites: 2
	},
	{
		id: "ice-5",
		world: "ice",
		index: 5,
		nameKey: "level.ice.5",
		tipKey: "tip.ice.5",
		time: 46,
		swingPeriod: 2.95,
		target: 3500,
		starTargets: [
			3500,
			4800,
			6e3
		],
		seed: 29643042,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-large": 2,
			"gold-bag": 1,
			"ice-crystal": 4,
			"diamond-pink": 4,
			opal: 3,
			"rock-small": 3,
			"rock-big": 2,
			tnt: 4
		},
		dynamites: 2,
		rules: ["open-tnt", "tnt-chain"]
	},
	{
		id: "ice-6",
		world: "ice",
		index: 6,
		nameKey: "level.ice.6",
		tipKey: "tip.ice.6",
		time: 42,
		swingPeriod: 2.9,
		target: 3600,
		starTargets: [
			3600,
			4850,
			6100
		],
		seed: 29602015,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"gold-large": 1,
			"gold-bag": 2,
			"ice-crystal": 4,
			"diamond-pink": 4,
			opal: 4,
			"rock-small": 4,
			"rock-big": 2,
			bone: 1,
			"mole-gem": 3
		},
		dynamites: 1
	},
	{
		id: "ice-7",
		world: "ice",
		index: 7,
		nameKey: "level.ice.7",
		tipKey: "tip.ice.7",
		time: 44,
		swingPeriod: 2.85,
		target: 3700,
		starTargets: [
			3700,
			4900,
			6300
		],
		seed: 29702347,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"gold-large": 1,
			"gold-bag": 2,
			"ice-crystal": 3,
			"diamond-pink": 4,
			opal: 3,
			"rock-small": 2,
			"rock-big": 1,
			mole: 2,
			tnt: 3,
			"mole-gem": 1
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "jungle-1",
		world: "jungle",
		index: 1,
		nameKey: "level.jungle.1",
		tipKey: "tip.jungle.1",
		time: 42,
		swingPeriod: 3.2,
		target: 3800,
		starTargets: [
			3800,
			5800,
			7200
		],
		seed: 30103180,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"gold-large": 2,
			"gold-bag": 1,
			diamond: 4,
			emerald: 4,
			mushroom: 1,
			lotus: 1,
			"rock-small": 3,
			"rock-big": 1
		},
		dynamites: 2
	},
	{
		id: "jungle-2",
		world: "jungle",
		index: 2,
		nameKey: "level.jungle.2",
		tipKey: "tip.jungle.2",
		time: 40,
		swingPeriod: 3.1,
		target: 4e3,
		starTargets: [
			4e3,
			5900,
			7400
		],
		seed: 30201287,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"gold-large": 1,
			"gold-bag": 2,
			diamond: 4,
			emerald: 5,
			mushroom: 2,
			lotus: 1,
			"rock-small": 4,
			"rock-big": 1
		},
		dynamites: 1
	},
	{
		id: "jungle-3",
		world: "jungle",
		index: 3,
		nameKey: "level.jungle.3",
		tipKey: "tip.jungle.3",
		time: 40,
		swingPeriod: 3.05,
		target: 4200,
		starTargets: [
			4200,
			6e3,
			7600
		],
		seed: 30300725,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"gold-large": 2,
			"gold-bag": 1,
			diamond: 3,
			emerald: 6,
			mushroom: 1,
			lotus: 1,
			"rock-small": 5,
			"rock-big": 3
		},
		dynamites: 3
	},
	{
		id: "jungle-4",
		world: "jungle",
		index: 4,
		nameKey: "level.jungle.4",
		tipKey: "tip.jungle.4",
		time: 38,
		swingPeriod: 3,
		target: 4400,
		starTargets: [
			4400,
			6100,
			7800
		],
		seed: 30400013,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"gold-large": 1,
			"gold-bag": 2,
			diamond: 2,
			emerald: 7,
			mushroom: 1,
			lotus: 1,
			"rock-small": 3,
			"rock-big": 2,
			mole: 2
		},
		dynamites: 2
	},
	{
		id: "jungle-5",
		world: "jungle",
		index: 5,
		nameKey: "level.jungle.5",
		tipKey: "tip.jungle.5",
		time: 42,
		swingPeriod: 2.95,
		target: 4600,
		starTargets: [
			4600,
			6200,
			7600
		],
		seed: 30503152,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 2,
			diamond: 1,
			emerald: 8,
			mushroom: 1,
			lotus: 1,
			"rock-small": 3,
			"rock-big": 1,
			tnt: 4
		},
		dynamites: 2,
		rules: ["open-tnt", "tnt-chain"]
	},
	{
		id: "jungle-6",
		world: "jungle",
		index: 6,
		nameKey: "level.jungle.6",
		tipKey: "tip.jungle.6",
		time: 36,
		swingPeriod: 2.9,
		target: 4800,
		starTargets: [
			4800,
			6300,
			8200
		],
		seed: 30600012,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 2,
			diamond: 1,
			emerald: 9,
			mushroom: 1,
			lotus: 1,
			"rock-small": 3,
			"rock-big": 2,
			"mole-gem": 3
		},
		dynamites: 1
	},
	{
		id: "jungle-7",
		world: "jungle",
		index: 7,
		nameKey: "level.jungle.7",
		tipKey: "tip.jungle.7",
		time: 40,
		swingPeriod: 2.85,
		target: 5e3,
		starTargets: [
			5e3,
			6400,
			8400
		],
		seed: 30702820,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 2,
			emerald: 10,
			mushroom: 1,
			lotus: 1,
			"rock-small": 2,
			"rock-big": 1,
			mole: 1,
			"mole-gem": 1,
			tnt: 3
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "ocean-1",
		world: "ocean",
		index: 1,
		nameKey: "level.ocean.1",
		tipKey: "tip.ocean.1",
		time: 36,
		swingPeriod: 3.2,
		target: 5100,
		starTargets: [
			5100,
			7600,
			9300
		],
		seed: 31106119,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"gold-large": 1,
			"gold-bag": 1,
			pearl: 6,
			"sea-coin": 3,
			chest: 1,
			"rock-small": 3,
			"rock-big": 1
		},
		dynamites: 2
	},
	{
		id: "ocean-2",
		world: "ocean",
		index: 2,
		nameKey: "level.ocean.2",
		tipKey: "tip.ocean.2",
		time: 36,
		swingPeriod: 3.1,
		target: 5300,
		starTargets: [
			5300,
			7800,
			9500
		],
		seed: 31200843,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 1,
			pearl: 7,
			"sea-coin": 5,
			chest: 1,
			"rock-small": 4,
			"rock-big": 1
		},
		dynamites: 1
	},
	{
		id: "ocean-3",
		world: "ocean",
		index: 3,
		nameKey: "level.ocean.3",
		tipKey: "tip.ocean.3",
		time: 38,
		swingPeriod: 3.05,
		target: 5500,
		starTargets: [
			5500,
			8e3,
			9700
		],
		seed: 31300471,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-bag": 1,
			pearl: 8,
			"sea-coin": 3,
			chest: 1,
			"rock-small": 4,
			"rock-big": 1,
			"sea-mine": 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "ocean-4",
		world: "ocean",
		index: 4,
		nameKey: "level.ocean.4",
		tipKey: "tip.ocean.4",
		time: 36,
		swingPeriod: 3,
		target: 5700,
		starTargets: [
			5700,
			8200,
			9900
		],
		seed: 31400907,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 1,
			pearl: 10,
			"sea-coin": 3,
			chest: 1,
			"rock-small": 5,
			"rock-big": 3,
			"sea-mine": 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "ocean-5",
		world: "ocean",
		index: 5,
		nameKey: "level.ocean.5",
		tipKey: "tip.ocean.5",
		time: 36,
		swingPeriod: 2.95,
		target: 5900,
		starTargets: [
			5900,
			8400,
			10100
		],
		seed: 31500146,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 1,
			pearl: 10,
			"sea-coin": 3,
			chest: 1,
			"rock-small": 3,
			"rock-big": 1,
			"sea-mine": 4
		},
		dynamites: 2,
		rules: ["open-tnt", "tnt-chain"]
	},
	{
		id: "ocean-6",
		world: "ocean",
		index: 6,
		nameKey: "level.ocean.6",
		tipKey: "tip.ocean.6",
		time: 35,
		swingPeriod: 2.9,
		target: 6100,
		starTargets: [
			6100,
			8600,
			10300
		],
		seed: 31600126,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 1,
			pearl: 10,
			"sea-coin": 4,
			chest: 2,
			"rock-small": 3,
			"rock-big": 1,
			"sea-mine": 2
		},
		dynamites: 1,
		rules: ["open-tnt"]
	},
	{
		id: "ocean-7",
		world: "ocean",
		index: 7,
		nameKey: "level.ocean.7",
		tipKey: "tip.ocean.7",
		time: 34,
		swingPeriod: 2.85,
		target: 6300,
		starTargets: [
			6300,
			8800,
			10500
		],
		seed: 31700168,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 1,
			pearl: 11,
			"sea-coin": 4,
			chest: 2,
			"rock-small": 3,
			"rock-big": 1,
			"sea-mine": 4
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "volcano-1",
		world: "volcano",
		index: 1,
		nameKey: "level.volcano.1",
		tipKey: "tip.volcano.1",
		time: 38,
		swingPeriod: 3.2,
		target: 6400,
		starTargets: [
			6400,
			9100,
			11100
		],
		seed: 32112871,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"gold-large": 1,
			"gold-bag": 1,
			ruby: 7,
			"hot-gold": 1,
			"rock-small": 3,
			obsidian: 2
		},
		dynamites: 2
	},
	{
		id: "volcano-2",
		world: "volcano",
		index: 2,
		nameKey: "level.volcano.2",
		tipKey: "tip.volcano.2",
		time: 36,
		swingPeriod: 3.1,
		target: 6600,
		starTargets: [
			6600,
			9300,
			11300
		],
		seed: 32200173,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"gold-large": 1,
			"gold-bag": 1,
			ruby: 6,
			"diamond-black": 2,
			"hot-gold": 1,
			"rock-small": 3,
			obsidian: 3
		},
		dynamites: 1
	},
	{
		id: "volcano-3",
		world: "volcano",
		index: 3,
		nameKey: "level.volcano.3",
		tipKey: "tip.volcano.3",
		time: 36,
		swingPeriod: 3.05,
		target: 6800,
		starTargets: [
			6800,
			9500,
			11500
		],
		seed: 32302190,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 1,
			ruby: 7,
			"diamond-black": 2,
			"hot-gold": 1,
			"rock-small": 3,
			obsidian: 3,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "volcano-4",
		world: "volcano",
		index: 4,
		nameKey: "level.volcano.4",
		tipKey: "tip.volcano.4",
		time: 36,
		swingPeriod: 3,
		target: 7e3,
		starTargets: [
			7e3,
			9700,
			11700
		],
		seed: 32400567,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 1,
			ruby: 7,
			"diamond-black": 3,
			"hot-gold": 1,
			"rock-small": 4,
			obsidian: 5,
			tnt: 2
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "volcano-5",
		world: "volcano",
		index: 5,
		nameKey: "level.volcano.5",
		tipKey: "tip.volcano.5",
		time: 36,
		swingPeriod: 2.95,
		target: 7200,
		starTargets: [
			7200,
			9900,
			11900
		],
		seed: 32505137,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 1,
			ruby: 8,
			"diamond-black": 3,
			"hot-gold": 1,
			"rock-small": 3,
			obsidian: 3,
			tnt: 4
		},
		dynamites: 2,
		rules: ["open-tnt", "tnt-chain"]
	},
	{
		id: "volcano-6",
		world: "volcano",
		index: 6,
		nameKey: "level.volcano.6",
		tipKey: "tip.volcano.6",
		time: 35,
		swingPeriod: 2.9,
		target: 7400,
		starTargets: [
			7400,
			10100,
			12100
		],
		seed: 32600893,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 1,
			ruby: 7,
			"diamond-black": 4,
			"hot-gold": 2,
			"rock-small": 3,
			obsidian: 3,
			tnt: 3
		},
		dynamites: 1,
		rules: ["open-tnt"]
	},
	{
		id: "volcano-7",
		world: "volcano",
		index: 7,
		nameKey: "level.volcano.7",
		tipKey: "tip.volcano.7",
		time: 34,
		swingPeriod: 2.85,
		target: 7600,
		starTargets: [
			7600,
			10300,
			12300
		],
		seed: 32702544,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-large": 1,
			"gold-bag": 1,
			ruby: 8,
			"diamond-black": 4,
			"hot-gold": 2,
			"rock-small": 3,
			obsidian: 3,
			tnt: 4
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "temple-1",
		world: "temple",
		index: 1,
		nameKey: "level.temple.1",
		tipKey: "tip.temple.1",
		time: 38,
		swingPeriod: 3.2,
		target: 7800,
		starTargets: [
			7800,
			11e3,
			13600
		],
		seed: 33177724,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-bag": 1,
			crown: 5,
			bullion: 3,
			chest: 1,
			idol: 1,
			spikes: 2,
			"rock-small": 3
		},
		dynamites: 2
	},
	{
		id: "temple-2",
		world: "temple",
		index: 2,
		nameKey: "level.temple.2",
		tipKey: "tip.temple.2",
		time: 36,
		swingPeriod: 3.1,
		target: 8e3,
		starTargets: [
			8e3,
			11200,
			13800
		],
		seed: 33204856,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-bag": 1,
			crown: 5,
			bullion: 4,
			chest: 1,
			idol: 1,
			spikes: 3,
			"rock-small": 3,
			"rock-big": 1
		},
		dynamites: 1
	},
	{
		id: "temple-3",
		world: "temple",
		index: 3,
		nameKey: "level.temple.3",
		tipKey: "tip.temple.3",
		time: 36,
		swingPeriod: 3.05,
		target: 8200,
		starTargets: [
			8200,
			11400,
			14e3
		],
		seed: 33314136,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-bag": 1,
			crown: 6,
			bullion: 4,
			chest: 1,
			idol: 1,
			spikes: 3,
			"rock-small": 3,
			"rock-big": 1,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "temple-4",
		world: "temple",
		index: 4,
		nameKey: "level.temple.4",
		tipKey: "tip.temple.4",
		time: 36,
		swingPeriod: 3,
		target: 8400,
		starTargets: [
			8400,
			11600,
			14200
		],
		seed: 33415823,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-bag": 1,
			crown: 7,
			bullion: 4,
			chest: 1,
			idol: 1,
			spikes: 4,
			"rock-small": 3,
			"rock-big": 2,
			tnt: 2
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "temple-5",
		world: "temple",
		index: 5,
		nameKey: "level.temple.5",
		tipKey: "tip.temple.5",
		time: 36,
		swingPeriod: 2.95,
		target: 8600,
		starTargets: [
			8600,
			11800,
			14400
		],
		seed: 33592398,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-bag": 1,
			crown: 8,
			bullion: 4,
			chest: 1,
			idol: 1,
			spikes: 3,
			"rock-small": 2,
			"rock-big": 1,
			tnt: 4
		},
		dynamites: 2,
		rules: ["open-tnt", "tnt-chain"]
	},
	{
		id: "temple-6",
		world: "temple",
		index: 6,
		nameKey: "level.temple.6",
		tipKey: "tip.temple.6",
		time: 35,
		swingPeriod: 2.9,
		target: 8800,
		starTargets: [
			8800,
			12e3,
			14600
		],
		seed: 33605948,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-bag": 1,
			crown: 7,
			bullion: 5,
			chest: 2,
			idol: 1,
			spikes: 4,
			"rock-small": 3,
			"rock-big": 1,
			tnt: 3
		},
		dynamites: 1,
		rules: ["open-tnt"]
	},
	{
		id: "temple-7",
		world: "temple",
		index: 7,
		nameKey: "level.temple.7",
		tipKey: "tip.temple.7",
		time: 34,
		swingPeriod: 2.85,
		target: 9e3,
		starTargets: [
			9e3,
			12200,
			14800
		],
		seed: 33781348,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-bag": 1,
			crown: 8,
			bullion: 5,
			chest: 2,
			idol: 1,
			spikes: 5,
			"rock-small": 2,
			"rock-big": 1,
			tnt: 4
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "space-1",
		world: "space",
		index: 1,
		nameKey: "level.space.1",
		tipKey: "tip.space.1",
		time: 38,
		swingPeriod: 3.2,
		target: 9200,
		starTargets: [
			9200,
			12700,
			15700
		],
		seed: 34101684,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-bag": 1,
			amethyst: 5,
			"diamond-black": 4,
			"star-shard": 2,
			meteor: 2,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "space-2",
		world: "space",
		index: 2,
		nameKey: "level.space.2",
		tipKey: "tip.space.2",
		time: 38,
		swingPeriod: 3.1,
		target: 9400,
		starTargets: [
			9400,
			12900,
			15900
		],
		seed: 34200106,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-bag": 1,
			amethyst: 6,
			"diamond-black": 4,
			"star-shard": 3,
			meteor: 3,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "space-3",
		world: "space",
		index: 3,
		nameKey: "level.space.3",
		tipKey: "tip.space.3",
		time: 36,
		swingPeriod: 3.05,
		target: 9600,
		starTargets: [
			9600,
			13100,
			16100
		],
		seed: 34300431,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"gold-bag": 1,
			amethyst: 6,
			"diamond-black": 5,
			"star-shard": 2,
			meteor: 3,
			"rock-small": 2,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "space-4",
		world: "space",
		index: 4,
		nameKey: "level.space.4",
		tipKey: "tip.space.4",
		time: 36,
		swingPeriod: 3,
		target: 9800,
		starTargets: [
			9800,
			13300,
			16300
		],
		seed: 34400692,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-bag": 1,
			amethyst: 7,
			"diamond-black": 5,
			"star-shard": 2,
			meteor: 4,
			"rock-small": 2,
			"rock-big": 1,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "space-5",
		world: "space",
		index: 5,
		nameKey: "level.space.5",
		tipKey: "tip.space.5",
		time: 36,
		swingPeriod: 2.95,
		target: 1e4,
		starTargets: [
			1e4,
			13500,
			16500
		],
		seed: 34521629,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-bag": 1,
			amethyst: 8,
			"diamond-black": 5,
			"star-shard": 2,
			meteor: 3,
			"rock-small": 2,
			tnt: 4
		},
		dynamites: 2,
		rules: ["open-tnt", "tnt-chain"]
	},
	{
		id: "space-6",
		world: "space",
		index: 6,
		nameKey: "level.space.6",
		tipKey: "tip.space.6",
		time: 36,
		swingPeriod: 2.9,
		target: 10200,
		starTargets: [
			10200,
			13700,
			16700
		],
		seed: 34600099,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-bag": 1,
			amethyst: 8,
			"diamond-black": 5,
			"star-shard": 3,
			meteor: 5,
			"rock-small": 2,
			tnt: 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "space-7",
		world: "space",
		index: 7,
		nameKey: "level.space.7",
		tipKey: "tip.space.7",
		time: 34,
		swingPeriod: 2.85,
		target: 10400,
		starTargets: [
			10400,
			13900,
			16900
		],
		seed: 34700040,
		counts: {
			"gold-small": 1,
			"gold-medium": 2,
			"gold-bag": 1,
			amethyst: 9,
			"diamond-black": 5,
			"star-shard": 3,
			meteor: 5,
			"rock-small": 2,
			tnt: 4
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	...typeof __QA__ !== "undefined" && __QA__ ? [{
		id: "meadow-demo",
		world: "meadow",
		index: 99,
		nameKey: "level.demo",
		time: 60,
		target: 1200,
		seed: 99121,
		counts: {
			"gold-small": 4,
			"gold-medium": 3,
			"gold-large": 2,
			"gold-giant": 1,
			"gold-bag": 1,
			"rock-small": 3,
			"rock-big": 2,
			diamond: 2,
			bone: 2,
			"mystery-bag": 2,
			tnt: 3,
			mole: 2,
			"mole-gem": 1
		},
		dynamites: 5,
		rules: ["open-tnt"],
		hidden: true
	}] : []
];
LEVELS[0];
LEVELS.filter((level) => !level.hidden);
// src/gameplay/geometry.ts
/**
* Continuous collision: the first parameter t in [0, 1] where the segment (x0,y0)->(x1,y1)
* enters the circle, or -1 when it never does. A segment starting inside returns 0.
*/
function segmentCircleT(x0, y0, x1, y1, cx, cy, r) {
	const dx = x1 - x0;
	const dy = y1 - y0;
	const fx = x0 - cx;
	const fy = y0 - cy;
	const a = dx * dx + dy * dy;
	const c = fx * fx + fy * fy - r * r;
	if (c <= 0) return 0;
	if (a < 1e-9) return -1;
	const b = 2 * (fx * dx + fy * dy);
	const disc = b * b - 4 * a * c;
	if (disc < 0) return -1;
	const t = (-b - Math.sqrt(disc)) / (2 * a);
	return t >= 0 && t <= 1 ? t : -1;
}
const degToRad = (deg) => deg * Math.PI / 180;
function lerp(a, b, t) {
	return a + (b - a) * t;
}
// src/gameplay/rng.ts
/** Seeded PRNG (mulberry32): the same seed always produces the same level. */
var Rng = class {
	state;
	constructor(seed) {
		this.state = seed >>> 0 || 0x9e3779b9;
	}
	/** Uniform float in [0, 1). */
	next() {
		let t = this.state += 0x6d2b79f5;
		t = Math.imul(t ^ t >>> 15, t | 1);
		t ^= t + Math.imul(t ^ t >>> 7, t | 61);
		return ((t ^ t >>> 14) >>> 0) / 4294967296;
	}
	range(min, max) {
		return min + (max - min) * this.next();
	}
	/** Integer in [min, max] inclusive. */
	int(min, max) {
		return min + Math.floor(this.next() * (max - min + 1));
	}
	pick(values) {
		return values[Math.floor(this.next() * values.length)];
	}
	shuffle(values) {
		const out = [...values];
		for (let i = out.length - 1; i > 0; i--) {
			const j = Math.floor(this.next() * (i + 1));
			[out[i], out[j]] = [out[j], out[i]];
		}
		return out;
	}
	/** Weighted pick; `weights` is parallel to `values`. */
	weighted(values, weights) {
		let total = 0;
		for (const w of weights) total += w;
		let roll = this.next() * total;
		for (let i = 0; i < values.length; i++) {
			roll -= weights[i];
			if (roll <= 0) return values[i];
		}
		return values[values.length - 1];
	}
};
// src/gameplay/generate.ts
const grabRadius = (def) => def.size * def.radiusRatio;
// src/gameplay/level.ts
/** Pull speed for a grabbed item: heavier is much slower, the strength drink speeds it up. */
function pullSpeedFor(weight, strength) {
	const power = strength ? TUNING.strengthMultiplier : 1;
	const load = weight > 0 ? Math.pow(weight, TUNING.pullWeightExp) : 0;
	const v = TUNING.pullBase * power / (1 + TUNING.pullWeightK * load);
	return Math.max(TUNING.pullMin, Math.min(TUNING.pullMax, v));
}
const SWING_MID = (TUNING.swing.minDeg + TUNING.swing.maxDeg) / 2;
const SWING_AMP = (TUNING.swing.maxDeg - TUNING.swing.minDeg) / 2;
// src/modes/versus.ts
const POWERS = [
	"fog",
	"slip",
	"heavy",
	"spring",
	"guard"
];
const DURATION = {
	fog: 4,
	slip: 5,
	heavy: 5,
	spring: 5
};
const ROUND_SECONDS = 60;
const EXTRA_SECONDS = 15;
const COOLDOWN = 8;
const EPS = 1e-9;
const other = (side) => side === 1 ? 2 : 1;
const tick = (left, dt) => left - dt < EPS ? 0 : left - dt;
/** Mirrored pairs give both players the same opening shots. The diamond in the
* middle is unobstructed from either winch. Every deal uses the same textures. */
function deal(rng) {
	const items = [];
	function place(kind, x, y, variant = 0) {
		const def = itemDef(kind);
		items.push({
			uid: items.length + 1,
			kind,
			def,
			sprite: def.sprites[variant],
			x,
			y,
			px: x,
			py: y,
			r: grabRadius(def),
			dir: 1,
			t: 0
		});
	}
	function pair(kind, x, y, variant = 0) {
		place(kind, x, y, variant);
		place(kind, DESIGN.width - x, y, variant);
	}
	place("diamond", 960, 535);
	pair("gold-medium", 620, 510, 1);
	pair("gold-large", 315, 580, 3);
	pair("gold-large", 803, 873, 2);
	pair("rock-big", 485, 780, 1);
	pair("gold-medium", 256, 914, 4);
	const small = rng.shuffle([
		"diamond",
		"diamond",
		"rock-small",
		"rock-small",
		"gold-small",
		"gold-small",
		"gold-small",
		"gold-small"
	]);
	[
		[451, 461],
		[817, 534],
		[526, 625],
		[725, 663],
		[877, 692],
		[225, 750],
		[641, 922],
		[417, 955]
	].forEach(([x, y], i) => pair(small[i], x + rng.int(-12, 12), y + rng.int(-10, 10)));
	return items;
}
var VersusPlayer = class {
	side;
	x;
	wins = 0;
	total = 0;
	score = 0;
	state = "swing";
	angleDeg = SWING_MID;
	prevAngleDeg = SWING_MID;
	len = TUNING.idleLength;
	prevLen = TUNING.idleLength;
	phase = 0;
	timer = 0;
	grabbed = null;
	cooldown = 0;
	shield = false;
	effect = null;
	effectLeft = 0;
	constructor(side) {
		this.side = side;
		this.x = side === 1 ? 620 : DESIGN.width - 620;
	}
	bite(len = this.len) {
		const a = degToRad(this.angleDeg);
		return {
			x: this.x + Math.cos(a) * (len + TUNING.jawOffset),
			y: PIVOT.y + Math.sin(a) * (len + TUNING.jawOffset)
		};
	}
	swing(dt) {
		const speed = this.effect === "slip" ? 1.65 : this.effect === "spring" ? 1 + .8 * Math.sin(this.effectLeft * 10) : 1;
		this.phase += speed * dt / TUNING.swing.period;
		this.angleDeg = SWING_MID + (this.side === 1 ? -1 : 1) * SWING_AMP * Math.sin(this.phase * 2 * Math.PI);
	}
};
/** One clock, one set of claims. Both jaws sweep the untouched mine before
* either is allowed to move an item. Only a loaded return scores points. */
var VersusSim = class {
	config;
	players = [new VersusPlayer(1), new VersusPlayer(2)];
	claimed = /* @__PURE__ */ new Map();
	items;
	round = 1;
	overtime = 0;
	timeLeft = ROUND_SECONDS;
	roundWinner = null;
	winner = null;
	rng;
	priority;
	constructor(config, seed) {
		this.config = config;
		this.rng = new Rng(seed);
		this.priority = this.rng.next() < .5 ? 1 : 2;
		this.items = deal(this.rng);
	}
	get phase() {
		return this.winner ? "over" : this.roundWinner ? "round" : "play";
	}
	player(side) {
		return this.players[side - 1];
	}
	press(side) {
		const p = this.player(side);
		if (this.roundWinner || !this.timeLeft || p.state !== "swing") return false;
		p.state = "drop";
		return true;
	}
	/** One shared cooldown per player, one negative effect at a time. A shield
	* persists until the next attack, but cannot be stocked or refreshed. */
	use(side, power) {
		const user = this.player(side);
		const target = this.player(other(side));
		if (!this.config.interference || this.roundWinner || !this.timeLeft || user.cooldown > 0) return null;
		if (power === "guard" ? user.shield : target.effect) return null;
		user.cooldown = COOLDOWN;
		if (power === "guard") user.shield = true;
		else if (target.shield) {
			target.shield = false;
			return "blocked";
		} else {
			target.effect = power;
			target.effectLeft = DURATION[power];
		}
		return "used";
	}
	nextRound() {
		if (!this.roundWinner || this.winner) return false;
		this.round++;
		this.roundWinner = null;
		this.overtime = 0;
		this.timeLeft = ROUND_SECONDS;
		for (const p of this.players) Object.assign(p, new VersusPlayer(p.side), {
			wins: p.wins,
			total: p.total
		});
		this.refill();
		return true;
	}
	refill() {
		this.items = deal(this.rng);
		this.claimed.clear();
	}
	step(dt) {
		const events = [];
		if (this.roundWinner) return events;
		const contacts = [];
		for (const p of this.players) {
			p.prevAngleDeg = p.angleDeg;
			p.prevLen = p.len;
			switch (p.state) {
				case "swing":
					if (this.timeLeft) p.swing(dt);
					break;
				case "drop":
					if (this.timeLeft) this.sweep(p, Math.min(dt, this.timeLeft), contacts);
					break;
				case "grab":
					p.timer = tick(p.timer, dt);
					if (!p.timer) p.state = "pull";
					break;
				case "pull":
					this.pull(p, dt, events);
					break;
				case "retract":
					p.len = Math.max(TUNING.idleLength, p.len - TUNING.retractSpeed * dt);
					if (p.len === TUNING.idleLength) this.rearm(p);
					break;
				case "rearm":
					p.len = Math.min(TUNING.idleLength, p.len + TUNING.rearmSpeed * dt);
					p.timer = tick(p.timer, dt);
					if (!p.timer) p.state = "swing";
			}
			p.cooldown = tick(p.cooldown, dt);
			p.effectLeft = tick(p.effectLeft, dt);
			if (!p.effectLeft) p.effect = null;
		}
		this.resolve(contacts, events);
		this.timeLeft = tick(this.timeLeft, dt);
		for (const p of this.players) {
			if (p.state !== "drop") continue;
			const { x, y } = p.bite();
			const { left, right, bottom } = TUNING.bounds;
			if (!this.timeLeft || x < left || x > right || y > bottom) {
				p.state = "retract";
				events.push({
					type: "miss",
					side: p.side
				});
			}
		}
		if (!this.players.some((p) => p.grabbed)) {
			if (!this.timeLeft) this.settle(events);
			else if (this.claimed.size === this.items.length) this.refill();
		}
		return events;
	}
	sweep(player, dt, contacts) {
		const a = player.bite();
		player.len += TUNING.dropSpeed * dt;
		const b = player.bite();
		for (const item of this.items) {
			if (this.claimed.has(item.uid)) continue;
			const t = segmentCircleT(a.x, a.y, b.x, b.y, item.x, item.y, item.r + TUNING.jawRadius);
			if (t >= 0) contacts.push({
				player,
				item,
				t
			});
		}
	}
	resolve(contacts, events) {
		contacts.sort((a, b) => Math.abs(a.t - b.t) > EPS ? a.t - b.t : a.item.uid - b.item.uid || (a.player.side === this.priority ? -1 : 1));
		for (const { player: p, item, t } of contacts) {
			if (p.grabbed || this.claimed.has(item.uid)) continue;
			if (contacts.some((c) => c.item === item && c.player !== p && !c.player.grabbed && Math.abs(c.t - t) <= EPS)) this.priority = other(p.side);
			this.claimed.set(item.uid, p.side);
			p.grabbed = item;
			p.len = lerp(p.prevLen, p.len, t);
			Object.assign(item, p.bite());
			p.state = "grab";
			p.timer = TUNING.grabCloseSeconds;
			events.push({
				type: "grab",
				side: p.side,
				item
			});
		}
	}
	rearm(p) {
		p.state = "rearm";
		p.timer = TUNING.rearmSeconds;
	}
	pull(p, dt, events) {
		const item = p.grabbed;
		const speed = pullSpeedFor(item.def.weight, false) * (p.effect === "heavy" ? .5 : 1);
		p.len = Math.max(TUNING.collectLength, p.len - speed * dt);
		Object.assign(item, p.bite());
		if (p.len > TUNING.collectLength) return;
		p.score += item.def.value;
		p.total += item.def.value;
		p.grabbed = null;
		this.rearm(p);
		events.push({
			type: "collect",
			side: p.side,
			item
		});
	}
	settle(events) {
		const [left, right] = this.players;
		if (left.score === right.score) {
			this.overtime++;
			this.timeLeft = EXTRA_SECONDS;
			if (this.items.length - this.claimed.size < 7) this.refill();
			events.push({ type: "overtime" });
			return;
		}
		const leader = left.score > right.score ? left : right;
		this.roundWinner = leader.side;
		if (++leader.wins === this.config.wins) this.winner = leader.side;
		events.push({ type: this.winner ? "over" : "round" });
	}
	snapshot() {
		return {
			phase: this.phase,
			round: this.round,
			overtime: this.overtime,
			timeLeft: this.timeLeft,
			config: { ...this.config },
			roundWinner: this.roundWinner,
			winner: this.winner,
			players: this.players.map(({ side, x, state, angleDeg, len, grabbed, score, total, wins, cooldown, shield, effect, effectLeft }) => ({
				side,
				x,
				state,
				angleDeg,
				len,
				grabbed: grabbed?.uid ?? null,
				score,
				total,
				wins,
				cooldown,
				shield,
				effect,
				effectLeft
			})),
			items: this.items.map(({ uid, kind, x, y, r }) => ({
				uid,
				kind,
				x,
				y,
				r,
				owner: this.claimed.get(uid) ?? null
			}))
		};
	}
};
// server/rooms.ts
const MAX_ROOMS = 100;
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LEN = 6;
const LOBBY_TTL_MS = 6e5;
const TICK_HZ = 60;
const TICK_DT = 1 / TICK_HZ;
const SNAPSHOT_EVERY_TICKS = 3;
const VALID_SKINS = /* @__PURE__ */ new Set([
	"idle",
	"cowboy",
	"explorer",
	"arctic",
	"diver",
	"astronaut",
	"golden",
	"jade",
	"royal"
]);
const CTRL_RE = /[\u0000-\u001f\u007f]/g;
function sanitizeName(raw) {
	const cleaned = (typeof raw === "string" ? raw : "").replace(/@[^\s]*/g, "").replace(CTRL_RE, "").replace(/[<>\\/]/g, "").replace(/\s+/g, " ").trim().slice(0, 24).trim();
	return cleaned.length >= 2 ? cleaned : "Thợ mỏ";
}
function sanitizeSkin(raw) {
	return typeof raw === "string" && VALID_SKINS.has(raw) ? raw : "idle";
}
function sanitizeConfig(raw) {
	return {
		wins: raw.wins === 2 || raw.wins === 3 ? raw.wins : 1,
		interference: raw.interference === true
	};
}
function isPower(raw) {
	return typeof raw === "string" && POWERS.includes(raw);
}
function serializeSnapshot(sim) {
	return {
		phase: sim.phase,
		round: sim.round,
		overtime: sim.overtime,
		timeLeft: sim.timeLeft,
		config: { ...sim.config },
		roundWinner: sim.roundWinner,
		winner: sim.winner,
		players: sim.players.map((p) => ({
			side: p.side,
			x: p.x,
			state: p.state,
			angleDeg: Math.round(p.angleDeg * 100) / 100,
			len: Math.round(p.len * 10) / 10,
			grabbed: p.grabbed?.uid ?? null,
			score: p.score,
			total: p.total,
			wins: p.wins,
			cooldown: Math.round(p.cooldown * 100) / 100,
			shield: p.shield,
			effect: p.effect,
			effectLeft: Math.round(p.effectLeft * 100) / 100
		})),
		items: sim.items.map((item) => ({
			uid: item.uid,
			kind: item.kind,
			sprite: item.sprite,
			x: Math.round(item.x * 10) / 10,
			y: Math.round(item.y * 10) / 10,
			r: item.r,
			owner: sim.claimed.get(item.uid) ?? null
		}))
	};
}
function serializeEvent(event) {
	if (event.type === "grab" || event.type === "collect") return {
		type: event.type,
		side: event.side,
		item: {
			uid: event.item.uid,
			kind: event.item.kind,
			x: Math.round(event.item.x * 10) / 10,
			y: Math.round(event.item.y * 10) / 10,
			r: event.item.r,
			value: event.item.def.value,
			tag: event.item.def.tag
		}
	};
	if (event.type === "miss") return {
		type: "miss",
		side: event.side
	};
	return { type: event.type };
}
/**
* Server-authoritative private-room manager for Online Versus.
* Runs a single shared 60 Hz loop only while at least one room is actively playing.
*/
var RoomManager = class {
	now;
	rooms = /* @__PURE__ */ new Map();
	memberships = /* @__PURE__ */ new Map();
	simTimer = null;
	cleanupTimer;
	constructor(now = () => Date.now()) {
		this.now = now;
		this.cleanupTimer = setInterval(() => this.pruneExpired(), 3e4);
		this.cleanupTimer.unref?.();
	}
	count() {
		return this.rooms.size;
	}
	attach(conn) {
		let windowStart = this.now();
		let msgCount = 0;
		conn.onMessage((text) => {
			const t = this.now();
			if (t - windowStart >= 1e3) {
				windowStart = t;
				msgCount = 0;
			}
			if (++msgCount > 40) return;
			let msg;
			try {
				const parsed = JSON.parse(text);
				if (!parsed || typeof parsed !== "object" || typeof parsed.type !== "string") {
					this.send(conn, {
						type: "error",
						code: "bad_message",
						message: "Invalid message"
					});
					return;
				}
				msg = parsed;
			} catch {
				this.send(conn, {
					type: "error",
					code: "bad_json",
					message: "Invalid JSON"
				});
				return;
			}
			this.handleMessage(conn, msg);
		});
		conn.onClose(() => {
			this.leave(conn, true);
		});
	}
	/** Advance all active rooms by one fixed simulation step (also callable directly by unit tests). */
	stepAll(dt = TICK_DT) {
		for (const room of this.rooms.values()) {
			if (room.status !== "playing" || !room.sim || room.sim.roundWinner) continue;
			const events = room.sim.step(dt);
			let immediate = false;
			for (const ev of events) {
				this.broadcast(room, {
					type: "event",
					event: serializeEvent(ev)
				});
				if (ev.type === "overtime" || ev.type === "round" || ev.type === "over") immediate = true;
				if (ev.type === "over") {
					room.status = "ended";
					room.lastActivity = this.now();
				}
			}
			room.tickCount++;
			if (immediate || room.tickCount % SNAPSHOT_EVERY_TICKS === 0) this.broadcastState(room);
		}
		this.syncTimer();
	}
	dispose() {
		if (this.simTimer) {
			clearInterval(this.simTimer);
			this.simTimer = null;
		}
		clearInterval(this.cleanupTimer);
		this.rooms.clear();
		this.memberships.clear();
	}
	handleMessage(conn, msg) {
		switch (msg.type) {
			case "create":
				this.createRoom(conn, msg);
				break;
			case "join":
				this.joinRoom(conn, msg);
				break;
			case "start":
				this.startRoom(conn);
				break;
			case "press":
				this.press(conn);
				break;
			case "power":
				this.power(conn, msg.power);
				break;
			case "next":
				this.nextRound(conn);
				break;
			case "rematch":
				this.rematch(conn);
				break;
			case "leave":
				this.leave(conn, true);
				break;
			default: this.send(conn, {
				type: "error",
				code: "unknown_type",
				message: "Unknown action"
			});
		}
	}
	generateCode() {
		for (let attempt = 0; attempt < 40; attempt++) {
			let code = "";
			for (let i = 0; i < CODE_LEN; i++) code += CODE_CHARS[randomInt(0, 32)];
			if (!this.rooms.has(code)) return code;
		}
		throw new Error("Failed to generate room code");
	}
	createRoom(conn, msg) {
		this.leave(conn, true);
		if (this.rooms.size >= MAX_ROOMS) {
			this.send(conn, {
				type: "error",
				code: "server_full",
				message: "Server rooms full"
			});
			return;
		}
		const code = this.generateCode();
		const room = {
			code,
			config: sanitizeConfig(msg),
			status: "lobby",
			members: /* @__PURE__ */ new Map(),
			sim: null,
			seq: 0,
			tickCount: 0,
			lastActivity: this.now()
		};
		room.members.set(1, {
			conn,
			side: 1,
			name: sanitizeName(msg.name),
			skin: sanitizeSkin(msg.skin),
			host: true,
			rematch: false
		});
		this.rooms.set(code, room);
		this.memberships.set(conn, {
			room,
			side: 1
		});
		this.broadcastRoom(room);
	}
	joinRoom(conn, msg) {
		const code = typeof msg.code === "string" ? msg.code.trim().toUpperCase() : "";
		const room = this.rooms.get(code);
		if (!room) {
			this.send(conn, {
				type: "error",
				code: "room_not_found",
				message: "Room not found"
			});
			return;
		}
		if (room.status !== "lobby") {
			this.send(conn, {
				type: "error",
				code: "room_started",
				message: "Match already started"
			});
			return;
		}
		if (room.members.size >= 2) {
			this.send(conn, {
				type: "error",
				code: "room_full",
				message: "Room is full"
			});
			return;
		}
		this.leave(conn, true);
		const side = room.members.has(1) ? 2 : 1;
		room.members.set(side, {
			conn,
			side,
			name: sanitizeName(msg.name),
			skin: sanitizeSkin(msg.skin),
			host: false,
			rematch: false
		});
		room.lastActivity = this.now();
		this.memberships.set(conn, {
			room,
			side
		});
		this.broadcastRoom(room);
	}
	startRoom(conn) {
		const entry = this.memberships.get(conn);
		if (!entry) return;
		const { room, side } = entry;
		if (!room.members.get(side)?.host) {
			this.send(conn, {
				type: "error",
				code: "not_host",
				message: "Only the host can start"
			});
			return;
		}
		if (room.status !== "lobby" || room.members.size < 2) {
			this.send(conn, {
				type: "error",
				code: "need_opponent",
				message: "Waiting for opponent"
			});
			return;
		}
		this.beginMatch(room);
	}
	beginMatch(room) {
		for (const m of room.members.values()) m.rematch = false;
		room.status = "playing";
		room.seq = 0;
		room.tickCount = 0;
		room.lastActivity = this.now();
		room.sim = new VersusSim(room.config, randomInt(0, 4294967296));
		const players = this.playerList(room);
		const state = serializeSnapshot(room.sim);
		this.broadcast(room, {
			type: "start",
			code: room.code,
			config: { ...room.config },
			players,
			state
		});
		this.syncTimer();
	}
	press(conn) {
		const entry = this.memberships.get(conn);
		if (!entry) return;
		const { room, side } = entry;
		if (room.status !== "playing" || !room.sim) return;
		if (room.sim.press(side)) {
			room.lastActivity = this.now();
			this.broadcastState(room);
		}
	}
	power(conn, power) {
		const entry = this.memberships.get(conn);
		if (!entry || !isPower(power)) return;
		const { room, side } = entry;
		if (room.status !== "playing" || !room.sim) return;
		const result = room.sim.use(side, power);
		if (!result) return;
		room.lastActivity = this.now();
		const target = power === "guard" ? side : side === 1 ? 2 : 1;
		this.broadcast(room, {
			type: "event",
			event: {
				type: "power",
				side,
				power,
				target,
				result
			}
		});
		this.broadcastState(room);
	}
	nextRound(conn) {
		const entry = this.memberships.get(conn);
		if (!entry) return;
		const { room } = entry;
		if (room.status !== "playing" || !room.sim || room.sim.phase !== "round") return;
		if (room.sim.nextRound()) {
			room.lastActivity = this.now();
			this.broadcast(room, {
				type: "event",
				event: { type: "round_start" }
			});
			this.broadcastState(room);
		}
	}
	rematch(conn) {
		const entry = this.memberships.get(conn);
		if (!entry) return;
		const { room, side } = entry;
		if (room.status !== "ended" || room.members.size < 2) return;
		const member = room.members.get(side);
		if (!member) return;
		member.rematch = true;
		room.lastActivity = this.now();
		this.broadcast(room, {
			type: "event",
			event: {
				type: "rematch_vote",
				side
			}
		});
		this.broadcastRoom(room);
		if ([...room.members.values()].every((m) => m.rematch)) this.beginMatch(room);
	}
	leave(conn, notifyPeer) {
		const entry = this.memberships.get(conn);
		if (!entry) return;
		this.memberships.delete(conn);
		const { room, side } = entry;
		const leaving = room.members.get(side);
		room.members.delete(side);
		room.lastActivity = this.now();
		if (room.members.size === 0) {
			this.rooms.delete(room.code);
			this.syncTimer();
			return;
		}
		const remaining = [...room.members.values()][0];
		if (room.status === "playing" || room.status === "ended") {
			if (notifyPeer) this.send(remaining.conn, {
				type: "opponent_left",
				code: room.code
			});
			room.sim = null;
			this.rooms.delete(room.code);
			this.memberships.delete(remaining.conn);
			this.syncTimer();
			return;
		}
		if (leaving?.host) remaining.host = true;
		this.broadcastRoom(room);
	}
	pruneExpired() {
		const t = this.now();
		for (const [code, room] of this.rooms) {
			if (room.status === "playing") continue;
			if (t - room.lastActivity < LOBBY_TTL_MS) continue;
			for (const member of room.members.values()) {
				this.memberships.delete(member.conn);
				this.send(member.conn, {
					type: "error",
					code: "room_expired",
					message: "Room expired"
				});
				member.conn.close(1e3, "Room expired");
			}
			this.rooms.delete(code);
		}
	}
	syncTimer() {
		let anyPlaying = false;
		for (const room of this.rooms.values()) if (room.status === "playing") {
			anyPlaying = true;
			break;
		}
		if (anyPlaying && !this.simTimer) {
			this.simTimer = setInterval(() => this.stepAll(TICK_DT), 1e3 / TICK_HZ);
			this.simTimer.unref?.();
		} else if (!anyPlaying && this.simTimer) {
			clearInterval(this.simTimer);
			this.simTimer = null;
		}
	}
	playerList(room) {
		return [...room.members.values()].sort((a, b) => a.side - b.side).map(({ side, name, skin, host, rematch }) => ({
			side,
			name,
			skin,
			host,
			rematch
		}));
	}
	broadcastRoom(room) {
		const players = this.playerList(room);
		for (const member of room.members.values()) this.send(member.conn, {
			type: "room",
			code: room.code,
			side: member.side,
			status: room.status,
			config: { ...room.config },
			players
		});
	}
	broadcastState(room) {
		if (!room.sim) return;
		room.seq++;
		this.broadcast(room, {
			type: "state",
			state: serializeSnapshot(room.sim),
			seq: room.seq
		});
	}
	broadcast(room, msg) {
		const text = JSON.stringify(msg);
		for (const member of room.members.values()) member.conn.send(text);
	}
	send(conn, msg) {
		conn.send(JSON.stringify(msg));
	}
};
// server/ws.ts
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_FRAME_BYTES = 4096;
const PING_INTERVAL_MS = 15e3;
const PONG_TIMEOUT_MS = 35e3;
const OPCODE = {
	CONTINUATION: 0,
	TEXT: 1,
	BINARY: 2,
	CLOSE: 8,
	PING: 9,
	PONG: 10
};
var WsProtocolError = class extends Error {
	code;
	constructor(code, message) {
		super(message);
		this.code = code;
	}
};
/** Encode an unmasked server-to-client RFC 6455 frame. */
function encodeFrame(opcode, payload = Buffer.alloc(0)) {
	const len = payload.length;
	let header;
	if (len < 126) {
		header = Buffer.allocUnsafe(2);
		header[0] = 128 | opcode & 15;
		header[1] = len;
	} else if (len < 65536) {
		header = Buffer.allocUnsafe(4);
		header[0] = 128 | opcode & 15;
		header[1] = 126;
		header.writeUInt16BE(len, 2);
	} else {
		header = Buffer.allocUnsafe(10);
		header[0] = 128 | opcode & 15;
		header[1] = 127;
		header.writeBigUInt64BE(BigInt(len), 2);
	}
	return Buffer.concat([header, payload]);
}
/**
* Stateful RFC 6455 client-to-server frame decoder.
* Enforces masking, handles chunking & fragmentation, and caps message size.
*/
var FrameDecoder = class {
	maxBytes;
	buffer = Buffer.alloc(0);
	fragOpcode = null;
	fragChunks = [];
	fragBytes = 0;
	constructor(maxBytes = MAX_FRAME_BYTES) {
		this.maxBytes = maxBytes;
	}
	push(chunk) {
		if (chunk.length === 0) return [];
		this.buffer = this.buffer.length === 0 ? chunk : Buffer.concat([this.buffer, chunk]);
		const out = [];
		while (this.buffer.length >= 2) {
			const b0 = this.buffer[0];
			const b1 = this.buffer[1];
			const fin = (b0 & 128) !== 0;
			const rsv = b0 & 112;
			const opcode = b0 & 15;
			const masked = (b1 & 128) !== 0;
			let length = b1 & 127;
			let offset = 2;
			if (rsv !== 0) throw new WsProtocolError(1002, "RSV bits unsupported");
			if (!masked) throw new WsProtocolError(1002, "Client frames must be masked");
			const isControl = opcode >= 8;
			if (isControl && (!fin || length > 125)) throw new WsProtocolError(1002, "Invalid control frame");
			if (length === 126) {
				if (this.buffer.length < 4) break;
				length = this.buffer.readUInt16BE(2);
				offset = 4;
			} else if (length === 127) {
				if (this.buffer.length < 10) break;
				const big = this.buffer.readBigUInt64BE(2);
				if (big > BigInt(this.maxBytes)) throw new WsProtocolError(1009, "Frame exceeds max size");
				length = Number(big);
				offset = 10;
			}
			if (!isControl && length > this.maxBytes) throw new WsProtocolError(1009, "Frame exceeds max size");
			const total = offset + 4 + length;
			if (this.buffer.length < total) break;
			const mask = this.buffer.subarray(offset, offset + 4);
			const maskedPayload = this.buffer.subarray(offset + 4, total);
			const payload = Buffer.allocUnsafe(length);
			for (let i = 0; i < length; i++) payload[i] = maskedPayload[i] ^ mask[i & 3];
			this.buffer = this.buffer.subarray(total);
			if (isControl) {
				out.push({
					opcode,
					payload
				});
				continue;
			}
			if (opcode === OPCODE.CONTINUATION) {
				if (this.fragOpcode === null) throw new WsProtocolError(1002, "Unexpected continuation frame");
				this.fragBytes += payload.length;
				if (this.fragBytes > this.maxBytes) throw new WsProtocolError(1009, "Message exceeds max size");
				this.fragChunks.push(payload);
				if (fin) {
					out.push({
						opcode: this.fragOpcode,
						payload: Buffer.concat(this.fragChunks)
					});
					this.fragOpcode = null;
					this.fragChunks = [];
					this.fragBytes = 0;
				}
			} else if (opcode === OPCODE.TEXT || opcode === OPCODE.BINARY) {
				if (this.fragOpcode !== null) throw new WsProtocolError(1002, "Expected continuation frame");
				if (fin) out.push({
					opcode,
					payload
				});
				else {
					this.fragOpcode = opcode;
					this.fragChunks = [payload];
					this.fragBytes = payload.length;
				}
			} else throw new WsProtocolError(1002, `Unsupported opcode ${opcode}`);
		}
		return out;
	}
};
var SocketConnection = class {
	socket;
	decoder = new FrameDecoder();
	messageListeners = [];
	closeListeners = [];
	closed = false;
	lastSeen = Date.now();
	constructor(socket, head) {
		this.socket = socket;
		socket.on("data", (chunk) => this.onData(chunk));
		socket.on("close", () => this.finish());
		socket.on("end", () => this.finish());
		socket.on("error", () => this.finish());
		if (head.length > 0) this.onData(head);
	}
	isOpen() {
		return !this.closed && !this.socket.destroyed && this.socket.writable;
	}
	send(data) {
		if (!this.isOpen()) return;
		try {
			this.socket.write(encodeFrame(OPCODE.TEXT, Buffer.from(data, "utf8")));
		} catch {
			this.finish();
		}
	}
	ping() {
		if (!this.isOpen()) return false;
		if (Date.now() - this.lastSeen > PONG_TIMEOUT_MS) {
			this.close(1001, "Ping timeout");
			return false;
		}
		try {
			this.socket.write(encodeFrame(OPCODE.PING));
			return true;
		} catch {
			this.finish();
			return false;
		}
	}
	close(code = 1e3, reason = "") {
		if (this.closed) return;
		if (!this.socket.destroyed && this.socket.writable) try {
			const reasonBuf = Buffer.from(reason.slice(0, 100), "utf8");
			const payload = Buffer.allocUnsafe(2 + reasonBuf.length);
			payload.writeUInt16BE(code, 0);
			reasonBuf.copy(payload, 2);
			this.socket.write(encodeFrame(OPCODE.CLOSE, payload));
			this.socket.end();
		} catch {
			this.socket.destroy();
		}
		this.finish();
	}
	onMessage(fn) {
		this.messageListeners.push(fn);
	}
	onClose(fn) {
		this.closeListeners.push(fn);
	}
	onData(chunk) {
		if (this.closed) return;
		this.lastSeen = Date.now();
		let frames;
		try {
			frames = this.decoder.push(chunk);
		} catch (error) {
			const code = error instanceof WsProtocolError ? error.code : 1002;
			const msg = error instanceof WsProtocolError ? error.message : "Protocol error";
			this.close(code, msg);
			return;
		}
		for (const frame of frames) {
			if (frame.opcode === OPCODE.CLOSE) {
				this.close(1e3);
				return;
			}
			if (frame.opcode === OPCODE.PING) {
				if (this.isOpen()) try {
					this.socket.write(encodeFrame(OPCODE.PONG, frame.payload));
				} catch {
					this.finish();
				}
				continue;
			}
			if (frame.opcode === OPCODE.PONG) continue;
			if (frame.opcode === OPCODE.TEXT) {
				const text = frame.payload.toString("utf8");
				for (const fn of this.messageListeners) fn(text);
			}
		}
	}
	finish() {
		if (this.closed) return;
		this.closed = true;
		if (!this.socket.destroyed) this.socket.destroy();
		for (const fn of this.closeListeners) fn();
	}
};
function computeAcceptKey(key) {
	return createHash("sha1").update(key + WS_GUID).digest("base64");
}
function attachWebSocketServer(server, path, onConnection) {
	const clients = /* @__PURE__ */ new Set();
	const pingTimer = setInterval(() => {
		for (const client of clients) if (!client.ping()) clients.delete(client);
	}, PING_INTERVAL_MS);
	pingTimer.unref?.();
	const onUpgrade = (req, socket, head) => {
		let pathname = "";
		try {
			pathname = new URL(req.url || "/", "http://localhost").pathname;
		} catch {
			socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
			return;
		}
		if (pathname !== path) {
			socket.end("HTTP/1.1 404 Not Found\r\n\r\n");
			return;
		}
		const upgrade = (req.headers.upgrade || "").toLowerCase();
		const key = req.headers["sec-websocket-key"];
		const version = req.headers["sec-websocket-version"];
		if (upgrade !== "websocket" || typeof key !== "string" || !key.trim() || version !== "13") {
			socket.end("HTTP/1.1 400 Bad Request\r\n\r\n");
			return;
		}
		const accept = computeAcceptKey(key.trim());
		socket.write(`HTTP/1.1 101 Switching Protocols\r
Upgrade: websocket\r
Connection: Upgrade\r
Sec-WebSocket-Accept: ${accept}\r\n\r\n`);
		if ("setNoDelay" in socket && typeof socket.setNoDelay === "function") socket.setNoDelay(true);
		const conn = new SocketConnection(socket, head);
		clients.add(conn);
		conn.onClose(() => clients.delete(conn));
		onConnection(conn, req);
	};
	server.on("upgrade", onUpgrade);
	return { close() {
		clearInterval(pingTimer);
		server.off("upgrade", onUpgrade);
		for (const client of clients) client.close(1001, "Server shutting down");
		clients.clear();
	} };
}
// server/index.ts
const VERSION = "1.0.0";
const MIME = {
	".html": "text/html; charset=utf-8",
	".css": "text/css; charset=utf-8",
	".js": "text/javascript; charset=utf-8",
	".mjs": "text/javascript; charset=utf-8",
	".webmanifest": "application/manifest+json; charset=utf-8",
	".json": "application/json; charset=utf-8",
	".woff2": "font/woff2",
	".svg": "image/svg+xml",
	".png": "image/png",
	".webp": "image/webp",
	".mp3": "audio/mpeg",
	".wav": "audio/wav",
	".ico": "image/x-icon",
	".txt": "text/plain; charset=utf-8"
};
const DIST_ROOT = resolve("dist");
const files = /* @__PURE__ */ new Map();
function walk(dir, prefix) {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		const fullPath = join(dir, entry.name);
		const urlPath = `${prefix}/${entry.name}`;
		if (entry.isDirectory()) {
			walk(fullPath, urlPath);
			continue;
		}
		if (!entry.isFile()) continue;
		const type = MIME[extname(fullPath)] ?? "application/octet-stream";
		const data = readFileSync(fullPath);
		const gz = /text\/|json|svg/.test(type) ? gzipSync(data, { level: 6 }) : null;
		files.set(urlPath, {
			data,
			gzip: gz && gz.length < data.length ? gz : null,
			type,
			cacheControl: /^\/static\/[^/]+-[\w-]{8}\./.test(urlPath) ? "public, max-age=31536000, immutable" : "no-cache"
		});
	}
}
walk(DIST_ROOT, "");
if (!files.has("/index.html")) throw new Error(`Missing built index.html in ${DIST_ROOT}`);
const rooms = new RoomManager();
const port = Number(process.env.PORT) || 8080;
const server = createServer((req, res) => {
	if (req.method !== "GET" && req.method !== "HEAD") {
		res.writeHead(405, { Allow: "GET, HEAD" }).end();
		return;
	}
	let pathname;
	try {
		pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
	} catch {
		res.writeHead(400).end();
		return;
	}
	if (pathname === "/api/health") {
		const payload = Buffer.from(JSON.stringify({
			ok: true,
			version: VERSION,
			rooms: rooms.count()
		}), "utf8");
		res.writeHead(200, {
			"Content-Type": "application/json; charset=utf-8",
			"Content-Length": payload.length,
			"Cache-Control": "no-store",
			"X-Content-Type-Options": "nosniff"
		});
		if (req.method === "HEAD") res.end();
		else res.end(payload);
		return;
	}
	const key = pathname === "/" ? "/index.html" : pathname;
	const file = files.get(key);
	if (!file) {
		res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("Not Found");
		return;
	}
	const acceptEncoding = String(req.headers["accept-encoding"] || "");
	const compressed = Boolean(file.gzip && /\bgzip\b/.test(acceptEncoding));
	const body = compressed ? file.gzip : file.data;
	res.writeHead(200, {
		"Content-Type": file.type,
		"Content-Length": body.length,
		Vary: "Accept-Encoding",
		"Cache-Control": file.cacheControl,
		"X-Content-Type-Options": "nosniff",
		...compressed ? { "Content-Encoding": "gzip" } : {}
	});
	if (req.method === "HEAD") res.end();
	else res.end(body);
});
const wsServer = attachWebSocketServer(server, "/ws/versus", (ws) => rooms.attach(ws));
server.listen(port, "0.0.0.0", () => {
	console.log(`dao-vang v${VERSION} listening on http://0.0.0.0:${port} (${files.size} files)`);
});
const shutdown = () => {
	wsServer.close();
	rooms.dispose();
	server.close(() => process.exit(0));
	setTimeout(() => process.exit(0), 3e3).unref?.();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
export {};
