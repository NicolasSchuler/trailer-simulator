// Short, locally generated PCM buffers. The audio thread interpolates them at
// the device rate. Nothing depends on rendering speed or a network connection.
export const sampleRate = 24000;
const tau = Math.PI * 2;
const seconds = (s: number) => new Float32Array(Math.round(s * sampleRate));

function noise(seed: number) {
	return () => {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
		return seed / 2147483648 - 1;
	};
}

function normalize(data: Float32Array) {
	let peak = 0;
	for (const x of data) peak = Math.max(peak, Math.abs(x));
	for (let i = 0; i < data.length; i++) data[i] /= peak || 1;
	return data;
}

// Excite two different structural modes with a short, noisy mechanical strike.
// Wrap the decay of late strikes through the start of a cyclic recording.
function strike(
	data: Float32Array,
	rand: () => number,
	at: number,
	strength: number,
	frequency: number,
	decay: number,
	edge: number,
) {
	const start = Math.round(at * sampleRate);
	const count = Math.ceil(7 * decay * sampleRate);
	const fundamental = (tau * frequency) / sampleRate;
	const fall = Math.exp(-1 / (sampleRate * decay));
	let envelope = strength;
	let attack = 0;
	for (let i = 0; i < count; i++) {
		const phase = fundamental * i;
		const body = Math.sin(phase) + 0.4 * Math.sin(phase * 2.39);
		const hit = Math.exp(-i / (sampleRate * Math.min(decay, 0.003)));
		data[(start + i) % data.length] +=
			envelope * attack * (body + edge * hit * rand());
		envelope *= fall;
		attack += (1 - attack) * 0.15;
	}
}

export const recordedRpm = 900;
// A four-cylinder four-stroke engine fires twice per revolution. Thirty
// complete cycles let each cylinder have its own timing and combustion sound.
// All three voices share crank phase. The silencer resonates lower and
// slightly later than combustion, from a separate source at the rear.
function engine(voice: "idle" | "power" | "exhaust") {
	const data = seconds(4);
	const timing = noise(1343);
	const rand = noise(voice === "exhaust" ? 415 : voice === "power" ? 985 : 637);
	const cylinder = [1, 0.89, 1.04, 0.94];
	for (let i = 0; i < 120; i++) {
		const time =
			(i * 30) / recordedRpm +
			0.0007 * Math.sin((tau * i) / 15) +
			timing() * 0.00048;
		const level = cylinder[i % 4] * (1 + 0.12 * timing());
		const jitter = 1 + timing() * 0.048;
		if (voice === "exhaust") {
			strike(data, rand, time + 0.017, level, 63 * jitter, 0.018, 0.3);
			strike(data, rand, time + 0.021, level * 0.36, 118 * jitter, 0.011, 0.9);
		} else if (voice === "power") {
			strike(data, rand, time + 0.003, level, 76 * jitter, 0.013, 1.1);
			strike(data, rand, time + 0.008, level * 0.52, 173 * jitter, 0.009, 1.8);
		} else {
			strike(data, rand, time + 0.001, level, 108 * jitter, 0.012, 0.49);
			strike(data, rand, time + 0.007, level * 0.4, 248 * jitter, 0.005, 1);
			// Valve gear closes between the larger cylinder pulses.
			strike(data, rand, time + 0.024, level * 0.14, 605 * jitter, 0.002, 2.1);
		}
	}
	return normalize(data);
}

// Difference of two low passes, with a second low pass to tame the top end.
function texture(seed: number, low: number, high: number, duration = 3.7) {
	const rand = noise(seed);
	const data = seconds(duration);
	const a = 1 - Math.exp((-tau * low) / sampleRate);
	const b = 1 - Math.exp((-tau * high) / sampleRate);
	let bottom = 0,
		top = 0,
		filtered = 0;
	for (let i = 0; i < data.length; i++) {
		const x = rand();
		bottom += a * (x - bottom);
		top += b * (x - top);
		filtered += b * (top - bottom - filtered);
		data[i] = filtered;
	}
	// Crossfade a short overlap to avoid a regular seam, even at low speeds.
	const join = sampleRate / 100;
	const n = data.length - join;
	for (let i = 0; i < join; i++)
		data[i] = data[n + i] + ((data[i] - data[n + i]) * i) / join;
	return normalize(data.subarray(0, n));
}

function rain(seed: number) {
	const data = texture(seed, 480, 4550, 5.1);
	// A soft bed of distant rain under distinct drops striking the roof.
	for (let i = 0; i < data.length; i++) data[i] *= 0.48;
	const rand = noise(seed + 12);
	for (let i = 0; i < 440; i++) {
		const t = ((rand() + 1) * data.length) / (2 * sampleRate);
		const pitch = 960 + 720 * rand();
		strike(
			data,
			rand,
			t,
			0.12 + 0.72 * rand() ** 4,
			pitch,
			0.0029 + 0.0016 * rand(),
			1.7,
		);
	}
	return normalize(data);
}

function transmission() {
	const data = seconds(1);
	for (let i = 0; i < data.length; i++) {
		const t = (tau * i) / sampleRate;
		const phase = t * 237 + 0.24 * Math.sin(t * 7);
		data[i] =
			(Math.sin(phase) + 0.19 * Math.sin(2 * phase)) *
			(0.78 + 0.18 * Math.sin(t * 11));
	}
	return normalize(data);
}

function knock(frequency: number, decay: number, edge: number, second = 0) {
	const data = seconds(0.01 + 7 * decay + second);
	const rand = noise(frequency);
	strike(data, rand, 0, 1, frequency, decay, edge);
	if (second)
		strike(data, rand, second, 0.58, frequency * 1.41, decay * 0.62, edge);
	return normalize(data);
}

export function recordings() {
	return {
		idle: [engine("idle")],
		power: [engine("power")],
		exhaust: [engine("exhaust")],
		gearbox: [transmission()],
		road: [texture(557, 40, 265)],
		tread: [texture(896, 320, 1740)],
		scrub: [texture(286, 170, 690)],
		brakes: [texture(501, 82, 320)],
		air: [texture(55, 58, 1620, 5), texture(652, 58, 1620, 5)],
		shower: [rain(1273), rain(810)],
		blade: [texture(194, 145, 1060)],
		relayOn: [knock(965, 0.005, 1.35, 0.009)],
		relayOff: [knock(639, 0.006, 1.1, 0.006)],
		selector: [knock(211, 0.012, 1.1, 0.056)],
		pedal: [knock(151, 0.013, 1.15, 0.015)],
		stop: [knock(95, 0.029, 0.6)],
		wiper: [knock(147, 0.015, 0.5)],
		link: [knock(236, 0.023, 1.6, 0.072)],
		hitch: [knock(131, 0.024, 0.68, 0.034)],
		rattle: [knock(493, 0.018, 1.3, 0.038)],
		thump: [knock(76, 0.043, 0.78, 0.064)],
	};
}

export type Clip = keyof ReturnType<typeof recordings>;
