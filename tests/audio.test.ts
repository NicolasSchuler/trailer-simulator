import assert from "node:assert/strict";
import test from "node:test";
import {
	Engine,
	idleLoop,
	idleRate,
	levels,
	perspective,
	SoundEvents,
	type SoundFrame,
} from "../src/audio.ts";
import { recordedRpm, recordings, sampleRate } from "../src/audio-clips.ts";
import { axle, standard } from "../src/rig.ts";

const pose = { x: 0, z: 0, yaw: 0, trailer: 0 };
const listener = {
	x: -0.39,
	y: 1.255,
	z: -1.34,
	rightX: 1,
	rightY: 0,
	rightZ: 0,
};
const rest: SoundFrame = {
	rpm: 820,
	load: 0,
	speed: 0,
	steering: 0,
	steerRate: 0,
	longitudinal: 0,
	lateral: 0,
	roughness: 0,
	hitchForce: 0,
	gear: "D",
	signal: 0,
	brake: false,
	attached: true,
	impact: false,
	rain: false,
	wiper: 1,
	view: "driver",
	listener,
	pose,
	dimensions: standard,
	parked: axle(pose, standard),
};

const idleSample = (seconds: number) =>
	Float32Array.from(
		{ length: seconds * sampleRate },
		(_, i) => 0.2 + 0.012 * Math.cos((2 * Math.PI * 37.56 * i) / sampleRate),
	);
test("local idle joins smoothly across a phase mismatch, normalizes level and follows the measured RPM", () => {
	const tone = idleSample(9);
	const loop = idleLoop([new Float32Array(tone.length), tone], 900);
	assert.ok(loop.length > 7 * sampleRate && loop.length < 8 * sampleRate);
	assert.ok(Math.abs(tone[0] - tone[loop.length]) > 0.02);
	assert.ok(Math.abs(loop[0] - loop[loop.length - 1]) < 0.004);
	assert.ok(loop.every((x, i) => i === 0 || Math.abs(x - loop[i - 1]) < 0.004));
	const rms = Math.sqrt(loop.reduce((s, x) => s + x * x, 0) / loop.length);
	assert.ok(rms > 0.2 && rms < 0.22);
	tone[8000] = 1;
	assert.ok(idleLoop([tone], 820).every((x) => Math.abs(x) < 0.941));
	assert.equal(idleRate(760, 760), 1);
	assert.equal(idleRate(1520, 760), 2);
	assert.equal(idleRate(750, 1500), 0.5);
	assert.equal(levels(rest, 0).power.rate, rest.rpm / recordedRpm);
});

test("unusable local clips are rejected before playback", async () => {
	assert.throws(() => idleLoop([idleSample(0.5)], 900), /one second/);
	assert.throws(() => idleLoop([new Float32Array(sampleRate)], 900), /quiet/);
	assert.throws(() => idleLoop([], 900), /mono or stereo/);
	const engine = new Engine();
	await assert.rejects(
		engine.useRecording(new File([], "empty"), 900),
		/12 MiB/,
	);
	await assert.rejects(engine.useRecording(new File(["x"], "bad"), NaN), /RPM/);
	assert.equal(engine.enabled, false);
});

test("recording selection stays local while muted, survives restart, and ignores stale decodes after clear", async (t) => {
	const previous = globalThis.OfflineAudioContext;
	t.after(() => {
		globalThis.OfflineAudioContext = previous;
	});
	const clip = { numberOfChannels: 1, getChannelData: () => idleSample(1) };
	const engine = new Engine();
	Object.assign(globalThis, {
		OfflineAudioContext: class {
			async decodeAudioData(bytes: ArrayBuffer) {
				switch (new Uint8Array(bytes)[0]) {
					case 1:
						return clip;
					case 2:
						await engine.useRecording(null, 0);
						return clip;
					default:
						throw new Error("invalid file");
				}
			}
			createBuffer(_channels: number, length: number) {
				return { getChannelData: () => new Float32Array(length) };
			}
		},
	});
	const file = (id: number) =>
		new File([new Uint8Array([id])], `idle${id}.wav`);
	await engine.useRecording(file(1), 740);
	engine.reset();
	assert.equal(engine.recordingName, "idle1.wav");
	await assert.rejects(engine.useRecording(file(3), 740), /WAV or MP3/);
	assert.equal(engine.recordingName, "idle1.wav");
	await engine.useRecording(file(2), 750);
	assert.equal(engine.recordingName, "");
	assert.equal(engine.enabled, false);
});

test("offline PCM has headroom, stereo ambience and a firing rhythm at two pulses per revolution", () => {
	const clips = recordings();
	for (const [name, channels] of Object.entries(clips)) {
		for (const pcm of channels) {
			assert.ok(
				pcm.every((x) => Number.isFinite(x) && Math.abs(x) <= 1),
				name,
			);
			const energy = pcm.reduce((s, x) => s + x * x, 0) / pcm.length;
			assert.ok(energy > 0.001 && energy < 0.5, name);
		}
	}
	assert.notDeepEqual(clips.shower[0], clips.shower[1]);
	assert.notDeepEqual(clips.air[0], clips.air[1]);
	for (const [pcm] of [clips.idle, clips.power, clips.exhaust]) {
		const magnitude = (frequency: number) => {
			let real = 0,
				imag = 0;
			const step = (2 * Math.PI * frequency) / sampleRate;
			for (let i = 0; i < pcm.length; i++) {
				real += pcm[i] * Math.cos(step * i);
				imag += pcm[i] * Math.sin(step * i);
			}
			return Math.hypot(real, imag) / pcm.length;
		};
		const hz = recordedRpm / 30;
		assert.ok(magnitude(hz) > 5 * magnitude(hz + 1));
		assert.ok(magnitude(6 * hz) > 0.003, "audible upper harmonics");
	}
});

test("rpm, engine load, steering, braking and wet road each affect their own acoustic layers", () => {
	const mix = (patch: Partial<SoundFrame>) => levels({ ...rest, ...patch }, 0);
	const idle = mix({});
	const pulling = mix({ load: 0.9, rpm: 1610 });
	assert.ok(pulling.idle.rate > idle.idle.rate);
	assert.equal(pulling.power.rate, pulling.idle.rate);
	assert.equal(pulling.exhaust.rate, pulling.idle.rate);
	assert.ok(pulling.exhaust.level > idle.exhaust.level);
	assert.ok(pulling.power.level > idle.power.level);
	assert.equal(pulling.road.level, 0);
	assert.ok(mix({ steerRate: 0.43 }).scrub.level > 0);
	assert.equal(mix({ steering: 0.5 }).scrub.level, 0);
	const forward = mix({ speed: 1 });
	const reverse = mix({ speed: -1, gear: "R" });
	assert.ok(
		forward.road.level > 0 && reverse.gearbox.level > forward.gearbox.level,
	);
	assert.ok(mix({ speed: 1, rain: true }).tread.level > forward.tread.level);
	assert.ok(mix({ speed: -1, longitudinal: 4.7 }).brakes.level > 0);
	assert.equal(mix({ speed: -1, longitudinal: -1 }).brakes.level, 0);
	assert.equal(mix({ wiper: 0.25 }).blade.level, 0);
	assert.ok(mix({ rain: true, wiper: 0.25 }).blade.level > 0);
	assert.equal(mix({ rain: true, wiper: 1 }).blade.level, 0);
});

test("looking right puts the engine on the left and the trailer on the right", () => {
	const looking = perspective({
		...rest,
		listener: { ...listener, rightX: 0, rightZ: 1 },
	});
	assert.ok(looking.front.pan < 0 && looking.rear.pan > 0);
	assert.ok(
		looking.exhaust.pan > 0 && looking.exhaust.cutoff < looking.front.cutoff,
	);
	const leaned = perspective({
		...rest,
		view: "lean",
		listener: { ...listener, x: -1.19, z: -1.07, rightX: -1 },
	});
	const cabin = perspective(rest);
	assert.ok(
		leaned.rear.cutoff > cabin.rear.cutoff &&
			leaned.rear.level > cabin.rear.level,
	);
	assert.ok(leaned.rear.pan < 0);
});

test("the orbit camera's height attenuates and narrows sound, and roll rotates the stereo field", () => {
	const walk = { ...rest, view: "walk" as const };
	const low = perspective(walk);
	const high = perspective({ ...walk, listener: { ...listener, y: 12 } });
	assert.ok(low.rear.level > high.rear.level);
	assert.ok(low.rear.pan > high.rear.pan && high.rear.pan > 0);
	const rolled = perspective({
		...walk,
		listener: { ...listener, rightX: 0.8, rightY: 0.6 },
	});
	assert.ok(rolled.rear.pan < 0);
	assert.equal(rolled.rear.level, low.rear.level);
});

test("engine tracks the wheelbase and the trailer stays at its own axle after uncoupling", () => {
	const rig = { x: 12, z: 7, yaw: Math.PI / 2, trailer: Math.PI / 2 };
	const dimensions = { ...standard, wheelbase: 4, drawbar: 4 };
	const walk = {
		...rest,
		view: "walk" as const,
		pose: rig,
		dimensions,
		parked: axle(rig, dimensions),
		listener: { ...listener, x: 16, z: 10 },
	};
	const moving = perspective(walk);
	assert.equal(moving.front.pan, 0);
	assert.ok(moving.rear.pan < 0 && moving.dash.pan < 0);
	const detached = {
		...walk,
		attached: false,
		parked: { x: 14, z: 20, yaw: Math.PI / 2 },
	};
	const stopped = perspective(detached);
	assert.equal(stopped.rear.pan, 0);
	const away = perspective({ ...detached, pose: { ...rig, x: 20 } });
	assert.ok(away.front.pan > 0);
	assert.deepEqual(away.rear, stopped.rear);
});

function sequence() {
	const events = new SoundEvents();
	let f = rest;
	return (patch: Partial<SoundFrame>, now = 0) => {
		const clips: string[] = [];
		f = { ...f, ...patch };
		events.step(f, now, (id, location) => clips.push(`${id} ${location}`));
		return clips;
	};
}

test("cabin clicks, gear changes and impacts fire once at their visible transitions", () => {
	const tick = sequence();
	assert.deepEqual(tick({ gear: "R", speed: -0.6 }), []);
	assert.deepEqual(tick({ signal: 2 }), ["relayOn dash"]);
	assert.deepEqual(tick({ signal: 2 }), []);
	assert.deepEqual(tick({ signal: 0 }), ["relayOff dash"]);
	assert.deepEqual(tick({ impact: true, speed: 0 }), ["thump rear"]);
	assert.deepEqual(tick({ impact: true }), []);
	assert.deepEqual(tick({ impact: false, gear: "D", speed: 0.8 }), [
		"selector dash",
	]);
	assert.deepEqual(tick({ brake: true }), ["pedal dash"]);
	assert.deepEqual(tick({ speed: 0 }), ["stop front"]);
	assert.deepEqual(tick({ speed: 0 }), []);
	assert.deepEqual(tick({ rain: true, wiper: 0.4 }), []);
	assert.deepEqual(tick({ wiper: 0.52 }), ["wiper dash"]);
	assert.deepEqual(tick({ wiper: 0.9 }), []);
	assert.deepEqual(tick({ wiper: 1 }), ["wiper dash"]);
	assert.deepEqual(tick({ wiper: 1 }), []);
});

test("hitch sound responds to coupling, overrun and roughness without rattling at rest", () => {
	const tick = sequence();
	tick({ attached: false });
	assert.deepEqual(tick({ speed: -1, hitchForce: -1400, roughness: 0.9 }), []);
	assert.deepEqual(tick({ procedureStep: 1, speed: 0, hitchForce: 0 }), [
		"rattle rear",
	]);
	assert.deepEqual(tick({ procedureStep: 2, attached: true }), ["link rear"]);
	assert.deepEqual(tick({ procedureStep: 2 }, 1), []);
	assert.deepEqual(tick({ speed: 0.5, hitchForce: 1300, roughness: 0.1 }, 2), [
		"hitch rear",
	]);
	assert.deepEqual(tick({ hitchForce: 1100 }, 2.1), []);
	assert.deepEqual(tick({ hitchForce: -2400 }, 3), ["hitch rear"]);
	assert.deepEqual(tick({ roughness: 0.7 }, 4), ["rattle rear"]);
	assert.deepEqual(tick({ roughness: 0.9 }, 4.06), []);
	assert.deepEqual(tick({ speed: 0 }, 5), []);
});

test("on the open road the tyres and the wind drown the engine, and nothing overloads the speakers", () => {
	const clips = recordings();
	const rms = (pcm: Float32Array) =>
		Math.sqrt(pcm.reduce((sum, x) => sum + x * x, 0) / pcm.length);
	const own = { passing: clips.tread, ...clips };
	const loudness = (kmh: number, patch: Partial<SoundFrame> = {}) => {
		const frame = {
			...rest,
			rpm: kmh ? 1900 : 820,
			speed: kmh / 3.6,
			...patch,
		};
		const mix = levels(frame, 0.4);
		mix.passing.level *= perspective(frame).traffic.level;
		const part = (names: (keyof typeof mix)[]) =>
			Math.hypot(...names.map((name) => mix[name].level * rms(own[name][0])));
		return {
			engine: part(["idle", "power", "exhaust"]),
			road: part(["road", "tread"]),
			wind: part(["air"]),
			all: part(Object.keys(mix) as (keyof typeof mix)[]),
		};
	};
	let last = 0;
	for (const kmh of [0, 10, 30, 50, 80, 100, 130]) {
		const { all } = loudness(kmh);
		assert.ok(all > last, `${kmh} km/h is louder than less`);
		last = all;
	}
	const town = loudness(30),
		motorway = loudness(100);
	assert.ok(town.engine > town.wind);
	assert.ok(motorway.road > motorway.engine * 0.8);
	assert.ok(motorway.wind > town.wind * 4);
	// Everything at once stays below the point where the output is bent.
	const storm = loudness(100, {
		load: 1,
		rpm: 4000,
		rain: true,
		roughness: 1,
		buffet: 900,
		other: { x: -4, z: -2, speed: 25, closing: 20, heavy: true },
	});
	assert.ok(storm.all < 0.36, `${storm.all}`);
});

test("traffic passes from ahead to behind, sinks in pitch and a lorry is louder than a car", () => {
	const drive = { ...rest, speed: 22 };
	const heard = (z: number, heavy = false): SoundFrame => ({
		...drive,
		other: { x: -4, z, speed: 22, closing: z < 0 ? 44 : -44, heavy },
	});
	assert.equal(levels(drive, 0).passing.level, 0);
	const coming = heard(-60),
		beside = heard(-1),
		gone = heard(60);
	assert.ok(levels(coming, 0).passing.rate > levels(gone, 0).passing.rate);
	assert.ok(
		perspective(beside).traffic.level > 5 * perspective(coming).traffic.level,
	);
	assert.ok(perspective(beside).traffic.pan < -0.3);
	assert.ok(
		levels(heard(-1, true), 0).passing.level > levels(beside, 0).passing.level,
	);
	// Outside there is no glass in between.
	const walk = perspective({ ...beside, view: "walk" }).traffic;
	assert.ok(walk.level > perspective(beside).traffic.level);
	assert.ok(walk.cutoff > perspective(beside).traffic.cutoff);
});

test("toggle safely leaves sound off when AudioContext is missing or throws", (t) => {
	const previous = globalThis.AudioContext;
	t.after(() => {
		globalThis.AudioContext = previous;
	});
	const engine = new Engine();
	Object.assign(globalThis, { AudioContext: undefined });
	assert.doesNotThrow(() => engine.toggle());
	assert.equal(engine.enabled, false);
	Object.assign(globalThis, {
		AudioContext: class {
			constructor() {
				throw new Error("blocked");
			}
		},
	});
	assert.doesNotThrow(() => engine.toggle());
	assert.equal(engine.enabled, false);
});
