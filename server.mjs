import { createServer } from "node:http";
import { readFileSync, readdirSync } from "node:fs";
import { extname, join, resolve } from "node:path";
import { gzipSync } from "node:zlib";
import { getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore } from "firebase-admin/firestore";
import { createHash, randomInt } from "node:crypto";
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
/** Spawn region for generated items, inside the reachable cone. */
const SPAWN = {
	top: 450,
	bottom: 1030,
	left: 44,
	right: 1876,
	padding: 22,
	coneMarginDeg: 4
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
	{
		id: "canyon-1",
		world: "canyon",
		index: 1,
		nameKey: "level.canyon.1",
		tipKey: "tip.canyon",
		time: 60,
		target: 2200,
		starTargets: [
			2200,
			2900,
			3600
		],
		seed: 411e5,
		counts: {
			"gold-small": 4,
			"gold-medium": 4,
			"gold-large": 2,
			"ancient-gold": 2,
			"sun-crystal": 2,
			"rock-small": 4,
			fossil: 1,
			"mystery-bag": 1
		},
		dynamites: 2
	},
	{
		id: "canyon-2",
		world: "canyon",
		index: 2,
		nameKey: "level.canyon.2",
		time: 58,
		target: 2800,
		starTargets: [
			2800,
			3700,
			4500
		],
		seed: 412e5,
		counts: {
			"gold-small": 3,
			"gold-medium": 4,
			"gold-large": 2,
			"ancient-gold": 3,
			"sun-crystal": 3,
			"rock-small": 3,
			fossil: 2,
			"dino-skull": 1
		},
		dynamites: 2
	},
	{
		id: "canyon-3",
		world: "canyon",
		index: 3,
		nameKey: "level.canyon.3",
		time: 56,
		target: 2800,
		starTargets: [
			2800,
			3700,
			4500
		],
		seed: 413e5,
		counts: {
			"gold-small": 3,
			"gold-medium": 3,
			"gold-large": 2,
			"ancient-gold": 3,
			"sun-crystal": 3,
			"rock-big": 1,
			fossil: 2,
			tnt: 2,
			"mystery-bag": 1
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "canyon-4",
		world: "canyon",
		index: 4,
		nameKey: "level.canyon.4",
		time: 55,
		target: 3100,
		starTargets: [
			3100,
			4100,
			5e3
		],
		seed: 414e5,
		counts: {
			"gold-medium": 3,
			"gold-large": 2,
			"ancient-gold": 3,
			"sun-crystal": 4,
			fossil: 2,
			"dino-skull": 1,
			mole: 2,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "canyon-5",
		world: "canyon",
		index: 5,
		nameKey: "level.canyon.5",
		time: 54,
		target: 2800,
		starTargets: [
			2800,
			3700,
			4500
		],
		seed: 41571273,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"ancient-gold": 3,
			"sun-crystal": 4,
			"rock-big": 2,
			fossil: 1,
			tnt: 3,
			"mystery-bag": 1
		},
		dynamites: 3,
		rules: ["tnt-chain"]
	},
	{
		id: "canyon-6",
		world: "canyon",
		index: 6,
		nameKey: "level.canyon.6",
		time: 52,
		target: 2800,
		starTargets: [
			2800,
			3700,
			4500
		],
		seed: 416e5,
		counts: {
			"gold-medium": 3,
			"ancient-gold": 3,
			"sun-crystal": 5,
			"dino-skull": 1,
			fossil: 2,
			"mole-gem": 2,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "canyon-7",
		world: "canyon",
		index: 7,
		nameKey: "level.canyon.7",
		time: 50,
		swingPeriod: 2.9,
		target: 2200,
		starTargets: [
			2200,
			2900,
			3600
		],
		seed: 417e5,
		counts: {
			"gold-medium": 2,
			"gold-large": 2,
			"ancient-gold": 4,
			"sun-crystal": 5,
			fossil: 2,
			"dino-skull": 1,
			"mole-gem": 2,
			tnt: 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "swamp-1",
		world: "swamp",
		index: 1,
		nameKey: "level.swamp.1",
		tipKey: "tip.swamp",
		time: 58,
		target: 2700,
		starTargets: [
			2700,
			3600,
			4400
		],
		seed: 421e5,
		counts: {
			"gold-small": 3,
			"gold-medium": 3,
			emerald: 3,
			opal: 3,
			lotus: 2,
			mushroom: 1,
			"rock-small": 4,
			"rock-big": 1
		},
		dynamites: 2
	},
	{
		id: "swamp-2",
		world: "swamp",
		index: 2,
		nameKey: "level.swamp.2",
		time: 56,
		target: 3700,
		starTargets: [
			3700,
			4900,
			6e3
		],
		seed: 422e5,
		counts: {
			"gold-medium": 3,
			emerald: 4,
			opal: 3,
			pearl: 2,
			lotus: 1,
			mushroom: 2,
			spikes: 2,
			"rock-small": 3
		},
		dynamites: 2
	},
	{
		id: "swamp-3",
		world: "swamp",
		index: 3,
		nameKey: "level.swamp.3",
		time: 54,
		target: 4600,
		starTargets: [
			4600,
			6100,
			7500
		],
		seed: 42307919,
		counts: {
			"gold-medium": 2,
			emerald: 4,
			opal: 4,
			pearl: 2,
			lotus: 2,
			spikes: 2,
			"rock-big": 1,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "swamp-4",
		world: "swamp",
		index: 4,
		nameKey: "level.swamp.4",
		time: 52,
		target: 4200,
		starTargets: [
			4200,
			5500,
			6800
		],
		seed: 424e5,
		counts: {
			"gold-medium": 2,
			emerald: 4,
			pearl: 3,
			opal: 3,
			mushroom: 2,
			spikes: 3,
			mole: 2,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "swamp-5",
		world: "swamp",
		index: 5,
		nameKey: "level.swamp.5",
		time: 52,
		target: 5100,
		starTargets: [
			5100,
			6700,
			8300
		],
		seed: 425e5,
		counts: {
			"gold-medium": 2,
			emerald: 5,
			pearl: 3,
			opal: 2,
			lotus: 2,
			spikes: 3,
			tnt: 3,
			"rock-small": 2
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "swamp-6",
		world: "swamp",
		index: 6,
		nameKey: "level.swamp.6",
		time: 50,
		target: 5100,
		starTargets: [
			5100,
			6700,
			8300
		],
		seed: 426e5,
		counts: {
			emerald: 5,
			pearl: 3,
			opal: 3,
			lotus: 2,
			mushroom: 1,
			spikes: 3,
			"mole-gem": 2,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "swamp-7",
		world: "swamp",
		index: 7,
		nameKey: "level.swamp.7",
		time: 48,
		swingPeriod: 2.85,
		target: 6400,
		starTargets: [
			6400,
			8400,
			10400
		],
		seed: 42707919,
		counts: {
			emerald: 6,
			pearl: 4,
			opal: 2,
			lotus: 2,
			mushroom: 1,
			spikes: 4,
			"mole-gem": 2,
			tnt: 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "crystal-1",
		world: "crystal",
		index: 1,
		nameKey: "level.crystal.1",
		tipKey: "tip.crystal",
		time: 58,
		target: 6e3,
		starTargets: [
			6e3,
			7900,
			9700
		],
		seed: 431e5,
		counts: {
			"gold-small": 2,
			"gold-medium": 2,
			"ice-crystal": 4,
			"diamond-pink": 3,
			amethyst: 2,
			"rock-small": 4,
			opal: 2
		},
		dynamites: 2
	},
	{
		id: "crystal-2",
		world: "crystal",
		index: 2,
		nameKey: "level.crystal.2",
		time: 55,
		target: 5900,
		starTargets: [
			5900,
			7800,
			9600
		],
		seed: 432e5,
		counts: {
			"gold-medium": 2,
			"ice-crystal": 4,
			"diamond-pink": 4,
			amethyst: 3,
			spikes: 2,
			"rock-small": 3,
			"rock-big": 1
		},
		dynamites: 2
	},
	{
		id: "crystal-3",
		world: "crystal",
		index: 3,
		nameKey: "level.crystal.3",
		time: 54,
		target: 2900,
		starTargets: [
			2900,
			3800,
			4700
		],
		seed: 433e5,
		counts: {
			"gold-medium": 2,
			"ice-crystal": 4,
			"diamond-pink": 3,
			amethyst: 3,
			spikes: 2,
			tnt: 2,
			"rock-small": 3
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "crystal-4",
		world: "crystal",
		index: 4,
		nameKey: "level.crystal.4",
		time: 52,
		target: 7600,
		starTargets: [
			7600,
			1e4,
			12300
		],
		seed: 434e5,
		counts: {
			"ice-crystal": 5,
			"diamond-pink": 4,
			amethyst: 4,
			opal: 2,
			spikes: 3,
			"rock-big": 1,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "crystal-5",
		world: "crystal",
		index: 5,
		nameKey: "level.crystal.5",
		time: 50,
		target: 3500,
		starTargets: [
			3500,
			4600,
			5700
		],
		seed: 435e5,
		counts: {
			"ice-crystal": 5,
			"diamond-pink": 3,
			amethyst: 4,
			spikes: 3,
			tnt: 3,
			"rock-small": 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "crystal-6",
		world: "crystal",
		index: 6,
		nameKey: "level.crystal.6",
		time: 48,
		target: 7300,
		starTargets: [
			7300,
			9600,
			11800
		],
		seed: 436e5,
		counts: {
			"ice-crystal": 5,
			"diamond-pink": 5,
			amethyst: 5,
			spikes: 3,
			"mole-gem": 1,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "crystal-7",
		world: "crystal",
		index: 7,
		nameKey: "level.crystal.7",
		time: 46,
		swingPeriod: 2.8,
		target: 10500,
		starTargets: [
			10500,
			13900,
			17e3
		],
		seed: 43723757,
		counts: {
			"ice-crystal": 5,
			"diamond-pink": 4,
			amethyst: 6,
			spikes: 4,
			"rock-small": 2,
			tnt: 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "pirate-1",
		world: "pirate",
		index: 1,
		nameKey: "level.pirate.1",
		tipKey: "tip.pirate",
		time: 58,
		target: 3400,
		starTargets: [
			3400,
			4500,
			5500
		],
		seed: 441e5,
		counts: {
			"gold-small": 2,
			"gold-bag": 2,
			"sea-coin": 4,
			chest: 2,
			pearl: 2,
			"rock-small": 4,
			"mystery-bag": 1
		},
		dynamites: 2
	},
	{
		id: "pirate-2",
		world: "pirate",
		index: 2,
		nameKey: "level.pirate.2",
		time: 56,
		target: 2300,
		starTargets: [
			2300,
			3e3,
			3700
		],
		seed: 44207919,
		counts: {
			"gold-medium": 2,
			"gold-bag": 2,
			"sea-coin": 5,
			chest: 2,
			pearl: 3,
			"rock-small": 3,
			"rock-big": 1
		},
		dynamites: 2
	},
	{
		id: "pirate-3",
		world: "pirate",
		index: 3,
		nameKey: "level.pirate.3",
		time: 54,
		target: 3e3,
		starTargets: [
			3e3,
			4e3,
			4900
		],
		seed: 443e5,
		counts: {
			"gold-bag": 2,
			"sea-coin": 5,
			chest: 2,
			pearl: 3,
			"rock-small": 3,
			"sea-mine": 2,
			"mystery-bag": 1
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "pirate-4",
		world: "pirate",
		index: 4,
		nameKey: "level.pirate.4",
		time: 52,
		target: 4300,
		starTargets: [
			4300,
			5700,
			7e3
		],
		seed: 44407919,
		counts: {
			"gold-medium": 2,
			"sea-coin": 5,
			chest: 3,
			pearl: 4,
			crown: 1,
			"rock-big": 1,
			"sea-mine": 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "pirate-5",
		world: "pirate",
		index: 5,
		nameKey: "level.pirate.5",
		time: 50,
		target: 6900,
		starTargets: [
			6900,
			9100,
			11200
		],
		seed: 46250101,
		counts: {
			"gold-bag": 2,
			"sea-coin": 4,
			chest: 3,
			pearl: 4,
			crown: 1,
			"rock-small": 2,
			"sea-mine": 3
		},
		dynamites: 3,
		rules: ["tnt-chain"]
	},
	{
		id: "pirate-6",
		world: "pirate",
		index: 6,
		nameKey: "level.pirate.6",
		time: 48,
		target: 4200,
		starTargets: [
			4200,
			5500,
			6800
		],
		seed: 44607919,
		counts: {
			"sea-coin": 6,
			chest: 3,
			pearl: 4,
			crown: 2,
			"rock-small": 3,
			"sea-mine": 3
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "pirate-7",
		world: "pirate",
		index: 7,
		nameKey: "level.pirate.7",
		time: 46,
		swingPeriod: 2.8,
		target: 7600,
		starTargets: [
			7600,
			1e4,
			12300
		],
		seed: 447e5,
		counts: {
			"sea-coin": 6,
			chest: 3,
			pearl: 5,
			crown: 2,
			"gold-bag": 2,
			"rock-small": 2,
			"sea-mine": 4
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "sakura-1",
		world: "sakura",
		index: 1,
		nameKey: "level.sakura.1",
		tipKey: "tip.sakura",
		time: 56,
		target: 2900,
		starTargets: [
			2900,
			3800,
			4700
		],
		seed: 451e5,
		counts: {
			"gold-small": 2,
			"gold-medium": 3,
			"diamond-pink": 4,
			emerald: 3,
			lotus: 2,
			mushroom: 1,
			"rock-small": 4
		},
		dynamites: 2
	},
	{
		id: "sakura-2",
		world: "sakura",
		index: 2,
		nameKey: "level.sakura.2",
		time: 54,
		target: 5100,
		starTargets: [
			5100,
			6700,
			8300
		],
		seed: 452e5,
		counts: {
			"gold-medium": 2,
			"diamond-pink": 4,
			emerald: 4,
			crown: 1,
			lotus: 2,
			mushroom: 1,
			"mole-gem": 1,
			"rock-small": 3
		},
		dynamites: 2
	},
	{
		id: "sakura-3",
		world: "sakura",
		index: 3,
		nameKey: "level.sakura.3",
		time: 52,
		target: 5700,
		starTargets: [
			5700,
			7500,
			9200
		],
		seed: 453e5,
		counts: {
			"diamond-pink": 4,
			emerald: 4,
			crown: 2,
			lotus: 2,
			"rock-small": 3,
			tnt: 2,
			"mystery-bag": 1
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "sakura-4",
		world: "sakura",
		index: 4,
		nameKey: "level.sakura.4",
		time: 50,
		target: 4800,
		starTargets: [
			4800,
			6300,
			7800
		],
		seed: 454e5,
		counts: {
			"diamond-pink": 5,
			emerald: 4,
			crown: 2,
			mushroom: 2,
			"mole-gem": 2,
			"rock-big": 1,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "sakura-5",
		world: "sakura",
		index: 5,
		nameKey: "level.sakura.5",
		time: 48,
		target: 7700,
		starTargets: [
			7700,
			10200,
			12500
		],
		seed: 45507919,
		counts: {
			"diamond-pink": 5,
			emerald: 4,
			crown: 3,
			lotus: 2,
			"mole-gem": 2,
			tnt: 3,
			"rock-small": 2
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "sakura-6",
		world: "sakura",
		index: 6,
		nameKey: "level.sakura.6",
		time: 46,
		target: 7300,
		starTargets: [
			7300,
			9600,
			11800
		],
		seed: 456e5,
		counts: {
			"diamond-pink": 6,
			emerald: 5,
			crown: 3,
			lotus: 2,
			mushroom: 1,
			"mole-gem": 2,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "sakura-7",
		world: "sakura",
		index: 7,
		nameKey: "level.sakura.7",
		time: 44,
		swingPeriod: 2.75,
		target: 8200,
		starTargets: [
			8200,
			10800,
			13300
		],
		seed: 457e5,
		counts: {
			"diamond-pink": 6,
			emerald: 5,
			crown: 4,
			lotus: 2,
			"mole-gem": 2,
			"rock-small": 2,
			tnt: 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "steampunk-1",
		world: "steampunk",
		index: 1,
		nameKey: "level.steampunk.1",
		tipKey: "tip.steampunk",
		time: 56,
		target: 6200,
		starTargets: [
			6200,
			8200,
			1e4
		],
		seed: 461e5,
		counts: {
			"gold-medium": 2,
			bullion: 4,
			"diamond-black": 2,
			idol: 1,
			spikes: 3,
			"rock-small": 3,
			"rock-big": 1
		},
		dynamites: 2
	},
	{
		id: "steampunk-2",
		world: "steampunk",
		index: 2,
		nameKey: "level.steampunk.2",
		time: 54,
		target: 7900,
		starTargets: [
			7900,
			10400,
			12800
		],
		seed: 462e5,
		counts: {
			bullion: 5,
			"diamond-black": 3,
			idol: 1,
			spikes: 4,
			"rock-small": 3,
			"mystery-bag": 1
		},
		dynamites: 2
	},
	{
		id: "steampunk-3",
		world: "steampunk",
		index: 3,
		nameKey: "level.steampunk.3",
		time: 52,
		target: 6800,
		starTargets: [
			6800,
			9e3,
			11e3
		],
		seed: 46307919,
		counts: {
			bullion: 5,
			"diamond-black": 3,
			idol: 1,
			spikes: 3,
			"rock-small": 2,
			tnt: 2,
			"gold-large": 1
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "steampunk-4",
		world: "steampunk",
		index: 4,
		nameKey: "level.steampunk.4",
		time: 50,
		target: 8700,
		starTargets: [
			8700,
			11500,
			14100
		],
		seed: 46415838,
		counts: {
			bullion: 5,
			"diamond-black": 4,
			idol: 1,
			spikes: 4,
			"rock-small": 2,
			tnt: 3
		},
		dynamites: 3,
		rules: ["tnt-chain"]
	},
	{
		id: "steampunk-5",
		world: "steampunk",
		index: 5,
		nameKey: "level.steampunk.5",
		time: 48,
		target: 11600,
		starTargets: [
			11600,
			15300,
			18800
		],
		seed: 465e5,
		counts: {
			bullion: 6,
			"diamond-black": 4,
			crown: 2,
			idol: 1,
			spikes: 4,
			tnt: 3,
			"rock-small": 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "steampunk-6",
		world: "steampunk",
		index: 6,
		nameKey: "level.steampunk.6",
		time: 46,
		target: 7700,
		starTargets: [
			7700,
			10200,
			12500
		],
		seed: 466e5,
		counts: {
			bullion: 6,
			"diamond-black": 5,
			crown: 2,
			idol: 1,
			spikes: 5,
			"rock-small": 2,
			tnt: 3
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "steampunk-7",
		world: "steampunk",
		index: 7,
		nameKey: "level.steampunk.7",
		time: 44,
		swingPeriod: 2.75,
		target: 9900,
		starTargets: [
			9900,
			13100,
			16e3
		],
		seed: 46779191,
		counts: {
			bullion: 6,
			"diamond-black": 5,
			crown: 3,
			idol: 1,
			spikes: 5,
			"rock-small": 2,
			tnt: 4
		},
		dynamites: 3,
		rules: ["tnt-chain"]
	},
	{
		id: "arctic-1",
		world: "arctic",
		index: 1,
		nameKey: "level.arctic.1",
		tipKey: "tip.arctic",
		time: 54,
		swingPeriod: 2.8,
		target: 2200,
		starTargets: [
			2200,
			2900,
			3600
		],
		seed: 47171271,
		counts: {
			"ice-crystal": 5,
			diamond: 4,
			"star-shard": 2,
			"gold-medium": 2,
			"rock-small": 3,
			"rock-big": 1
		},
		dynamites: 2
	},
	{
		id: "arctic-2",
		world: "arctic",
		index: 2,
		nameKey: "level.arctic.2",
		time: 52,
		swingPeriod: 2.75,
		target: 3100,
		starTargets: [
			3100,
			4100,
			5e3
		],
		seed: 472e5,
		counts: {
			"ice-crystal": 5,
			"diamond-pink": 4,
			"star-shard": 2,
			"gold-bag": 2,
			"rock-small": 3,
			"mole-gem": 1
		},
		dynamites: 2
	},
	{
		id: "arctic-3",
		world: "arctic",
		index: 3,
		nameKey: "level.arctic.3",
		time: 50,
		swingPeriod: 2.7,
		target: 2200,
		starTargets: [
			2200,
			2900,
			3600
		],
		seed: 473e5,
		counts: {
			"ice-crystal": 5,
			diamond: 4,
			"star-shard": 3,
			"rock-small": 3,
			tnt: 2,
			"mystery-bag": 1
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "arctic-4",
		world: "arctic",
		index: 4,
		nameKey: "level.arctic.4",
		time: 48,
		swingPeriod: 2.65,
		target: 3300,
		starTargets: [
			3300,
			4400,
			5300
		],
		seed: 47518785,
		counts: {
			"ice-crystal": 6,
			"diamond-pink": 4,
			"star-shard": 3,
			"mole-gem": 2,
			"rock-big": 1,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "arctic-5",
		world: "arctic",
		index: 5,
		nameKey: "level.arctic.5",
		time: 46,
		swingPeriod: 2.65,
		target: 3e3,
		starTargets: [
			3e3,
			4e3,
			4900
		],
		seed: 48291900,
		counts: {
			"ice-crystal": 6,
			diamond: 5,
			"star-shard": 3,
			"rock-small": 2,
			tnt: 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "arctic-6",
		world: "arctic",
		index: 6,
		nameKey: "level.arctic.6",
		time: 44,
		swingPeriod: 2.6,
		target: 3400,
		starTargets: [
			3400,
			4500,
			5500
		],
		seed: 48233520,
		counts: {
			"ice-crystal": 6,
			"diamond-pink": 5,
			"star-shard": 4,
			"mole-gem": 2,
			tnt: 3,
			"rock-small": 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "arctic-7",
		world: "arctic",
		index: 7,
		nameKey: "level.arctic.7",
		time: 42,
		swingPeriod: 2.55,
		target: 2800,
		starTargets: [
			2800,
			3900,
			5e3
		],
		seed: 47921732,
		counts: {
			"ice-crystal": 6,
			"diamond-pink": 5,
			"star-shard": 5,
			"mole-gem": 2,
			tnt: 4,
			"rock-small": 2
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "atlantis-1",
		world: "atlantis",
		index: 1,
		nameKey: "level.atlantis.1",
		tipKey: "tip.atlantis",
		time: 54,
		target: 2900,
		starTargets: [
			2900,
			3800,
			4700
		],
		seed: 481e5,
		counts: {
			"sea-coin": 5,
			pearl: 4,
			chest: 2,
			crown: 2,
			idol: 1,
			"rock-small": 3
		},
		dynamites: 2
	},
	{
		id: "atlantis-2",
		world: "atlantis",
		index: 2,
		nameKey: "level.atlantis.2",
		time: 52,
		target: 7300,
		starTargets: [
			7300,
			9600,
			11800
		],
		seed: 482e5,
		counts: {
			"sea-coin": 5,
			pearl: 4,
			chest: 2,
			crown: 3,
			idol: 1,
			spikes: 2,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "atlantis-3",
		world: "atlantis",
		index: 3,
		nameKey: "level.atlantis.3",
		time: 50,
		target: 3600,
		starTargets: [
			3600,
			4800,
			5800
		],
		seed: 483e5,
		counts: {
			"sea-coin": 5,
			pearl: 4,
			chest: 3,
			crown: 3,
			idol: 1,
			"sea-mine": 2,
			"rock-small": 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "atlantis-4",
		world: "atlantis",
		index: 4,
		nameKey: "level.atlantis.4",
		time: 48,
		target: 5100,
		starTargets: [
			5100,
			6700,
			8300
		],
		seed: 48407919,
		counts: {
			"sea-coin": 6,
			pearl: 4,
			chest: 3,
			crown: 3,
			idol: 1,
			spikes: 3,
			"sea-mine": 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "atlantis-5",
		world: "atlantis",
		index: 5,
		nameKey: "level.atlantis.5",
		time: 46,
		target: 6100,
		starTargets: [
			6100,
			8100,
			9900
		],
		seed: 485e5,
		counts: {
			"sea-coin": 5,
			pearl: 5,
			chest: 3,
			crown: 3,
			idol: 1,
			spikes: 2,
			"sea-mine": 3
		},
		dynamites: 3,
		rules: ["tnt-chain"]
	},
	{
		id: "atlantis-6",
		world: "atlantis",
		index: 6,
		nameKey: "level.atlantis.6",
		time: 44,
		target: 6900,
		starTargets: [
			6900,
			9100,
			11200
		],
		seed: 48623757,
		counts: {
			"sea-coin": 6,
			pearl: 5,
			chest: 3,
			crown: 4,
			idol: 1,
			spikes: 3,
			"sea-mine": 3
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "atlantis-7",
		world: "atlantis",
		index: 7,
		nameKey: "level.atlantis.7",
		time: 42,
		swingPeriod: 2.65,
		target: 5400,
		starTargets: [
			5400,
			7100,
			8700
		],
		seed: 487e5,
		counts: {
			"sea-coin": 6,
			pearl: 5,
			chest: 3,
			crown: 5,
			idol: 1,
			spikes: 3,
			"sea-mine": 4
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "sky-1",
		world: "sky",
		index: 1,
		nameKey: "level.sky.1",
		tipKey: "tip.sky",
		time: 52,
		swingPeriod: 2.75,
		target: 9e3,
		starTargets: [
			9e3,
			11900,
			14600
		],
		seed: 491e5,
		counts: {
			"sun-crystal": 4,
			"diamond-pink": 3,
			amethyst: 3,
			"star-shard": 2,
			opal: 2,
			"rock-small": 3
		},
		dynamites: 2
	},
	{
		id: "sky-2",
		world: "sky",
		index: 2,
		nameKey: "level.sky.2",
		time: 50,
		swingPeriod: 2.7,
		target: 3100,
		starTargets: [
			3100,
			4100,
			5e3
		],
		seed: 492e5,
		counts: {
			"sun-crystal": 4,
			"diamond-pink": 4,
			amethyst: 4,
			"star-shard": 2,
			"rock-small": 3,
			meteor: 1
		},
		dynamites: 2
	},
	{
		id: "sky-3",
		world: "sky",
		index: 3,
		nameKey: "level.sky.3",
		time: 48,
		swingPeriod: 2.65,
		target: 10800,
		starTargets: [
			10800,
			14300,
			17500
		],
		seed: 493e5,
		counts: {
			"sun-crystal": 4,
			"diamond-pink": 3,
			amethyst: 4,
			"star-shard": 3,
			meteor: 2,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "sky-4",
		world: "sky",
		index: 4,
		nameKey: "level.sky.4",
		time: 46,
		swingPeriod: 2.6,
		target: 9200,
		starTargets: [
			9200,
			12100,
			14900
		],
		seed: 494e5,
		counts: {
			"sun-crystal": 5,
			"diamond-pink": 4,
			amethyst: 5,
			"star-shard": 3,
			meteor: 2,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "sky-5",
		world: "sky",
		index: 5,
		nameKey: "level.sky.5",
		time: 44,
		swingPeriod: 2.6,
		target: 11600,
		starTargets: [
			11600,
			15300,
			18800
		],
		seed: 495e5,
		counts: {
			"sun-crystal": 4,
			"diamond-pink": 4,
			amethyst: 5,
			"star-shard": 4,
			meteor: 3,
			tnt: 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "sky-6",
		world: "sky",
		index: 6,
		nameKey: "level.sky.6",
		time: 42,
		swingPeriod: 2.55,
		target: 9300,
		starTargets: [
			9300,
			12300,
			15100
		],
		seed: 496e5,
		counts: {
			"sun-crystal": 5,
			"diamond-pink": 4,
			amethyst: 6,
			"star-shard": 4,
			meteor: 3,
			tnt: 3
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "sky-7",
		world: "sky",
		index: 7,
		nameKey: "level.sky.7",
		time: 40,
		swingPeriod: 2.5,
		target: 5400,
		starTargets: [
			5400,
			7100,
			8700
		],
		seed: 49715838,
		counts: {
			"sun-crystal": 5,
			"diamond-pink": 5,
			amethyst: 6,
			"star-shard": 5,
			meteor: 4,
			tnt: 4
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "magma-1",
		world: "magma",
		index: 1,
		nameKey: "level.magma.1",
		tipKey: "tip.magma",
		time: 50,
		swingPeriod: 2.7,
		target: 8800,
		starTargets: [
			8800,
			11600,
			14300
		],
		seed: 501e5,
		counts: {
			"hot-gold": 3,
			ruby: 5,
			"diamond-black": 3,
			obsidian: 2,
			"rock-small": 3
		},
		dynamites: 2
	},
	{
		id: "magma-2",
		world: "magma",
		index: 2,
		nameKey: "level.magma.2",
		time: 48,
		swingPeriod: 2.65,
		target: 9700,
		starTargets: [
			9700,
			12800,
			15700
		],
		seed: 502e5,
		counts: {
			"hot-gold": 3,
			ruby: 5,
			"diamond-black": 4,
			obsidian: 3,
			"rock-small": 2
		},
		dynamites: 2
	},
	{
		id: "magma-3",
		world: "magma",
		index: 3,
		nameKey: "level.magma.3",
		time: 46,
		swingPeriod: 2.6,
		target: 9700,
		starTargets: [
			9700,
			12800,
			15700
		],
		seed: 503e5,
		counts: {
			"hot-gold": 3,
			ruby: 5,
			"diamond-black": 4,
			obsidian: 2,
			tnt: 2,
			"rock-small": 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "magma-4",
		world: "magma",
		index: 4,
		nameKey: "level.magma.4",
		time: 44,
		swingPeriod: 2.6,
		target: 10500,
		starTargets: [
			10500,
			13900,
			17e3
		],
		seed: 50447514,
		counts: {
			"hot-gold": 4,
			ruby: 5,
			"diamond-black": 4,
			obsidian: 2,
			tnt: 3
		},
		dynamites: 3,
		rules: ["tnt-chain"]
	},
	{
		id: "magma-5",
		world: "magma",
		index: 5,
		nameKey: "level.magma.5",
		time: 42,
		swingPeriod: 2.55,
		target: 12100,
		starTargets: [
			12100,
			16e3,
			19600
		],
		seed: 505e5,
		counts: {
			"hot-gold": 4,
			ruby: 6,
			"diamond-black": 5,
			obsidian: 2,
			tnt: 3
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "magma-6",
		world: "magma",
		index: 6,
		nameKey: "level.magma.6",
		time: 40,
		swingPeriod: 2.5,
		target: 11100,
		starTargets: [
			11100,
			14700,
			18e3
		],
		seed: 506e5,
		counts: {
			"hot-gold": 4,
			ruby: 6,
			"diamond-black": 6,
			obsidian: 3,
			tnt: 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "magma-7",
		world: "magma",
		index: 7,
		nameKey: "level.magma.7",
		time: 38,
		swingPeriod: 2.45,
		target: 13300,
		starTargets: [
			13300,
			17600,
			21500
		],
		seed: 50707919,
		counts: {
			"hot-gold": 4,
			ruby: 6,
			"diamond-black": 6,
			"star-shard": 2,
			obsidian: 3,
			tnt: 4
		},
		dynamites: 3,
		rules: ["tnt-chain"]
	},
	{
		id: "cyber-1",
		world: "cyber",
		index: 1,
		nameKey: "level.cyber.1",
		tipKey: "tip.cyber",
		time: 48,
		swingPeriod: 2.6,
		target: 11300,
		starTargets: [
			11300,
			14900,
			18300
		],
		seed: 511e5,
		counts: {
			bullion: 3,
			"diamond-black": 4,
			amethyst: 4,
			"star-shard": 2,
			spikes: 3,
			meteor: 2
		},
		dynamites: 2
	},
	{
		id: "cyber-2",
		world: "cyber",
		index: 2,
		nameKey: "level.cyber.2",
		time: 46,
		swingPeriod: 2.55,
		target: 9500,
		starTargets: [
			9500,
			12500,
			15400
		],
		seed: 512e5,
		counts: {
			bullion: 3,
			"diamond-black": 5,
			amethyst: 4,
			"star-shard": 3,
			spikes: 3,
			meteor: 2
		},
		dynamites: 2
	},
	{
		id: "cyber-3",
		world: "cyber",
		index: 3,
		nameKey: "level.cyber.3",
		time: 44,
		swingPeriod: 2.5,
		target: 11300,
		starTargets: [
			11300,
			14900,
			18300
		],
		seed: 51307919,
		counts: {
			bullion: 3,
			"diamond-black": 4,
			amethyst: 5,
			"star-shard": 3,
			spikes: 3,
			meteor: 2,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "cyber-4",
		world: "cyber",
		index: 4,
		nameKey: "level.cyber.4",
		time: 42,
		swingPeriod: 2.5,
		target: 5600,
		starTargets: [
			5600,
			7400,
			9100
		],
		seed: 51423757,
		counts: {
			bullion: 4,
			"diamond-black": 5,
			amethyst: 5,
			"star-shard": 3,
			spikes: 4,
			meteor: 3,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "cyber-5",
		world: "cyber",
		index: 5,
		nameKey: "level.cyber.5",
		time: 40,
		swingPeriod: 2.45,
		target: 15200,
		starTargets: [
			15200,
			20100,
			24600
		],
		seed: 53535184,
		counts: {
			bullion: 3,
			"diamond-black": 5,
			amethyst: 5,
			"star-shard": 4,
			spikes: 3,
			meteor: 3,
			tnt: 3
		},
		dynamites: 3,
		rules: ["tnt-chain"]
	},
	{
		id: "cyber-6",
		world: "cyber",
		index: 6,
		nameKey: "level.cyber.6",
		time: 38,
		swingPeriod: 2.4,
		target: 14300,
		starTargets: [
			14300,
			18900,
			23200
		],
		seed: 51671271,
		counts: {
			bullion: 4,
			"diamond-black": 5,
			amethyst: 6,
			"star-shard": 4,
			spikes: 4,
			meteor: 3,
			tnt: 3
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "cyber-7",
		world: "cyber",
		index: 7,
		nameKey: "level.cyber.7",
		time: 36,
		swingPeriod: 2.35,
		target: 9900,
		starTargets: [
			9900,
			13100,
			16e3
		],
		seed: 51723757,
		counts: {
			bullion: 4,
			"diamond-black": 6,
			amethyst: 6,
			"star-shard": 5,
			spikes: 4,
			meteor: 4,
			tnt: 4
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "cosmos-1",
		world: "cosmos",
		index: 1,
		nameKey: "level.cosmos.1",
		tipKey: "tip.cosmos",
		time: 46,
		swingPeriod: 2.55,
		target: 15100,
		starTargets: [
			15100,
			19900,
			24500
		],
		seed: 521e5,
		counts: {
			crown: 3,
			bullion: 2,
			"diamond-black": 4,
			amethyst: 5,
			"star-shard": 3,
			spikes: 3,
			meteor: 2
		},
		dynamites: 2
	},
	{
		id: "cosmos-2",
		world: "cosmos",
		index: 2,
		nameKey: "level.cosmos.2",
		time: 44,
		swingPeriod: 2.5,
		target: 12300,
		starTargets: [
			12300,
			16200,
			19900
		],
		seed: 522e5,
		counts: {
			crown: 3,
			"diamond-black": 5,
			amethyst: 5,
			"star-shard": 3,
			spikes: 3,
			meteor: 3,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "cosmos-3",
		world: "cosmos",
		index: 3,
		nameKey: "level.cosmos.3",
		time: 42,
		swingPeriod: 2.45,
		target: 10600,
		starTargets: [
			10600,
			14e3,
			17200
		],
		seed: 52323757,
		counts: {
			crown: 4,
			"diamond-black": 5,
			amethyst: 6,
			"star-shard": 4,
			spikes: 3,
			meteor: 3,
			tnt: 2
		},
		dynamites: 2,
		rules: ["open-tnt"]
	},
	{
		id: "cosmos-4",
		world: "cosmos",
		index: 4,
		nameKey: "level.cosmos.4",
		time: 40,
		swingPeriod: 2.45,
		target: 10600,
		starTargets: [
			10600,
			14e3,
			17200
		],
		seed: 52415838,
		counts: {
			crown: 4,
			"diamond-black": 5,
			amethyst: 6,
			"star-shard": 4,
			spikes: 4,
			meteor: 3,
			tnt: 3
		},
		dynamites: 3,
		rules: ["tnt-chain"]
	},
	{
		id: "cosmos-5",
		world: "cosmos",
		index: 5,
		nameKey: "level.cosmos.5",
		time: 38,
		swingPeriod: 2.4,
		target: 12200,
		starTargets: [
			12200,
			16100,
			19800
		],
		seed: 52507919,
		counts: {
			crown: 4,
			bullion: 2,
			"diamond-black": 5,
			amethyst: 6,
			"star-shard": 5,
			spikes: 4,
			meteor: 4,
			tnt: 3
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "cosmos-6",
		world: "cosmos",
		index: 6,
		nameKey: "level.cosmos.6",
		time: 36,
		swingPeriod: 2.35,
		target: 12900,
		starTargets: [
			12900,
			17e3,
			20900
		],
		seed: 52607919,
		counts: {
			crown: 5,
			"diamond-black": 6,
			amethyst: 7,
			"star-shard": 5,
			spikes: 4,
			meteor: 4,
			tnt: 4
		},
		dynamites: 3,
		rules: ["open-tnt"]
	},
	{
		id: "cosmos-7",
		world: "cosmos",
		index: 7,
		nameKey: "level.cosmos.7",
		time: 35,
		swingPeriod: 2.3,
		target: 11300,
		starTargets: [
			11300,
			14900,
			18300
		],
		seed: 527e5,
		counts: {
			crown: 5,
			bullion: 2,
			"diamond-black": 6,
			amethyst: 7,
			"star-shard": 6,
			spikes: 4,
			meteor: 4,
			tnt: 4
		},
		dynamites: 3,
		rules: ["tnt-chain"]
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
/** Official levels in campaign order (the hidden practice level is left out). */
const CAMPAIGN_LEVELS = LEVELS.filter((level) => !level.hidden);
function findLevel(id) {
	return LEVELS.find((level) => level.id === id);
}
/** Spawn region for a given grab radius, kept below the grass line and inside the pit. */
function spawnBounds(r) {
	return {
		left: SPAWN.left + r,
		right: SPAWN.right - r,
		top: Math.max(270 + r + 14, SPAWN.top),
		bottom: SPAWN.bottom - r
	};
}
// src/config/shop.ts
const SHOP_ITEMS = [
	{
		id: "dynamite",
		nameKey: "shop.item.dynamite",
		descKey: "shop.item.dynamite.desc",
		effectKey: "shop.item.dynamite.effect",
		durationKey: "shop.dur.use",
		price: 300,
		max: 5,
		trigger: "use",
		page: 0
	},
	{
		id: "clover",
		nameKey: "shop.item.clover",
		descKey: "shop.item.clover.desc",
		effectKey: "shop.item.clover.effect",
		durationKey: "shop.dur.level",
		price: 1100,
		max: 1,
		trigger: "level",
		page: 0
	},
	{
		id: "diamond-polish",
		nameKey: "shop.item.diamond-polish",
		descKey: "shop.item.diamond-polish.desc",
		effectKey: "shop.item.diamond-polish.effect",
		durationKey: "shop.dur.level",
		price: 2200,
		max: 1,
		trigger: "level",
		page: 0
	},
	{
		id: "strength",
		nameKey: "shop.item.strength",
		descKey: "shop.item.strength.desc",
		effectKey: "shop.item.strength.effect",
		durationKey: "shop.dur.level",
		price: 1500,
		max: 1,
		trigger: "level",
		page: 0
	},
	{
		id: "gold-book",
		nameKey: "shop.item.gold-book",
		descKey: "shop.item.gold-book.desc",
		effectKey: "shop.item.gold-book.effect",
		durationKey: "shop.dur.level",
		price: 2400,
		max: 1,
		trigger: "level",
		page: 0
	},
	{
		id: "stone-book",
		nameKey: "shop.item.stone-book",
		descKey: "shop.item.stone-book.desc",
		effectKey: "shop.item.stone-book.effect",
		durationKey: "shop.dur.level",
		price: 800,
		max: 1,
		trigger: "level",
		page: 0
	},
	{
		id: "mining-bomb",
		nameKey: "shop.item.mining-bomb",
		descKey: "shop.item.mining-bomb.desc",
		effectKey: "shop.item.mining-bomb.effect",
		durationKey: "shop.dur.use",
		price: 2e3,
		max: 3,
		trigger: "use",
		page: 0
	},
	{
		id: "magnet",
		nameKey: "shop.item.magnet",
		descKey: "shop.item.magnet.desc",
		effectKey: "shop.item.magnet.effect",
		durationKey: "shop.dur.nextDrop",
		price: 1800,
		max: 3,
		trigger: "use",
		page: 0
	},
	{
		id: "hourglass",
		nameKey: "shop.item.hourglass",
		descKey: "shop.item.hourglass.desc",
		effectKey: "shop.item.hourglass.effect",
		durationKey: "shop.dur.use",
		price: 1600,
		max: 2,
		trigger: "use",
		page: 1
	},
	{
		id: "xray-glasses",
		nameKey: "shop.item.xray-glasses",
		descKey: "shop.item.xray-glasses.desc",
		effectKey: "shop.item.xray-glasses.effect",
		durationKey: "shop.dur.level",
		price: 900,
		max: 1,
		trigger: "level",
		page: 1
	},
	{
		id: "double-hook",
		nameKey: "shop.item.double-hook",
		descKey: "shop.item.double-hook.desc",
		effectKey: "shop.item.double-hook.effect",
		durationKey: "shop.dur.level",
		price: 5e3,
		max: 1,
		trigger: "level",
		page: 1
	},
	{
		id: "oil",
		nameKey: "shop.item.oil",
		descKey: "shop.item.oil.desc",
		effectKey: "shop.item.oil.effect",
		durationKey: "shop.dur.level",
		price: 1200,
		max: 1,
		trigger: "level",
		page: 1
	},
	{
		id: "blast-shield",
		nameKey: "shop.item.blast-shield",
		descKey: "shop.item.blast-shield.desc",
		effectKey: "shop.item.blast-shield.effect",
		durationKey: "shop.dur.level",
		price: 1600,
		max: 1,
		trigger: "level",
		page: 1
	},
	{
		id: "slowdown",
		nameKey: "shop.item.slowdown",
		descKey: "shop.item.slowdown.desc",
		effectKey: "shop.item.slowdown.effect",
		durationKey: "shop.dur.use",
		price: 750,
		max: 3,
		trigger: "use",
		page: 1
	},
	{
		id: "detector",
		nameKey: "shop.item.detector",
		descKey: "shop.item.detector.desc",
		effectKey: "shop.item.detector.effect",
		durationKey: "shop.dur.level",
		price: 650,
		max: 1,
		trigger: "level",
		page: 1
	},
	{
		id: "revival",
		nameKey: "shop.item.revival",
		descKey: "shop.item.revival.desc",
		effectKey: "shop.item.revival.effect",
		durationKey: "shop.dur.gameover",
		price: 4e3,
		max: 2,
		trigger: "gameover",
		page: 1
	}
];
const PASSIVE_ITEMS = [
	"clover",
	"diamond-polish",
	"strength",
	"gold-book",
	"stone-book",
	"xray-glasses",
	"double-hook",
	"oil",
	"blast-shield",
	"detector"
];
function shopItem(id) {
	const def = SHOP_ITEMS.find((item) => item.id === id);
	if (!def) throw new Error(`Unknown shop item: ${id}`);
	return def;
}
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
const radToDeg = (rad) => rad * 180 / Math.PI;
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
function angleFromPivot(x, y) {
	return Math.atan2(y - PIVOT.y, x - PIVOT.x) * 180 / Math.PI;
}
/** True when the claw can aim at (x, y): the point lies inside the swing cone. */
function inReachCone(x, y, marginDeg = SPAWN.coneMarginDeg) {
	const a = angleFromPivot(x, y);
	return a >= TUNING.swing.minDeg + marginDeg && a <= TUNING.swing.maxDeg - marginDeg;
}
function expectedValue(items) {
	let total = 0;
	for (const { def } of items) total += def.tag === "mystery" ? 250 : def.value;
	return total;
}
function expand(counts, rng) {
	const entries = [];
	for (const [kind, count] of Object.entries(counts)) {
		const def = itemDef(kind);
		for (let i = 0; i < count; i++) entries.push({
			kind,
			def,
			sprite: rng.pick(def.sprites)
		});
	}
	return entries.sort((a, b) => b.def.size - a.def.size);
}
/** Random non-overlapping placement inside the reachable pit. Returns null if anything does not fit. */
function tryPlace(entries, rng) {
	const placed = [];
	for (const entry of entries) {
		const r = grabRadius(entry.def);
		const bounds = spawnBounds(r);
		let ok = false;
		for (let attempt = 0; attempt < 90 && !ok; attempt++) {
			const x = rng.range(bounds.left, bounds.right);
			const y = rng.range(bounds.top, bounds.bottom);
			if (!inReachCone(x, y)) continue;
			let free = true;
			for (const other of placed) if (Math.hypot(other.x - x, other.y - y) < other.r + r + SPAWN.padding) {
				free = false;
				break;
			}
			if (!free) continue;
			placed.push({
				uid: placed.length + 1,
				kind: entry.kind,
				def: entry.def,
				sprite: entry.sprite,
				x,
				y,
				px: x,
				py: y,
				r,
				dir: rng.next() < .5 ? -1 : 1,
				t: rng.range(0, 1)
			});
			ok = true;
		}
		if (!ok) return null;
	}
	return placed;
}
/** Angular resolution of the checks; the claw itself sweeps about 3 degrees per step. */
const REACH_STEP_DEG = .5;
/** The claw sweeps up to about 3.1 degrees per step, so a clear run must be at least this wide to be hit. */
const MIN_AIM_SPAN_DEG = 3.5;
/** The item the claw would bite first if released at `angleDeg` right now (null: nothing). */
function firstHit(items, angleDeg) {
	const a = degToRad(angleDeg);
	const farX = PIVOT.x + Math.cos(a) * 4e3;
	const farY = PIVOT.y + Math.sin(a) * 4e3;
	let best = null;
	let bestT = Number.POSITIVE_INFINITY;
	for (const item of items) {
		const t = segmentCircleT(PIVOT.x, PIVOT.y, farX, farY, item.x, item.y, item.r + TUNING.jawRadius);
		if (t >= 0 && t < bestT) {
			bestT = t;
			best = item;
		}
	}
	return best;
}
/** Widest run of consecutive release angles (in degrees) on which `item` is what the claw grabs first. */
function aimSpan(items, item) {
	const distance = Math.hypot(item.x - PIVOT.x, item.y - PIVOT.y);
	const centre = angleFromPivot(item.x, item.y);
	const halfWidth = radToDeg(Math.atan2(item.r + TUNING.jawRadius, distance));
	let best = 0;
	let run = 0;
	for (let offset = -halfWidth; offset <= halfWidth; offset += REACH_STEP_DEG) {
		const angle = centre + offset;
		run = angle >= TUNING.swing.minDeg && angle <= TUNING.swing.maxDeg && firstHit(items, angle) === item ? run + REACH_STEP_DEG : 0;
		if (run > best) best = run;
	}
	return best;
}
/** True when the player can aim straight at `item` without clearing anything first. */
const isInTheOpen = (items, item) => aimSpan(items, item) >= MIN_AIM_SPAN_DEG;
/** The shell blocks a direct payout, even though its core is a gem. */
const startsFrozen = (item) => item.kind === "ice-crystal";
/** Total value of treasure the player can aim straight at: what a level is winnable on by itself. */
function exposedValue(items) {
	let total = 0;
	for (const item of items) if (item.kind !== "sea-coin" && !startsFrozen(item) && (item.def.tag === "gold" || item.def.tag === "gem") && isInTheOpen(items, item)) total += item.def.value;
	return total;
}
/** The first TNT crate that has another crate inside blast reach, so the two would chain. */
function tntChain(items) {
	const crates = items.filter((item) => item.def.tag === "tnt");
	for (const crate of crates) if (crates.some((other) => other !== crate && Math.hypot(other.x - crate.x, other.y - crate.y) <= TUNING.tnt.radius + other.r * .6)) return crate;
	return null;
}
/** Fairness rules from plan section 9.2. Returns a list of problems (empty when valid). */
function validate(items, preset) {
	const problems = [];
	for (const item of items) {
		if (!inReachCone(item.x, item.y)) problems.push(`${item.kind}#${item.uid} lies outside the swing cone`);
		if (preset.tutorial && (item.def.tag === "tnt" || item.def.clip)) problems.push(`${item.kind} is not allowed in a tutorial level`);
	}
	for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
		const a = items[i];
		const b = items[j];
		if (Math.hypot(a.x - b.x, a.y - b.y) < a.r + b.r) problems.push(`${a.kind}#${a.uid} overlaps ${b.kind}#${b.uid}`);
	}
	if (expectedValue(items) < preset.target * 1.8) problems.push("treasure is worth less than 1.8x the target");
	if (exposedValue(items) < preset.target) problems.push("treasure in the open is worth less than the target");
	if (!items.some((item) => item.def.tag === "gold" || item.def.tag === "gem")) problems.push("no valuable item in the level");
	if (preset.rules?.includes("open-tnt") && !items.some((item) => item.def.tag === "tnt" && isInTheOpen(items, item))) problems.push("no TNT crate can be aimed at directly");
	if (preset.rules?.includes("tnt-chain") && !tntChain(items)) problems.push("no two TNT crates close enough to chain");
	return problems;
}
/** The layout of exactly `seed`, when it places every item and passes validation; null otherwise. */
function layoutFor(preset, seed) {
	const rng = new Rng(seed);
	const items = tryPlace(expand(preset.counts, rng), rng);
	return items && validate(items, preset).length === 0 ? items : null;
}
/**
* Deterministic level layout. Tries the preset seed, then nearby seeds, until the layout
* places every item and passes validation. Throws only when no seed works (bad preset).
*/
function generateLevel(preset, seedBase = preset.seed, attempts = 60) {
	for (let i = 0; i < attempts; i++) {
		const seed = seedBase + i * 7919 >>> 0;
		const items = layoutFor(preset, seed);
		if (items) return {
			items,
			seed
		};
	}
	throw new Error(`Level ${preset.id}: could not generate a valid layout from ${attempts} seeds`);
}
// src/gameplay/level.ts
const NO_BUFFS = {
	strength: false,
	polish: false,
	goldBook: false,
	stoneBook: false,
	clover: false
};
const NO_GEAR = {
	bomb: 0,
	magnet: 0,
	hourglass: 0,
	slowdown: 0,
	doubleHook: false,
	oil: false,
	xray: false,
	detector: false,
	shield: 0
};
/**
* Shop items -> simulation options. The passive books and drinks are the sim's buffs.
* Hand dynamite adds to the level's own allotment; each is counted once.
*/
function optionsFromLoadout(loadout, preset = { dynamites: 0 }) {
	const has = (id) => loadout.passives?.includes(id) ?? false;
	return {
		dynamites: (preset.dynamites ?? 0) + (loadout.dynamites ?? 0),
		buffs: {
			clover: has("clover"),
			polish: has("diamond-polish"),
			strength: has("strength"),
			goldBook: has("gold-book"),
			stoneBook: has("stone-book")
		},
		gear: {
			bomb: loadout.bomb ?? 0,
			magnet: loadout.magnet ?? 0,
			hourglass: loadout.hourglass ?? 0,
			slowdown: loadout.slowdown ?? 0,
			doubleHook: has("double-hook"),
			oil: has("oil"),
			xray: has("xray-glasses"),
			detector: has("detector"),
			shield: has("blast-shield") ? TUNING.blastShield.charges : 0
		}
	};
}
/** Pull speed for a grabbed item: heavier is much slower, the strength drink speeds it up. */
function pullSpeedFor(weight, strength) {
	const power = strength ? TUNING.strengthMultiplier : 1;
	const load = weight > 0 ? Math.pow(weight, TUNING.pullWeightExp) : 0;
	const v = TUNING.pullBase * power / (1 + TUNING.pullWeightK * load);
	return Math.max(TUNING.pullMin, Math.min(TUNING.pullMax, v));
}
/** Mystery bag table from plan section 8.1: [normal %, clover %, reward]. */
const MYSTERY_TABLE = [
	[
		30,
		10,
		() => ({
			kind: "money",
			amount: 0
		})
	],
	[
		25,
		20,
		() => ({
			kind: "money",
			amount: 0
		})
	],
	[
		15,
		25,
		() => ({
			kind: "money",
			amount: 0
		})
	],
	[
		5,
		15,
		() => ({
			kind: "money",
			amount: 0
		})
	],
	[
		10,
		10,
		() => ({ kind: "dynamite" })
	],
	[
		8,
		10,
		() => ({ kind: "strength" })
	],
	[
		5,
		7,
		() => ({
			kind: "time",
			seconds: 4
		})
	],
	[
		2,
		3,
		() => ({
			kind: "treasure",
			amount: 0
		})
	]
];
const MONEY_RANGES = [
	[20, 50],
	[100, 200],
	[300, 500],
	[600, 1e3]
];
function rollMystery(rng, clover) {
	const weights = MYSTERY_TABLE.map((row) => clover ? row[1] : row[0]);
	const index = rng.weighted(MYSTERY_TABLE.map((_, i) => i), weights);
	const reward = MYSTERY_TABLE[index][2]();
	if (reward.kind === "money" || reward.kind === "treasure") {
		const [min, max] = reward.kind === "treasure" ? [1e3, 1500] : MONEY_RANGES[index];
		return {
			kind: reward.kind,
			amount: rng.int(min, max)
		};
	}
	return reward;
}
const floats = (item) => item.kind === "meteor" || item.kind === "star-shard";
const DEG = Math.PI / 180;
const SWING_MID = (TUNING.swing.minDeg + TUNING.swing.maxDeg) / 2;
const SWING_AMP = (TUNING.swing.maxDeg - TUNING.swing.minDeg) / 2;
/**
* Pure gameplay for one level: pendulum, drop, pull with weight, scoring, clock and combo.
* No renderer or DOM access, so it runs in unit tests and at a fixed step.
*/
var LevelSim = class {
	items;
	gone = /* @__PURE__ */ new Set();
	frozen = /* @__PURE__ */ new Set();
	preset;
	traditional;
	buffs;
	gear;
	rng;
	/** What each mystery bag will pay, drawn once per level so the x-ray glasses can be honest. */
	rolls = /* @__PURE__ */ new Map();
	/** Items the armed magnet is sliding towards the claw this step (for the effects layer). */
	pulled = [];
	state = "swing";
	/** Swing phase in periods; never resets, so the claw resumes in the same direction. */
	phase = 0;
	angleDeg = SWING_MID;
	prevAngleDeg = SWING_MID;
	len = TUNING.idleLength;
	prevLen = TUNING.idleLength;
	grabbed = null;
	/** Second item on a double hook. */
	grabbed2 = null;
	timeLeft;
	money = 0;
	combo = 0;
	maxCombo = 0;
	grabs = 0;
	hits = 0;
	/** Successful drops include a strike on ice. Hits count the items actually held by both jaws. */
	successfulDrops = 0;
	dynamites;
	result = null;
	stars = 0;
	overtime = false;
	/** False while the level intro plays: the claw swings but the clock waits. */
	clockRunning = true;
	/** Carried active items still available (bought or found in this level). */
	bomb;
	magnet;
	hourglass;
	slowdown;
	/** TNT blasts the blast shield still blocks. */
	shield;
	/** Seconds of slower swinging left (slowdown item). The level clock is not touched. */
	slowLeft = 0;
	/** A magnet is armed: it acts during the next drop, then is spent. */
	magnetArmed = false;
	drifters = /* @__PURE__ */ new Map();
	orbits = /* @__PURE__ */ new Map();
	/** Last safe point for treasure crossing a moving item's track on its way to the jaws. */
	magnetFallback = /* @__PURE__ */ new Map();
	orbitPhase = 0;
	currentPhase = 0;
	/** Null outside Volcano. This is the height of the mean lava surface in design coordinates. */
	lavaY = null;
	lavaElapsed = 0;
	fuse = null;
	secondLimit = 0;
	snagged = false;
	plates;
	timer = 0;
	warned = false;
	constructor(preset, items, options = {}) {
		this.preset = preset;
		this.traditional = options.traditional ?? false;
		this.items = items;
		this.plates = items.filter((item) => item.def.tag === "trap");
		if (preset.world === "volcano" || preset.world === "magma") this.lavaY = DESIGN.height;
		this.buffs = {
			...NO_BUFFS,
			...options.buffs
		};
		this.gear = {
			...NO_GEAR,
			...options.gear
		};
		this.dynamites = options.dynamites ?? preset.dynamites ?? 0;
		this.bomb = this.gear.bomb;
		this.magnet = this.gear.magnet;
		this.hourglass = this.gear.hourglass;
		this.slowdown = this.gear.slowdown;
		this.shield = this.gear.shield;
		this.timeLeft = preset.time;
		this.rng = new Rng(options.seed ?? preset.seed);
		for (const item of items) {
			if (startsFrozen(item)) this.frozen.add(item.uid);
			if (floats(item)) this.orbits.set(item, {
				x: item.x,
				y: item.y,
				radius: this.orbitRadius(item)
			});
			if (item.kind === "sea-coin") this.drifters.set(item, {
				origin: item.x,
				travel: this.travelFor(item)
			});
			if (item.def.tag === "mystery") this.rolls.set(item.uid, rollMystery(this.rng, this.buffs.clover));
		}
	}
	get armedTraps() {
		let count = 0;
		for (const item of this.plates) if (!this.gone.has(item.uid)) count++;
		return count;
	}
	get period() {
		return Math.max(TUNING.swing.minPeriod, this.preset.swingPeriod ?? TUNING.swing.period);
	}
	get warnedTenSeconds() {
		return this.warned;
	}
	/** Position of the claw's hinge (the rope end). */
	tip(len = this.len, angleDeg = this.angleDeg) {
		const a = angleDeg * DEG;
		return {
			x: PIVOT.x + Math.cos(a) * len,
			y: PIVOT.y + Math.sin(a) * len
		};
	}
	/** Where the jaw bites: a little ahead of the hinge along the rope. */
	bite(len = this.len, angleDeg = this.angleDeg) {
		const a = angleDeg * DEG;
		return {
			x: PIVOT.x + Math.cos(a) * (len + TUNING.jawOffset),
			y: PIVOT.y + Math.sin(a) * (len + TUNING.jawOffset)
		};
	}
	/** Items on the hook right now (one, or two with the double hook). */
	heldItems() {
		if (!this.grabbed) return [];
		return this.grabbed2 ? [this.grabbed, this.grabbed2] : [this.grabbed];
	}
	heldWeight() {
		return (this.grabbed?.def.weight ?? 0) + (this.grabbed2?.def.weight ?? 0);
	}
	/** The oil makes the winch mechanism faster; it does not add pulling power. */
	get oilFactor() {
		return this.gear.oil ? TUNING.oil.speed : 1;
	}
	dropSpeed() {
		return TUNING.dropSpeed * this.oilFactor;
	}
	retractSpeed() {
		return TUNING.retractSpeed * this.oilFactor;
	}
	rearmTime() {
		return TUNING.rearmSeconds / this.oilFactor + (this.snagged ? TUNING.spikes.delay : 0);
	}
	/** Speed of the loaded or empty claw on its way up. */
	pullSpeed() {
		const weight = this.heldWeight();
		return weight ? pullSpeedFor(weight, this.buffs.strength) : this.retractSpeed();
	}
	get pullingHeavy() {
		return this.heldWeight() >= 4;
	}
	/** Names of the passive shop effects running in this level (for the HUD). */
	get activeEffects() {
		const out = [];
		if (this.buffs.clover) out.push("clover");
		if (this.buffs.polish) out.push("diamond-polish");
		if (this.buffs.strength) out.push("strength");
		if (this.buffs.goldBook) out.push("gold-book");
		if (this.buffs.stoneBook) out.push("stone-book");
		if (this.gear.doubleHook) out.push("double-hook");
		if (this.gear.oil) out.push("oil");
		if (this.gear.xray) out.push("xray-glasses");
		if (this.gear.detector) out.push("detector");
		if (this.shield > 0) out.push("blast-shield");
		return out;
	}
	/** What a mystery bag will pay (x-ray glasses); null for anything else. */
	peek(item) {
		return item.def.tag === "mystery" ? this.rolls.get(item.uid) ?? null : null;
	}
	/** Player input: release the claw. Only honoured while it is swinging. */
	press() {
		if (this.result || this.state !== "swing") return null;
		this.state = "drop";
		this.grabs++;
		return [{ type: "launch" }];
	}
	/** One stick removes exactly the first catch, even with a loaded second jaw. */
	useDynamite() {
		const item = this.grabbed;
		if (this.result || !item || this.dynamites <= 0 || this.state !== "pull" && this.state !== "grab") return [];
		this.dynamites--;
		this.gone.add(item.uid);
		this.combo = 0;
		this.releaseDestroyed();
		return [{
			type: "explode",
			...this.bite(),
			items: [item],
			cause: "dynamite"
		}];
	}
	releaseDestroyed() {
		if (!this.grabbed) return;
		if (this.grabbed2 && this.gone.has(this.grabbed2.uid)) this.grabbed2 = null;
		if (!this.gone.has(this.grabbed.uid)) return;
		this.grabbed = this.grabbed2;
		this.grabbed2 = null;
		if (!this.grabbed) this.retractEmpty();
	}
	/** Drop a mining bomb from the claw. It goes off where the claw is after a short fuse. */
	useBomb() {
		if (this.result || this.bomb <= 0 || this.fuse || this.state !== "drop" && this.state !== "grab" && this.state !== "pull") return [];
		this.bomb--;
		const at = this.bite();
		this.fuse = {
			left: TUNING.bomb.fuse,
			x: at.x,
			y: at.y
		};
		return [{
			type: "item",
			item: "mining-bomb",
			x: at.x,
			y: at.y
		}];
	}
	/** Arm a magnet for the next drop: gold and gems near the claw slide into it. */
	armMagnet() {
		if (this.result || this.magnet <= 0 || this.magnetArmed || this.state !== "swing") return [];
		this.magnet--;
		this.magnetArmed = true;
		return [{
			type: "item",
			item: "magnet"
		}];
	}
	/** Add time once. It also reopens a round that had just run out under a pull. */
	useHourglass() {
		if (this.result || this.hourglass <= 0 || !this.clockRunning) return [];
		this.hourglass--;
		this.addTime(TUNING.hourglass.seconds);
		return [{
			type: "item",
			item: "hourglass"
		}];
	}
	/** Slow the pendulum for a while so aiming is easier. The level clock keeps its pace. */
	useSlowdown() {
		if (this.result || this.slowdown <= 0 || this.slowLeft >= TUNING.slowdown.max || !this.clockRunning) return [];
		this.slowdown--;
		this.slowAim(TUNING.slowdown.seconds);
		return [{
			type: "item",
			item: "slowdown"
		}];
	}
	addTime(seconds) {
		this.timeLeft += seconds;
		this.overtime = false;
	}
	slowAim(seconds) {
		this.slowLeft = Math.min(TUNING.slowdown.max, this.slowLeft + seconds);
	}
	valueOf(item) {
		const { tag, value } = item.def;
		let v = value;
		if (tag === "gem" && this.buffs.polish) v *= 1.5;
		else if (tag === "gold" && this.buffs.goldBook) v *= 1.25;
		else if (tag === "rock" && this.buffs.stoneBook) v *= 3;
		return Math.round(v);
	}
	starsFor(money = this.money) {
		const [one, two, three] = this.preset.starTargets ?? TUNING.stars.map((factor) => this.preset.target * factor);
		if (money < one) return 0;
		if (money >= three) return 3;
		if (money >= two) return 2;
		return 1;
	}
	/** Advance the simulation by one fixed step and return what happened. */
	step(dt) {
		const events = [];
		if (this.result) return events;
		this.pulled.length = 0;
		this.prevAngleDeg = this.angleDeg;
		this.prevLen = this.len;
		for (const item of this.items) {
			item.px = item.x;
			item.py = item.y;
		}
		if (this.slowLeft > 0) this.slowLeft = Math.max(0, this.slowLeft - dt);
		if (this.magnetArmed && this.state !== "swing" && this.state !== "drop") this.magnetArmed = false;
		if (this.lavaY !== null && this.clockRunning && !this.overtime) this.riseLava(dt, events);
		this.tickClock(dt, events);
		if (this.result) return events;
		switch (this.state) {
			case "swing":
				this.phase += dt / this.period / (this.slowLeft > 0 ? TUNING.slowdown.swingScale : 1);
				this.angleDeg = SWING_MID + SWING_AMP * Math.sin(this.phase * Math.PI * 2);
				break;
			case "drop": {
				const lenBefore = this.len;
				this.len += this.dropSpeed() * dt;
				if (this.grabbed) this.len = Math.min(this.secondLimit, this.len);
				const surface = this.lavaY;
				const reachedLava = surface !== null && this.bite().y >= surface;
				if (reachedLava) this.len = (surface - PIVOT.y) / Math.sin(this.angleDeg * DEG) - TUNING.jawOffset;
				this.attract(dt);
				const b0 = this.bite(lenBefore);
				const b1 = this.bite();
				let bestT = 1e400;
				let best = null;
				for (const item of this.items) {
					if (this.gone.has(item.uid) || item === this.grabbed || item === this.grabbed2) continue;
					const t = segmentCircleT(b0.x, b0.y, b1.x, b1.y, item.x, item.y, item.r + TUNING.jawRadius);
					if (t >= 0 && t < bestT) {
						bestT = t;
						best = item;
					}
				}
				if (best) {
					this.len = lenBefore + (this.len - lenBefore) * bestT;
					this.onHit(best, events);
				} else if (reachedLava || this.outside(b1)) {
					if (this.grabbed) this.startPull();
					else {
						events.push({
							type: "miss",
							x: b1.x,
							y: b1.y
						});
						this.retractEmpty();
					}
				}
				if (this.state === "drop") {
					if (this.grabbed && !this.grabbed2 && this.len >= this.secondLimit) this.startPull();
					else this.followGrabbed();
				}
				break;
			}
			case "grab":
				this.timer -= dt;
				if (this.timer <= 0) this.state = "pull";
				break;
			case "pull":
				this.len -= this.pullSpeed() * dt;
				this.followGrabbed();
				if (this.len <= TUNING.collectLength) this.collect(events);
				break;
			case "retract":
				this.len -= this.retractSpeed() * dt;
				if (this.len <= TUNING.idleLength) {
					this.len = TUNING.idleLength;
					this.state = "rearm";
					this.timer = this.rearmTime();
				}
				break;
			case "rearm":
				this.len = Math.min(TUNING.idleLength, this.len + TUNING.rearmSpeed * dt);
				this.timer -= dt;
				if (this.timer <= 0) {
					this.snagged = false;
					if (this.overtime) this.finish(events);
					else this.state = "swing";
				}
		}
		if (this.fuse) {
			this.fuse.left -= dt;
			if (this.fuse.left <= 0) this.detonate(events);
		}
		if (this.drifters.size) this.moveCoins(dt);
		if (this.orbits.size) this.moveOrbits(dt);
		if (this.magnetFallback.size) this.settleMagnet();
		this.moveAnimals(dt);
		return events;
	}
	snapshot() {
		return {
			state: this.state,
			angleDeg: this.angleDeg,
			len: this.len,
			timeLeft: this.timeLeft,
			money: this.money,
			target: this.preset.target,
			combo: this.combo,
			dynamites: this.dynamites,
			grabs: this.grabs,
			hits: this.hits,
			result: this.result,
			stars: this.stars,
			grabbed: this.grabbed?.kind ?? null,
			grabbed2: this.grabbed2?.kind ?? null,
			gone: this.gone.size,
			frozen: this.frozen.size,
			lavaY: this.lavaY,
			snagged: this.snagged,
			traps: this.armedTraps,
			bomb: this.bomb,
			magnet: this.magnet,
			hourglass: this.hourglass,
			slowdown: this.slowdown,
			slowLeft: this.slowLeft,
			magnetArmed: this.magnetArmed,
			shield: this.shield,
			effects: this.activeEffects
		};
	}
	outside(point) {
		return point.x < TUNING.bounds.left || point.x > TUNING.bounds.right || point.y > TUNING.bounds.bottom;
	}
	riseLava(dt, events) {
		const { delay, baseY, risePerLevel } = TUNING.lava;
		this.lavaElapsed = Math.min(this.preset.time, this.lavaElapsed + dt);
		if (this.lavaElapsed <= delay) return;
		const endY = baseY - this.preset.index * risePerLevel;
		const fraction = (this.lavaElapsed - delay) / (this.preset.time - delay);
		const surface = DESIGN.height - (DESIGN.height - endY) * fraction;
		if (surface === this.lavaY) return;
		this.lavaY = surface;
		for (const item of this.items) {
			if (item.y < surface || item === this.grabbed || item === this.grabbed2 || this.gone.has(item.uid)) continue;
			this.gone.add(item.uid);
			this.frozen.delete(item.uid);
			events.push({
				type: "submerge",
				item
			});
		}
	}
	tickClock(dt, events) {
		if (this.overtime || !this.clockRunning) return;
		this.timeLeft -= dt;
		if (!this.warned && this.timeLeft <= TUNING.warnSeconds) {
			this.warned = true;
			events.push({ type: "warn" });
		}
		if (this.timeLeft > 0) return;
		this.timeLeft = 0;
		this.overtime = true;
		if (this.state === "swing" || this.state === "rearm") this.finish(events);
		else if (this.state === "drop") {
			if (this.grabbed) this.startPull();
			else this.retractEmpty();
		}
	}
	retractEmpty() {
		this.grabbed = null;
		this.grabbed2 = null;
		this.secondLimit = 0;
		this.combo = 0;
		this.state = "retract";
	}
	/** Begin pulling whatever is held (after the jaws snap shut). */
	startPull() {
		this.state = "grab";
		this.timer = TUNING.grabCloseSeconds;
		this.secondLimit = 0;
	}
	onHit(item, events) {
		if (item.def.tag === "trap") {
			this.snagged = true;
			this.combo = 0;
			events.push({
				type: "snag",
				item
			});
			if (this.grabbed) this.startPull();
			else this.retractEmpty();
			return;
		}
		if (this.frozen.delete(item.uid)) {
			events.push({
				type: "thaw",
				item,
				cause: "claw"
			});
			if (this.grabbed) this.startPull();
			else {
				this.successfulDrops++;
				this.retractEmpty();
			}
			return;
		}
		if (item.def.tag === "tnt") {
			this.blast(item, events);
			this.retractEmpty();
			return;
		}
		this.drifters.delete(item);
		this.orbits.delete(item);
		if (!this.grabbed) this.successfulDrops++;
		this.hits++;
		events.push({
			type: "grab",
			item
		});
		if (this.grabbed) {
			this.grabbed2 = item;
			this.startPull();
		} else if (this.gear.doubleHook) {
			this.grabbed = item;
			this.secondLimit = this.len + TUNING.doubleHook.reach;
		} else {
			this.grabbed = item;
			this.startPull();
		}
	}
	/** Gold and gems inside the magnet's reach slide towards the claw while it drops. */
	attract(dt) {
		if (!this.magnetArmed) return;
		const b = this.bite();
		for (const item of this.items) {
			if (this.gone.has(item.uid) || item === this.grabbed || item === this.grabbed2) continue;
			if (this.frozen.has(item.uid)) continue;
			if (item.def.tag !== "gold" && item.def.tag !== "gem" || item.def.speed) continue;
			const dx = b.x - item.x;
			const dy = b.y - item.y;
			const d = Math.hypot(dx, dy);
			if (d > TUNING.magnet.radius || d < 1e-6) continue;
			const step = Math.min(d, TUNING.magnet.pull * dt);
			item.x += dx / d * step;
			item.y += dy / d * step;
			this.drifters.delete(item);
			if (this.orbits.size || this.drifters.size) {
				if (!this.insideTrack(item)) this.magnetFallback.delete(item);
				else if (!this.magnetFallback.has(item)) this.magnetFallback.set(item, {
					x: item.px,
					y: item.py
				});
			}
			this.pulled.push(item);
		}
	}
	/** Reserve the whole figure-eight disk or horizontal coin segment, not just today's position. */
	insideTrack(item) {
		for (const [other, orbit] of this.orbits) if (Math.hypot(item.x - orbit.x, item.y - orbit.y) < item.r + other.r + orbit.radius) return true;
		for (const [coin, track] of this.drifters) {
			const dx = Math.max(0, Math.abs(item.x - track.origin) - track.travel);
			if (Math.hypot(dx, item.y - coin.y) < item.r + coin.r) return true;
		}
		return false;
	}
	/** Let the jaw finish its swept hit test before settling only the treasure it left behind. */
	settleMagnet() {
		for (const [item, safe] of this.magnetFallback) {
			if (this.state === "drop" && this.pulled.includes(item)) continue;
			this.magnetFallback.delete(item);
			if (this.gone.has(item.uid) || item === this.grabbed || item === this.grabbed2) continue;
			if (this.insideTrack(item)) {
				item.x = safe.x;
				item.y = safe.y;
			}
		}
	}
	followGrabbed() {
		if (!this.grabbed) return;
		const b = this.bite();
		if (!this.grabbed2) {
			this.grabbed.x = b.x;
			this.grabbed.y = b.y;
			return;
		}
		const a = this.angleDeg * DEG;
		const nx = -Math.sin(a) * 26;
		const ny = Math.cos(a) * 26;
		this.grabbed.x = b.x - nx;
		this.grabbed.y = b.y - ny;
		this.grabbed2.x = b.x + nx;
		this.grabbed2.y = b.y + ny;
	}
	collect(events) {
		const held = this.heldItems();
		this.grabbed = null;
		this.grabbed2 = null;
		this.state = "rearm";
		this.timer = this.rearmTime();
		if (!held.length) return;
		const paid = [];
		const bags = [];
		let payout = 0;
		for (const item of held) {
			this.gone.add(item.uid);
			if (item.def.tag === "mystery") {
				const reward = this.rolls.get(item.uid) ?? rollMystery(this.rng, this.buffs.clover);
				bags.push({
					item,
					reward
				});
				if (reward.kind === "money" || reward.kind === "treasure") payout += reward.amount;
				continue;
			}
			const value = this.valueOf(item);
			payout += value;
			paid.push({
				item,
				value
			});
		}
		const nonCash = held.some((item) => item.def.benefit) || bags.some(({ reward }) => !("amount" in reward));
		if (this.snagged || nonCash) {
			this.money += payout;
			this.combo = 0;
		} else this.bank(payout, events);
		for (const { item, value } of paid) {
			if (item.def.benefit === "time") this.addTime(TUNING.plants.time);
			else if (item.def.benefit === "slowdown") this.slowAim(TUNING.plants.slowdown);
			events.push({
				type: "collect",
				item,
				value,
				combo: this.combo
			});
			if (item.kind === "idol") {
				const plates = this.plates.filter((plate) => !this.gone.has(plate.uid));
				for (const plate of plates) this.gone.add(plate.uid);
				if (plates.length) events.push({
					type: "disarm",
					items: plates
				});
			}
		}
		for (const { item, reward } of bags) {
			if (reward.kind === "dynamite") this.dynamites++;
			else if (reward.kind === "strength") this.buffs.strength = true;
			else if (reward.kind === "time") this.addTime(reward.seconds);
			events.push({
				type: "mystery",
				item,
				reward,
				x: item.x,
				y: item.y
			});
		}
	}
	/** Only consecutive pulls paying at least valuableMin count, including bag payouts. */
	bank(value, events) {
		this.money += value;
		if (!this.traditional && value >= TUNING.combo.valuableMin) {
			this.combo++;
			this.maxCombo = Math.max(this.maxCombo, this.combo);
			if (this.combo >= 2) events.push({
				type: "combo",
				n: this.combo
			});
		} else this.combo = 0;
	}
	/** A TNT crate goes off: everything near it and near any crate it sets off is destroyed. */
	blast(crate, events) {
		const { x, y } = crate;
		const destroyed = [crate];
		this.gone.add(crate.uid);
		const centers = [crate];
		for (const c of centers) for (const item of this.items) {
			if (this.gone.has(item.uid)) continue;
			if (Math.hypot(item.x - c.x, item.y - c.y) > TUNING.tnt.radius + item.r * .6) continue;
			this.gone.add(item.uid);
			destroyed.push(item);
			if (item.def.tag === "tnt") centers.push(item);
		}
		let lost = destroyed;
		if (this.shield > 0) {
			this.shield--;
			lost = destroyed.filter((item) => item.def.tag === "tnt" || item === this.grabbed || item === this.grabbed2);
			for (const item of destroyed) if (!lost.includes(item)) this.gone.delete(item.uid);
			events.push({
				type: "shield",
				x,
				y
			});
		}
		for (const item of lost) this.frozen.delete(item.uid);
		events.push({
			type: "explode",
			x,
			y,
			items: lost,
			cause: "tnt"
		});
	}
	/** The mining bomb goes off where it landed: rock, junk and crates inside the circle break. */
	detonate(events) {
		const fuse = this.fuse;
		this.fuse = null;
		const broken = [];
		for (const item of this.items) {
			if (this.gone.has(item.uid)) continue;
			if (Math.hypot(item.x - fuse.x, item.y - fuse.y) > TUNING.bomb.radius + item.r * .6) continue;
			if (this.frozen.delete(item.uid)) {
				events.push({
					type: "thaw",
					item,
					cause: "bomb"
				});
				continue;
			}
			if (item.def.tag !== "rock" && item.def.tag !== "junk" && item.def.tag !== "tnt" && item.def.tag !== "trap") continue;
			if (item.def.tag !== "tnt") this.gone.add(item.uid);
			broken.push(item);
		}
		this.combo = 0;
		events.push({
			type: "explode",
			x: fuse.x,
			y: fuse.y,
			items: broken.filter((item) => item.def.tag !== "tnt"),
			cause: "bomb"
		});
		for (const crate of broken) if (crate.def.tag === "tnt" && !this.gone.has(crate.uid)) this.blast(crate, events);
		this.releaseDestroyed();
	}
	/** Stay inside the pit, the swing cone and the gap to each stationary or orbiting neighbour. */
	orbitRadius(item) {
		const edge = (TUNING.swing.minDeg + SPAWN.coneMarginDeg) * DEG;
		const cone = (item.y - PIVOT.y) * Math.cos(edge) - Math.abs(item.x - PIVOT.x) * Math.sin(edge);
		let radius = Math.min(TUNING.orbit.amplitude, cone, item.x - SPAWN.left - item.r, SPAWN.right - item.x - item.r, item.y - SPAWN.top, SPAWN.bottom - item.y - item.r);
		for (const other of this.items) {
			if (other === item) continue;
			const gap = Math.hypot(item.x - other.x, item.y - other.y) - item.r - other.r;
			radius = Math.min(radius, floats(other) ? gap / 2 : gap);
		}
		return Math.max(0, radius - 1e-6);
	}
	moveOrbits(dt) {
		this.orbitPhase = (this.orbitPhase + dt / TUNING.orbit.period) % 1;
		const angle = this.orbitPhase * 2 * Math.PI;
		const dx = Math.sin(angle);
		const dy = dx * Math.cos(angle);
		for (const [item, orbit] of this.orbits) {
			if (this.gone.has(item.uid)) {
				this.orbits.delete(item);
				continue;
			}
			item.x = orbit.x + dx * orbit.radius * item.dir;
			item.y = orbit.y + dy * orbit.radius * (item.kind === "meteor" ? 1 : -1);
		}
	}
	/** Bound the swept path by the spawn cone and the spare space to each neighbour.
	* Two drifting coins share the gap, so neither can cross the other at a turning point. */
	travelFor(coin) {
		const edge = (TUNING.swing.minDeg + SPAWN.coneMarginDeg) * Math.PI / 180;
		const cone = (coin.y - PIVOT.y) / Math.tan(edge) - Math.abs(coin.x - PIVOT.x);
		let travel = Math.min(TUNING.current.amplitude, cone - 1e-6, coin.x - SPAWN.left - coin.r, SPAWN.right - coin.x - coin.r);
		for (const other of this.items) {
			if (other === coin) continue;
			const gap = Math.hypot(coin.x - other.x, coin.y - other.y) - coin.r - other.r;
			travel = Math.min(travel, other.kind === "sea-coin" ? gap / 2 : gap);
		}
		return Math.max(0, travel);
	}
	moveCoins(dt) {
		this.currentPhase = (this.currentPhase + dt / TUNING.current.period) % 1;
		const offset = Math.sin(this.currentPhase * Math.PI * 2);
		for (const [item, track] of this.drifters) if (this.gone.has(item.uid)) this.drifters.delete(item);
		else item.x = track.origin + offset * track.travel;
	}
	moveAnimals(dt) {
		for (const item of this.items) {
			if (!item.def.speed || this.gone.has(item.uid) || item === this.grabbed || item === this.grabbed2) continue;
			item.t += dt;
			item.x += item.dir * item.def.speed * dt;
			const minX = 44 + item.r;
			const maxX = 1876 - item.r;
			if (item.x < minX) {
				item.x = minX;
				item.dir = 1;
			} else if (item.x > maxX) {
				item.x = maxX;
				item.dir = -1;
			}
		}
	}
	finish(events) {
		this.snagged = false;
		this.result = this.money >= this.preset.target ? "win" : "lose";
		this.stars = this.result === "win" ? this.starsFor() : 0;
		this.grabbed = null;
		this.grabbed2 = null;
		events.push({
			type: "end",
			result: this.result,
			stars: this.stars
		});
	}
};
// src/modes/solo.ts
const PUZZLES = [
	{
		name: {
			vi: "Ba lần định mệnh",
			en: "Three Fateful Drops"
		},
		world: "meadow",
		drops: 3,
		target: 1500,
		rule: "cash",
		layout: [
			[
				"gold-large",
				310,
				805
			],
			[
				"gold-large",
				960,
				880
			],
			[
				"gold-large",
				1610,
				805
			],
			[
				"rock-big",
				710,
				680
			],
			[
				"rock-big",
				1210,
				680
			],
			[
				"gold-medium",
				650,
				940
			],
			[
				"gold-medium",
				1270,
				940
			]
		]
	},
	{
		name: {
			vi: "Thợ săn kim cương",
			en: "Diamond Hunter"
		},
		world: "ice",
		drops: 5,
		target: 2400,
		rule: "diamonds",
		layout: [
			[
				"diamond",
				270,
				705
			],
			[
				"diamond",
				680,
				900
			],
			[
				"diamond",
				1240,
				900
			],
			[
				"diamond",
				1650,
				705
			],
			[
				"gold-giant",
				960,
				785
			],
			[
				"rock-small",
				590,
				650
			],
			[
				"rock-small",
				1330,
				650
			],
			[
				"gold-large",
				390,
				925
			],
			[
				"gold-large",
				1530,
				925
			]
		]
	},
	{
		name: {
			vi: "Không chạm đá",
			en: "No Rocks"
		},
		world: "desert",
		drops: 4,
		target: 1500,
		rule: "no-rock",
		layout: [
			[
				"ancient-gold",
				500,
				865
			],
			[
				"ancient-gold",
				1420,
				865
			],
			[
				"fossil",
				960,
				610
			],
			[
				"rock-big",
				430,
				610
			],
			[
				"rock-big",
				1490,
				610
			],
			[
				"gold-medium",
				820,
				930
			],
			[
				"gold-medium",
				1100,
				930
			]
		]
	},
	{
		name: {
			vi: "Kích nổ thông minh",
			en: "Smart Blast"
		},
		world: "meadow",
		drops: 2,
		target: 600,
		rule: "blast",
		layout: [
			[
				"tnt",
				785,
				590
			],
			[
				"rock-big",
				960,
				665
			],
			[
				"diamond",
				960,
				920
			],
			[
				"gold-large",
				435,
				855
			],
			[
				"gold-large",
				1485,
				855
			],
			[
				"rock-small",
				1190,
				590
			]
		]
	},
	{
		name: {
			vi: "Một phát ăn ngay",
			en: "One Shot"
		},
		world: "temple",
		drops: 1,
		target: 2400,
		rule: "crown",
		layout: [
			[
				"crown",
				960,
				914
			],
			[
				"rock-big",
				815,
				620
			],
			[
				"rock-big",
				1105,
				620
			],
			[
				"idol",
				450,
				750
			],
			[
				"idol",
				1470,
				750
			],
			[
				"bullion",
				690,
				925
			],
			[
				"bullion",
				1230,
				925
			]
		]
	}
];
function puzzleAt(index) {
	const puzzle = PUZZLES[index];
	if (!puzzle) throw new RangeError(`Unknown puzzle: ${index}`);
	return puzzle;
}
function puzzleSim(index) {
	const { layout, world, target } = puzzleAt(index);
	const counts = {};
	const items = layout.map(([kind, x, y], i) => {
		const def = itemDef(kind);
		counts[kind] = (counts[kind] ?? 0) + 1;
		return {
			uid: i + 1,
			kind,
			def,
			x,
			y,
			px: x,
			py: y,
			r: grabRadius(def),
			sprite: def.sprites[0],
			dir: 1,
			t: 0
		};
	});
	return new LevelSim({
		id: `puzzle-${index + 1}`,
		index: index + 1,
		world,
		nameKey: "modes.puzzle",
		target,
		time: 0,
		seed: index + 1,
		counts
	}, items);
}
function seedOf(key) {
	let seed = 0;
	for (const char of key) seed = Math.imul(seed, 31) + char.charCodeAt(0) >>> 0;
	return seed;
}
const ZEN_ITEMS = {
	meadow: {
		"gold-bag": 2,
		diamond: 3
	},
	desert: {
		"ancient-gold": 2,
		"sun-crystal": 3
	},
	ice: {
		opal: 2,
		"diamond-pink": 3
	},
	jungle: {
		emerald: 3,
		mushroom: 2
	},
	ocean: {
		pearl: 2,
		chest: 1,
		"sea-coin": 2
	},
	volcano: {
		"hot-gold": 2,
		ruby: 2,
		"diamond-black": 1
	},
	temple: {
		idol: 1,
		crown: 2,
		bullion: 2
	},
	space: {
		"star-shard": 2,
		amethyst: 2,
		"diamond-black": 1
	},
	canyon: {
		"ancient-gold": 2,
		"sun-crystal": 2,
		fossil: 1
	},
	swamp: {
		emerald: 2,
		opal: 2,
		lotus: 1,
		mushroom: 1
	},
	crystal: {
		opal: 2,
		amethyst: 2,
		"diamond-pink": 2
	},
	pirate: {
		pearl: 2,
		chest: 2,
		"sea-coin": 2
	},
	sakura: {
		"diamond-pink": 2,
		emerald: 2,
		crown: 1,
		lotus: 1
	},
	steampunk: {
		bullion: 2,
		"diamond-black": 2,
		idol: 1
	},
	arctic: {
		"diamond-pink": 2,
		diamond: 2,
		"star-shard": 1
	},
	atlantis: {
		crown: 2,
		pearl: 2,
		chest: 1,
		"sea-coin": 2
	},
	sky: {
		"sun-crystal": 2,
		amethyst: 2,
		"star-shard": 1,
		opal: 1
	},
	magma: {
		"hot-gold": 2,
		ruby: 2,
		"diamond-black": 1
	},
	cyber: {
		"star-shard": 2,
		"diamond-black": 2,
		bullion: 1
	},
	cosmos: {
		"star-shard": 2,
		amethyst: 2,
		crown: 1,
		"diamond-black": 1
	}
};
function presetFor(config, stage) {
	switch (config.mode) {
		case "daily": return {
			id: `daily-${config.day}`,
			index: 1,
			world: "meadow",
			nameKey: "modes.daily",
			time: 60,
			target: 2400,
			seed: seedOf(config.day),
			dynamites: 1,
			counts: {
				"gold-giant": 1,
				"gold-large": 3,
				"gold-medium": 3,
				"gold-small": 3,
				diamond: 4,
				"rock-big": 2,
				"rock-small": 3,
				"mystery-bag": 2,
				tnt: 1
			}
		};
		case "time-attack": return {
			id: `time-attack-${stage}`,
			index: stage,
			world: "jungle",
			nameKey: "modes.time-attack",
			time: 180,
			target: Math.min(3500, 2e3 + (stage - 1) * 250),
			seed: seedOf(`attack-${stage}`),
			counts: {
				"gold-large": 3,
				"gold-medium": 4,
				"gold-small": 2,
				diamond: 4,
				emerald: 2,
				"rock-big": 1,
				"rock-small": 3,
				lotus: 1
			}
		};
		case "zen": {
			const { world, tnt } = config;
			const special = ZEN_ITEMS[world];
			if (!special) throw new RangeError(`Unknown world: ${world}`);
			return {
				id: `zen-${world}-${stage}`,
				index: stage,
				world,
				nameKey: "modes.zen",
				time: 0,
				target: 0,
				seed: seedOf(`zen-${world}-${stage}`),
				counts: {
					"gold-large": 2,
					"gold-medium": 4,
					"gold-small": 3,
					"rock-small": 3,
					...special,
					[world === "ocean" || world === "pirate" || world === "atlantis" ? "sea-mine" : "tnt"]: tnt ? 2 : 0
				}
			};
		}
	}
}
function makeSim(config, stage) {
	if (config.mode === "puzzle") return puzzleSim(config.index);
	const preset = presetFor(config, stage);
	const { items, seed } = generateLevel(preset);
	const placed = config.mode === "daily" ? items : items.map((item) => ({
		...item,
		sprite: item.def.sprites[seedOf(item.kind) % item.def.sprites.length]
	}));
	const sim = new LevelSim({
		...preset,
		seed
	}, placed);
	if (config.mode === "zen") sim.lavaY = null;
	return sim;
}
function comboPercent(n) {
	if (n >= 10) return 200;
	if (n >= 7) return 175;
	if (n >= 5) return 150;
	return n >= 2 ? 100 + (n - 1) * 10 : 100;
}
/** One run owns its clock and score. Only the current mine's quota resets between stages. */
var SoloRun = class {
	config;
	sim;
	score = 0;
	stage = 1;
	outcome = null;
	introLeft = TUNING.introTicks;
	diamonds = 0;
	blasted = false;
	warned = false;
	constructor(config) {
		this.config = config;
		this.sim = makeSim(config, this.stage);
		this.sim.clockRunning = false;
	}
	get level() {
		return this.sim.preset;
	}
	get intro() {
		return this.introLeft > 0;
	}
	press() {
		return this.intro || this.outcome ? null : this.sim.press();
	}
	dynamite() {
		return this.intro || this.outcome ? [] : this.sim.useDynamite();
	}
	step(dt) {
		if (this.outcome) return [];
		const { sim, config } = this;
		const before = sim.money;
		let events = sim.step(dt);
		if (config.mode === "time-attack" && events.some((event) => event.type === "warn")) {
			if (this.warned) events = events.filter((event) => event.type !== "warn");
			this.warned = true;
		}
		if (this.intro) {
			if (--this.introLeft === 0) sim.clockRunning = config.mode === "daily" || config.mode === "time-attack";
			return events;
		}
		if (config.mode === "time-attack") for (const e of events) {
			if (e.type !== "collect") continue;
			const points = Math.round(e.value * comboPercent(e.combo) / 100);
			sim.money += points - e.value;
			e.value = points;
		}
		this.score += sim.money - before;
		switch (config.mode) {
			case "daily":
				this.outcome = sim.result;
				break;
			case "puzzle":
				this.checkPuzzle(puzzleAt(config.index), events);
				break;
			case "time-attack":
				if (sim.result) {
					this.outcome = "win";
					return events.filter((e) => e.type !== "end");
				}
				if (sim.money >= this.level.target && !sim.overtime) this.nextMine();
				break;
			case "zen": if (!sim.items.some(({ uid, def }) => !sim.gone.has(uid) && (def.tag === "gold" || def.tag === "gem" || def.tag === "treasure"))) this.nextMine();
		}
		return events;
	}
	nextMine() {
		const previous = this.sim;
		const next = makeSim(this.config, ++this.stage);
		next.clockRunning = previous.clockRunning;
		next.timeLeft = previous.timeLeft;
		next.combo = previous.combo;
		next.maxCombo = previous.maxCombo;
		this.sim = next;
	}
	checkPuzzle(puzzle, events) {
		for (const e of events) {
			if (e.type === "explode" && e.cause === "tnt") this.blasted = true;
			if (e.type === "grab" && puzzle.rule === "no-rock" && e.item.def.tag === "rock") this.outcome = "lose";
			if (e.type !== "collect") continue;
			if (e.item.kind === "diamond") this.diamonds++;
			switch (puzzle.rule) {
				case "cash":
				case "no-rock":
					if (this.score >= puzzle.target) this.outcome = "win";
					break;
				case "diamonds":
					if (this.diamonds === 4) this.outcome = "win";
					break;
				case "blast":
					if (this.blasted && e.item.kind === "diamond") this.outcome = "win";
					break;
				case "crown": if (e.item.kind === "crown") this.outcome = "win";
			}
		}
		if (!this.outcome && this.sim.grabs >= puzzle.drops && this.sim.state === "rearm") this.outcome = "lose";
	}
	goal(lang) {
		const vi = lang === "vi";
		const { config } = this;
		switch (config.mode) {
			case "daily": return vi ? `Mục tiêu: ${this.level.target}$` : `Target: $${this.level.target}`;
			case "time-attack": return vi ? `Mỏ ${this.stage}: ${this.sim.money}/${this.level.target}$` : `Mine ${this.stage}: $${this.sim.money}/${this.level.target}`;
			case "zen": return vi ? `Mỏ ${this.stage} · Không giới hạn` : `Mine ${this.stage} · Unlimited`;
			case "puzzle": {
				const puzzle = puzzleAt(config.index);
				const left = puzzle.drops - this.sim.grabs;
				const drops = vi ? `${left} lượt` : `${left} drop${left === 1 ? "" : "s"}`;
				return `${{
					cash: vi ? `Kiếm ${puzzle.target}$` : `Earn $${puzzle.target}`,
					diamonds: `${this.diamonds}/4 ${vi ? "kim cương" : "diamonds"}`,
					"no-rock": vi ? `${puzzle.target}$, tránh đá` : `$${puzzle.target}, no rocks`,
					blast: this.blasted ? vi ? "Kéo kim cương" : "Grab the diamond" : vi ? "Nổ TNT rồi lấy kim cương" : "TNT then diamond",
					crown: vi ? "Kéo vương miện" : "Grab the crown"
				}[puzzle.rule]} · ${drops}`;
			}
		}
	}
};
const MAX_CAMPAIGN_MONEY = 5e6;
const MAX_PER_LEVEL_MONEY = 6e4;
const MAX_TIME_ATTACK = 3e5;
const MAX_DAILY_SCORE = 1e5;
const MAX_STREAK = 3650;
const VALID_SKINS$1 = /* @__PURE__ */ new Set([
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
const NICKNAME_RE = /^[\p{L}\p{N} _.\-]{2,24}$/u;
const CTRL_RE$1 = /[\u0000-\u001f\u007f]/g;
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const clampInt = (n, min, max) => Math.min(max, Math.max(min, Math.floor(Number.isFinite(n) ? n : min)));
/**
* Strip control characters, email domains and unsafe markup characters so no email
* or oversized string ever appears on public leaderboards.
*/
function sanitizeDisplayName(raw, maxLen = 24) {
	const sliced = [...(raw ?? "").replace(/@[^\s]*/g, "").replace(CTRL_RE$1, "").replace(/[<>\\/]/g, "").replace(/\s+/g, " ").trim()].slice(0, maxLen).join("").trim();
	return [...sliced].length >= 2 ? sliced : "Thợ mỏ";
}
function validateNickname(raw) {
	const collapsed = raw.replace(/\s+/g, " ").trim();
	const len = [...collapsed].length;
	if (len < 2) return {
		ok: false,
		reason: "short"
	};
	if (len > 24) return {
		ok: false,
		reason: "long"
	};
	if (/[@<>\\/]/.test(collapsed) || !NICKNAME_RE.test(collapsed)) return {
		ok: false,
		reason: "invalid"
	};
	return {
		ok: true,
		value: collapsed
	};
}
function isValidSkin(skin) {
	return typeof skin === "string" && VALID_SKINS$1.has(skin);
}
/** Vietnam uses UTC+7 year-round. Never depend on host local timezone. */
function vietnamDayUtc7(now = Date.now()) {
	return new Date(now + 252e5).toISOString().slice(0, 10);
}
function isVietnamDayString(day) {
	if (typeof day !== "string" || !DAY_RE.test(day)) return false;
	const ms = Date.parse(`${day}T00:00:00Z`);
	return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === day;
}
const MAX_TICKS_CAMPAIGN = 15e3;
const MAX_TICKS_DAILY = 9e3;
const MAX_TICKS_TIME_ATTACK = 36e3;
const ALL_CODES = /* @__PURE__ */ new Set([
	"p",
	"d",
	"b",
	"m",
	"h",
	"s"
]);
const SOLO_CODES = /* @__PURE__ */ new Set(["p", "d"]);
const PASSIVE_SET = new Set(PASSIVE_ITEMS);
const LOADOUT_KEYS = /* @__PURE__ */ new Set([
	"passives",
	"dynamites",
	"bomb",
	"magnet",
	"hourglass",
	"slowdown"
]);
const COUNT_LIMITS = [
	["dynamites", shopItem("dynamite").max],
	["bomb", shopItem("mining-bomb").max],
	["magnet", shopItem("magnet").max],
	["hourglass", shopItem("hourglass").max],
	["slowdown", shopItem("slowdown").max]
];
function isPlainObject(value) {
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
function validateLoadout(raw) {
	if (!isPlainObject(raw)) return null;
	for (const key of Object.keys(raw)) if (!LOADOUT_KEYS.has(key)) return null;
	const out = {};
	if (raw.passives !== void 0) {
		if (!Array.isArray(raw.passives) || raw.passives.length > PASSIVE_ITEMS.length) return null;
		const seen = /* @__PURE__ */ new Set();
		const passives = [];
		for (const entry of raw.passives) {
			if (typeof entry !== "string" || !PASSIVE_SET.has(entry)) return null;
			const id = entry;
			if (seen.has(id)) return null;
			seen.add(id);
			passives.push(id);
		}
		if (passives.length > 0) out.passives = passives;
	}
	for (const [key, max] of COUNT_LIMITS) {
		const val = raw[key];
		if (val === void 0) continue;
		if (typeof val !== "number" || !Number.isInteger(val) || val < 0 || val > max) return null;
		if (val > 0) out[key] = val;
	}
	return out;
}
function validateActions(raw, allowedCodes, maxTick) {
	if (!Array.isArray(raw) || raw.length > 2e3) return null;
	const actions = [];
	let prevTick = 0;
	for (const entry of raw) {
		if (!Array.isArray(entry) || entry.length !== 2) return null;
		const [tick, code] = entry;
		if (typeof tick !== "number" || !Number.isInteger(tick) || tick < TUNING.introTicks || tick >= maxTick) return null;
		if (tick < prevTick) return null;
		if (typeof code !== "string" || !allowedCodes.has(code)) return null;
		prevTick = tick;
		actions.push([tick, code]);
	}
	return actions;
}
function applyCampaignAction(sim, code) {
	switch (code) {
		case "p":
			sim.press();
			break;
		case "d":
			sim.useDynamite();
			break;
		case "b":
			sim.useBomb();
			break;
		case "m":
			sim.armMagnet();
			break;
		case "h":
			sim.useHourglass();
			break;
		case "s": sim.useSlowdown();
	}
}
function verifyCampaignReplay(raw) {
	if (typeof raw.levelId !== "string") return {
		ok: false,
		reason: "invalid-level"
	};
	const level = findLevel(raw.levelId);
	if (!level || level.hidden) return {
		ok: false,
		reason: "invalid-level"
	};
	if (typeof raw.traditional !== "boolean") return {
		ok: false,
		reason: "invalid-traditional"
	};
	const loadout = validateLoadout(raw.loadout);
	if (!loadout) return {
		ok: false,
		reason: "invalid-loadout"
	};
	const actions = validateActions(raw.actions, ALL_CODES, MAX_TICKS_CAMPAIGN);
	if (!actions) return {
		ok: false,
		reason: "invalid-actions"
	};
	const generated = generateLevel(level);
	const sim = new LevelSim(level, generated.items, {
		...optionsFromLoadout(loadout, level),
		seed: generated.seed + 101,
		traditional: raw.traditional
	});
	sim.clockRunning = false;
	const step = TUNING.simStep;
	let idx = 0;
	for (let tick = 0; tick < MAX_TICKS_CAMPAIGN; tick++) {
		while (idx < actions.length && actions[idx][0] === tick) {
			applyCampaignAction(sim, actions[idx][1]);
			idx++;
		}
		sim.step(step);
		if (tick + 1 === TUNING.introTicks) sim.clockRunning = true;
		if (sim.result !== null) break;
	}
	if (idx < actions.length) return {
		ok: false,
		reason: "trailing-actions"
	};
	if (sim.result !== "win" || sim.stars < 1 || sim.money < 1) return {
		ok: false,
		reason: "not-win"
	};
	return {
		ok: true,
		mode: "campaign",
		levelId: level.id,
		money: clampInt(sim.money, 1, MAX_PER_LEVEL_MONEY),
		stars: clampInt(sim.stars, 1, 3)
	};
}
function verifyDailyReplay(raw) {
	if (!isVietnamDayString(raw.day)) return {
		ok: false,
		reason: "invalid-day"
	};
	const actions = validateActions(raw.actions, SOLO_CODES, MAX_TICKS_DAILY);
	if (!actions) return {
		ok: false,
		reason: "invalid-actions"
	};
	const solo = new SoloRun({
		mode: "daily",
		day: raw.day,
		ticket: "verify"
	});
	const step = TUNING.simStep;
	let idx = 0;
	for (let tick = 0; tick < MAX_TICKS_DAILY; tick++) {
		while (idx < actions.length && actions[idx][0] === tick) {
			if (actions[idx][1] === "p") solo.press();
			else solo.dynamite();
			idx++;
		}
		solo.step(step);
		if (solo.outcome !== null) break;
	}
	if (idx < actions.length) return {
		ok: false,
		reason: "trailing-actions"
	};
	if (solo.outcome === null || solo.score < 1) return {
		ok: false,
		reason: "incomplete-run"
	};
	return {
		ok: true,
		mode: "daily",
		day: raw.day,
		score: clampInt(solo.score, 1, MAX_DAILY_SCORE),
		won: solo.outcome === "win"
	};
}
function verifyTimeAttackReplay(raw) {
	const actions = validateActions(raw.actions, SOLO_CODES, MAX_TICKS_TIME_ATTACK);
	if (!actions) return {
		ok: false,
		reason: "invalid-actions"
	};
	const solo = new SoloRun({ mode: "time-attack" });
	const step = TUNING.simStep;
	let idx = 0;
	for (let tick = 0; tick < MAX_TICKS_TIME_ATTACK; tick++) {
		while (idx < actions.length && actions[idx][0] === tick) {
			if (actions[idx][1] === "p") solo.press();
			else solo.dynamite();
			idx++;
		}
		solo.step(step);
		if (solo.outcome !== null) break;
	}
	if (idx < actions.length) return {
		ok: false,
		reason: "trailing-actions"
	};
	if (solo.outcome !== "win" || solo.score < 1) return {
		ok: false,
		reason: "incomplete-run"
	};
	return {
		ok: true,
		mode: "time-attack",
		score: clampInt(solo.score, 1, MAX_TIME_ATTACK),
		stage: solo.stage
	};
}
/** Deterministically replay a submitted input log against LevelSim or SoloRun. */
function verifyReplay(raw) {
	if (!isPlainObject(raw)) return {
		ok: false,
		reason: "invalid-payload"
	};
	if (raw.v !== 1) return {
		ok: false,
		reason: "invalid-version"
	};
	if (raw.mode === "campaign") return verifyCampaignReplay(raw);
	if (raw.mode === "daily") return verifyDailyReplay(raw);
	if (raw.mode === "time-attack") return verifyTimeAttackReplay(raw);
	return {
		ok: false,
		reason: "invalid-mode"
	};
}
// firebase-applet-config.json
var projectId = "global-sentinel-v3x0l";
var firestoreDatabaseId = "dao-vang-db";
// server/firebaseAdmin.ts
const BEARER_RE = /^Bearer\s+(\S+)$/i;
function getAdminApp() {
	const existing = getApps()[0];
	if (existing) return existing;
	return initializeApp({ projectId });
}
function getAdminFirestore() {
	const databaseId = firestoreDatabaseId;
	return getFirestore(getAdminApp(), databaseId);
}
/**
* Verify a Firebase ID Token locally via RS256 public x509 certificates.
* Never pass checkRevoked=true because Cloud Run's default compute SA only has roles/datastore.user.
*/
async function verifyFirebaseBearerToken(authHeader) {
	if (!authHeader) return null;
	const match = BEARER_RE.exec(authHeader.trim());
	if (!match) return null;
	try {
		const decoded = await getAuth(getAdminApp()).verifyIdToken(match[1]);
		if (!decoded.uid) return null;
		return {
			uid: decoded.uid,
			name: typeof decoded.name === "string" ? decoded.name : void 0
		};
	} catch {
		return null;
	}
}
function serverTimestamp() {
	return FieldValue.serverTimestamp();
}
// server/leaderboard.ts
const MAX_SUBMIT_BODY_BYTES = 65536;
const MAX_PROFILE_BODY_BYTES = 4096;
const RATE_WINDOW_MS = 6e4;
const DEFAULT_IP_LIMIT = 60;
const DEFAULT_UID_LIMIT = 30;
const DAILY_HISTORY_RETENTION_MS = 12096e5;
const VALID_CAMPAIGN_LEVELS = new Set(CAMPAIGN_LEVELS.filter((level) => !level.hidden).map((level) => level.id));
var HttpError = class extends Error {
	status;
	code;
	constructor(status, code) {
		super(code);
		this.status = status;
		this.code = code;
	}
};
var SlidingWindowLimiter = class {
	maxRequests;
	windowMs;
	buckets = /* @__PURE__ */ new Map();
	constructor(maxRequests, windowMs) {
		this.maxRequests = maxRequests;
		this.windowMs = windowMs;
	}
	allow(key, now) {
		if (this.buckets.size > 2e3) this.prune(now);
		const cutoff = now - this.windowMs;
		const prev = this.buckets.get(key);
		const active = prev ? prev.filter((ts) => ts > cutoff) : [];
		if (active.length >= this.maxRequests) {
			this.buckets.set(key, active);
			return false;
		}
		active.push(now);
		this.buckets.set(key, active);
		return true;
	}
	prune(now) {
		const cutoff = now - this.windowMs;
		for (const [key, timestamps] of this.buckets) {
			const kept = timestamps.filter((ts) => ts > cutoff);
			if (kept.length === 0) this.buckets.delete(key);
			else this.buckets.set(key, kept);
		}
	}
};
function createFirestoreLeaderboardStore() {
	return {
		runTransaction: async (fn) => {
			const db = getAdminFirestore();
			return db.runTransaction(async (rawTx) => {
				return fn({
					get: async (path) => {
						const snap = await rawTx.get(db.doc(path));
						return {
							exists: snap.exists,
							data: () => snap.data()
						};
					},
					set: (path, data) => {
						rawTx.set(db.doc(path), data);
					}
				});
			});
		},
		serverTimestamp
	};
}
function sendJson(res, status, payload) {
	if (res.headersSent) return;
	const body = Buffer.from(JSON.stringify(payload), "utf8");
	res.writeHead(status, {
		"Content-Type": "application/json; charset=utf-8",
		"Content-Length": body.length,
		"Cache-Control": "no-store",
		"X-Content-Type-Options": "nosniff"
	});
	res.end(body);
}
function clientIp(req) {
	const fwd = req.headers["x-forwarded-for"];
	if (typeof fwd === "string" && fwd.trim()) return fwd.split(",")[0].trim();
	if (Array.isArray(fwd) && fwd[0]) return fwd[0].split(",")[0].trim();
	return req.socket?.remoteAddress || "unknown";
}
function readJsonBody(req, maxBytes) {
	if (!String(req.headers["content-type"] ?? "").toLowerCase().includes("application/json")) throw new HttpError(400, "invalid-content-type");
	const declaredLength = req.headers["content-length"];
	if (typeof declaredLength === "string") {
		const len = Number(declaredLength);
		if (Number.isFinite(len) && len > maxBytes) throw new HttpError(413, "payload-too-large");
	}
	return new Promise((resolve, reject) => {
		const chunks = [];
		let total = 0;
		let settled = false;
		const fail = (err) => {
			if (settled) return;
			settled = true;
			reject(err);
		};
		req.on("data", (chunk) => {
			if (settled) return;
			const buf = typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk;
			total += buf.length;
			if (total > maxBytes) {
				req.resume();
				fail(new HttpError(413, "payload-too-large"));
				return;
			}
			chunks.push(buf);
		});
		req.on("end", () => {
			if (settled) return;
			settled = true;
			if (chunks.length === 0) {
				reject(new HttpError(400, "invalid-json"));
				return;
			}
			try {
				resolve(JSON.parse(Buffer.concat(chunks).toString("utf8")));
			} catch {
				reject(new HttpError(400, "invalid-json"));
			}
		});
		req.on("error", () => {
			fail(new HttpError(400, "read-error"));
		});
	});
}
function parseIntField(val, fallback = 0) {
	return typeof val === "number" && Number.isFinite(val) ? Math.floor(val) : fallback;
}
function parseVerifiedProgress(raw, uid, defaultName, defaultSkin) {
	const levels = {};
	if (raw?.levels && typeof raw.levels === "object" && !Array.isArray(raw.levels)) for (const [levelId, entry] of Object.entries(raw.levels)) {
		if (!VALID_CAMPAIGN_LEVELS.has(levelId) || !entry || typeof entry !== "object") continue;
		const rec = entry;
		const bestMoney = clampInt(parseIntField(rec.bestMoney), 0, MAX_PER_LEVEL_MONEY);
		const bestStars = clampInt(parseIntField(rec.bestStars), 0, 3);
		if (bestMoney > 0 && bestStars > 0) levels[levelId] = {
			bestMoney,
			bestStars
		};
	}
	const dailyDays = {};
	if (raw?.dailyDays && typeof raw.dailyDays === "object" && !Array.isArray(raw.dailyDays)) for (const [day, entry] of Object.entries(raw.dailyDays)) {
		if (!isVietnamDayString(day) || !entry || typeof entry !== "object") continue;
		const rec = entry;
		dailyDays[day] = {
			attempts: clampInt(parseIntField(rec.attempts), 0, 3),
			bestScore: clampInt(parseIntField(rec.bestScore), 0, MAX_DAILY_SCORE),
			won: rec.won === true,
			streak: clampInt(parseIntField(rec.streak), 0, MAX_STREAK)
		};
	}
	const displayName = typeof raw?.displayName === "string" && validateNickname(raw.displayName).ok ? validateNickname(raw.displayName).value : defaultName;
	const skin = isValidSkin(raw?.skin) ? raw.skin : defaultSkin;
	const dailyLastWinDay = isVietnamDayString(raw?.dailyLastWinDay) ? raw.dailyLastWinDay : "";
	return {
		uid,
		displayName,
		skin,
		levels,
		timeAttackBest: clampInt(parseIntField(raw?.timeAttackBest), 0, MAX_TIME_ATTACK),
		dailyLastWinDay,
		dailyStreak: clampInt(parseIntField(raw?.dailyStreak), 0, MAX_STREAK),
		dailyDays,
		updatedAt: raw?.updatedAt ?? null
	};
}
function resolveProfile(userData, progressData, token) {
	const userNick = typeof userData?.displayName === "string" ? validateNickname(userData.displayName) : null;
	const progNick = typeof progressData?.displayName === "string" ? validateNickname(progressData.displayName) : null;
	return {
		displayName: userNick?.ok ? userNick.value : progNick?.ok ? progNick.value : sanitizeDisplayName(token.name),
		skin: isValidSkin(userData?.skin) ? userData.skin : isValidSkin(progressData?.skin) ? progressData.skin : "idle"
	};
}
function computeCampaignTotals(levels) {
	let cleared = 0;
	let starsRaw = 0;
	let moneyRaw = 0;
	for (const [levelId, rec] of Object.entries(levels)) {
		if (!VALID_CAMPAIGN_LEVELS.has(levelId)) continue;
		if (rec.bestStars < 1 || rec.bestMoney < 1) continue;
		cleared++;
		starsRaw += rec.bestStars;
		moneyRaw += rec.bestMoney;
	}
	const stars = clampInt(starsRaw, cleared, Math.min(VALID_CAMPAIGN_LEVELS.size * 3, cleared * 3));
	const bestMoney = clampInt(moneyRaw, 1, Math.min(MAX_CAMPAIGN_MONEY, cleared * MAX_PER_LEVEL_MONEY));
	return {
		cleared,
		stars,
		bestMoney,
		rankScore: stars * 1e8 + bestMoney
	};
}
function pruneDailyDays(dailyDays, serverToday) {
	const todayMs = Date.parse(`${serverToday}T00:00:00Z`);
	for (const day of Object.keys(dailyDays)) {
		if (!isVietnamDayString(day)) {
			delete dailyDays[day];
			continue;
		}
		if (todayMs - Date.parse(`${day}T00:00:00Z`) > DAILY_HISTORY_RETENTION_MS) delete dailyDays[day];
	}
}
function createLeaderboardHandler(options = {}) {
	const store = options.store ?? createFirestoreLeaderboardStore();
	const verifyToken = options.verifyToken ?? verifyFirebaseBearerToken;
	const nowFn = options.now ?? (() => Date.now());
	const ipLimiter = new SlidingWindowLimiter(options.ipLimit ?? DEFAULT_IP_LIMIT, RATE_WINDOW_MS);
	const uidLimiter = new SlidingWindowLimiter(options.uidLimit ?? DEFAULT_UID_LIMIT, RATE_WINDOW_MS);
	async function handleSubmit(req, res, user, nowMs) {
		const verified = verifyReplay(await readJsonBody(req, MAX_SUBMIT_BODY_BYTES));
		if (!verified.ok) {
			sendJson(res, 422, {
				ok: false,
				error: verified.reason
			});
			return;
		}
		const serverToday = vietnamDayUtc7(nowMs);
		sendJson(res, 200, await store.runTransaction(async (tx) => {
			const progressPath = `verified_progress/${user.uid}`;
			const userPath = `users/${user.uid}`;
			const ts = store.serverTimestamp();
			if (verified.mode === "campaign") {
				const boardPath = `leaderboard_campaign/${user.uid}`;
				const [progSnap, userSnap, boardSnap] = await Promise.all([
					tx.get(progressPath),
					tx.get(userPath),
					tx.get(boardPath)
				]);
				const progData = progSnap.exists ? progSnap.data() : void 0;
				const profile = resolveProfile(userSnap.exists ? userSnap.data() : void 0, progData, user);
				const progress = parseVerifiedProgress(progData, user.uid, profile.displayName, profile.skin);
				progress.displayName = profile.displayName;
				progress.skin = profile.skin;
				const prevLevel = progress.levels[verified.levelId];
				progress.levels[verified.levelId] = {
					bestMoney: Math.max(prevLevel?.bestMoney ?? 0, verified.money),
					bestStars: Math.max(prevLevel?.bestStars ?? 0, verified.stars)
				};
				progress.updatedAt = ts;
				const totals = computeCampaignTotals(progress.levels);
				const existingData = boardSnap.exists ? boardSnap.data() : void 0;
				const existingRank = parseIntField(existingData?.rankScore, -1);
				const existingCleared = parseIntField(existingData?.cleared, -1);
				tx.set(progressPath, progress);
				if (!boardSnap.exists || totals.rankScore >= existingRank && totals.cleared >= existingCleared) tx.set(boardPath, {
					uid: user.uid,
					displayName: profile.displayName,
					skin: profile.skin,
					stars: totals.stars,
					cleared: totals.cleared,
					bestMoney: totals.bestMoney,
					rankScore: totals.rankScore,
					updatedAt: ts
				});
				return {
					ok: true,
					mode: "campaign",
					levelId: verified.levelId,
					money: verified.money,
					stars: verified.stars,
					rankScore: totals.rankScore,
					starsTotal: totals.stars,
					cleared: totals.cleared,
					bestMoney: totals.bestMoney
				};
			}
			if (verified.mode === "time-attack") {
				const boardPath = `leaderboard_time_attack/${user.uid}`;
				const [progSnap, userSnap, boardSnap] = await Promise.all([
					tx.get(progressPath),
					tx.get(userPath),
					tx.get(boardPath)
				]);
				const progData = progSnap.exists ? progSnap.data() : void 0;
				const profile = resolveProfile(userSnap.exists ? userSnap.data() : void 0, progData, user);
				const progress = parseVerifiedProgress(progData, user.uid, profile.displayName, profile.skin);
				progress.displayName = profile.displayName;
				progress.skin = profile.skin;
				const existingScore = boardSnap.exists ? parseIntField(boardSnap.data()?.score, 0) : 0;
				const best = clampInt(Math.max(progress.timeAttackBest, existingScore, verified.score), 1, MAX_TIME_ATTACK);
				progress.timeAttackBest = best;
				progress.updatedAt = ts;
				tx.set(progressPath, progress);
				tx.set(boardPath, {
					uid: user.uid,
					displayName: profile.displayName,
					skin: profile.skin,
					score: best,
					updatedAt: ts
				});
				return {
					ok: true,
					mode: "time-attack",
					score: verified.score,
					best,
					stage: verified.stage
				};
			}
			if (verified.day !== serverToday) throw new HttpError(409, "day-expired");
			const boardPath = `leaderboard_daily/${serverToday}/entries/${user.uid}`;
			const [progSnap, userSnap, boardSnap] = await Promise.all([
				tx.get(progressPath),
				tx.get(userPath),
				tx.get(boardPath)
			]);
			const progData = progSnap.exists ? progSnap.data() : void 0;
			const profile = resolveProfile(userSnap.exists ? userSnap.data() : void 0, progData, user);
			const progress = parseVerifiedProgress(progData, user.uid, profile.displayName, profile.skin);
			progress.displayName = profile.displayName;
			progress.skin = profile.skin;
			pruneDailyDays(progress.dailyDays, serverToday);
			const dayRec = progress.dailyDays[serverToday];
			if ((dayRec?.attempts ?? 0) >= 3) throw new HttpError(409, "attempts-exhausted");
			const wasYesterday = isVietnamDayString(progress.dailyLastWinDay) && Date.parse(`${serverToday}T00:00:00Z`) - Date.parse(`${progress.dailyLastWinDay}T00:00:00Z`) === 864e5;
			let nextStreak = dayRec?.streak ?? 0;
			if (verified.won && !dayRec?.won) {
				nextStreak = clampInt((wasYesterday ? progress.dailyStreak : 0) + 1, 1, MAX_STREAK);
				progress.dailyLastWinDay = serverToday;
				progress.dailyStreak = nextStreak;
			}
			const points = clampInt(verified.score + (verified.won ? (nextStreak - 1) * 100 : 0), 1, MAX_DAILY_SCORE);
			const existingData = boardSnap.exists ? boardSnap.data() : void 0;
			const bestScore = clampInt(Math.max(dayRec?.bestScore ?? 0, parseIntField(existingData?.score, 0), points), 1, MAX_DAILY_SCORE);
			const bestStreak = clampInt(Math.max(dayRec?.streak ?? 0, parseIntField(existingData?.streak, 0), nextStreak), 0, MAX_STREAK);
			progress.dailyDays[serverToday] = {
				attempts: (dayRec?.attempts ?? 0) + 1,
				bestScore,
				won: Boolean(dayRec?.won || verified.won),
				streak: bestStreak
			};
			progress.updatedAt = ts;
			tx.set(progressPath, progress);
			tx.set(boardPath, {
				uid: user.uid,
				day: serverToday,
				displayName: profile.displayName,
				skin: profile.skin,
				score: bestScore,
				streak: bestStreak,
				updatedAt: ts
			});
			return {
				ok: true,
				mode: "daily",
				day: serverToday,
				score: points,
				bestScore,
				streak: bestStreak,
				remaining: Math.max(0, 3 - progress.dailyDays[serverToday].attempts)
			};
		}));
	}
	async function handleProfile(req, res, user, nowMs) {
		const raw = await readJsonBody(req, MAX_PROFILE_BODY_BYTES);
		if (typeof raw !== "object" || raw === null || Array.isArray(raw)) throw new HttpError(400, "invalid-payload");
		const body = raw;
		let nextDisplayName;
		let nextSkin;
		if (body.displayName !== void 0) {
			if (typeof body.displayName !== "string") throw new HttpError(400, "invalid-nickname");
			const checked = validateNickname(body.displayName);
			if (!checked.ok) throw new HttpError(400, `invalid-nickname-${checked.reason}`);
			nextDisplayName = checked.value;
		}
		if (body.skin !== void 0) {
			if (!isValidSkin(body.skin)) throw new HttpError(400, "invalid-skin");
			nextSkin = body.skin;
		}
		if (nextDisplayName === void 0 && nextSkin === void 0) throw new HttpError(400, "empty-profile-update");
		const serverToday = vietnamDayUtc7(nowMs);
		sendJson(res, 200, {
			ok: true,
			updated: await store.runTransaction(async (tx) => {
				const ts = store.serverTimestamp();
				const paths = [
					`verified_progress/${user.uid}`,
					`leaderboard_campaign/${user.uid}`,
					`leaderboard_time_attack/${user.uid}`,
					`leaderboard_daily/${serverToday}/entries/${user.uid}`
				];
				const snaps = await Promise.all(paths.map((path) => tx.get(path)));
				let count = 0;
				for (let i = 0; i < paths.length; i++) {
					const snap = snaps[i];
					if (!snap.exists) continue;
					const data = snap.data();
					if (!data) continue;
					const next = {
						...data,
						...nextDisplayName !== void 0 ? { displayName: nextDisplayName } : {},
						...nextSkin !== void 0 ? { skin: nextSkin } : {},
						updatedAt: ts
					};
					tx.set(paths[i], next);
					count++;
				}
				return count;
			})
		});
	}
	return async function handleLeaderboardRequest(req, res, pathname) {
		const nowMs = nowFn();
		try {
			if (!ipLimiter.allow(clientIp(req), nowMs)) {
				sendJson(res, 429, {
					ok: false,
					error: "rate-limited"
				});
				return;
			}
			const authHeader = typeof req.headers.authorization === "string" ? req.headers.authorization : void 0;
			const user = await verifyToken(authHeader);
			if (!user) {
				sendJson(res, 401, {
					ok: false,
					error: "unauthorized"
				});
				return;
			}
			if (!uidLimiter.allow(user.uid, nowMs)) {
				sendJson(res, 429, {
					ok: false,
					error: "rate-limited"
				});
				return;
			}
			if (pathname === "/api/leaderboard/submit") {
				await handleSubmit(req, res, user, nowMs);
				return;
			}
			if (pathname === "/api/leaderboard/profile") {
				await handleProfile(req, res, user, nowMs);
				return;
			}
			sendJson(res, 404, {
				ok: false,
				error: "not-found"
			});
		} catch (error) {
			if (error instanceof HttpError) {
				sendJson(res, error.status, {
					ok: false,
					error: error.code
				});
				return;
			}
			console.error("Leaderboard API error:", error instanceof Error ? error.message : String(error));
			sendJson(res, 500, {
				ok: false,
				error: "internal-error"
			});
		}
	};
}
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
const VERSION = "1.2.1";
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
const leaderboardApi = createLeaderboardHandler();
const port = Number(process.env.PORT) || 8080;
const server = createServer((req, res) => {
	let pathname;
	try {
		pathname = decodeURIComponent(new URL(req.url || "/", "http://localhost").pathname);
	} catch {
		res.writeHead(400).end();
		return;
	}
	if (pathname === "/api/leaderboard/submit" || pathname === "/api/leaderboard/profile") {
		if (req.method !== "POST") {
			res.writeHead(405, { Allow: "POST" }).end();
			return;
		}
		leaderboardApi(req, res, pathname).catch(() => {
			if (!res.headersSent) {
				const payload = Buffer.from(JSON.stringify({
					ok: false,
					error: "internal-error"
				}), "utf8");
				res.writeHead(500, {
					"Content-Type": "application/json; charset=utf-8",
					"Content-Length": payload.length,
					"Cache-Control": "no-store",
					"X-Content-Type-Options": "nosniff"
				});
				res.end(payload);
			}
		});
		return;
	}
	if (req.method !== "GET" && req.method !== "HEAD") {
		res.writeHead(405, { Allow: "GET, HEAD" }).end();
		return;
	}
	if (pathname === "/api/health") {
		const payload = Buffer.from(JSON.stringify({
			ok: true,
			version: VERSION,
			rooms: rooms.count(),
			verifiedLeaderboards: true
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
