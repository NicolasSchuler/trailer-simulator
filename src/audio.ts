import {
	type Clip,
	recordedRpm,
	recordings,
	sampleRate,
} from "./audio-clips.ts";
import { t } from "./language.ts";
import {
	brakingDeceleration,
	clamp,
	type Dimensions,
	offset,
	type Point,
	type Pose,
	type Rig,
} from "./rig.ts";

export interface SoundFrame {
	rpm: number;
	load: number;
	speed: number;
	steering: number;
	steerRate: number;
	longitudinal: number;
	lateral: number;
	roughness: number;
	hitchForce: number;
	gear: string;
	signal: number;
	brake: boolean;
	attached: boolean;
	impact: boolean;
	rain: boolean;
	// Progress through the moving part of a complete out-and-back stroke.
	// 1 denotes blades parked between sweeps.
	wiper: number;
	view: "driver" | "lean" | "walk" | "outside";
	listener: {
		x: number;
		y: number;
		z: number;
		rightX: number;
		rightY: number;
		rightZ: number;
	};
	pose: Rig;
	dimensions: Dimensions;
	parked: Pose;
	procedureStep?: number;
	volume?: number;
	buffet?: number; // side force of gusts and passing lorries, N
	other?: Heard; // the vehicle that is loudest right now
}
// Another vehicle on the road, and how fast it comes closer.
export interface Heard extends Point {
	speed: number;
	closing: number;
	heavy: boolean;
}

const unit = (n: number) => clamp(n, 0, 1);
type Location = "front" | "dash" | "rear" | "exhaust" | "traffic";

type IdleRecording = { name: string; rpm: number; buffer: AudioBuffer };

// The engine is one spatial source. Take the stronger channel to avoid
// cancelling low frequencies in stereo recordings made with spaced mics.
export function idleLoop(channels: Float32Array[], rpm: number) {
	if (channels.length < 1 || channels.length > 2)
		throw new Error(t("Choose a mono or stereo engine recording."));
	const length = Math.min(channels[0].length, 8 * sampleRate);
	if (length < sampleRate)
		throw new Error(t("Choose at least one second of steady engine idle."));
	const overlap = 0.08 * sampleRate;
	// Match whole four-stroke cycles where possible. Blend the spare tail
	// over the head so ordinary RPM drift cannot create a click at the seam.
	const cycle = (120 * sampleRate) / rpm;
	const n = Math.round(Math.floor((length - overlap) / cycle) * cycle);
	let best = 0;
	const loop = new Float32Array(n);
	for (const channel of channels) {
		const samples = channel.subarray(0, n + overlap);
		const mean = samples.reduce((s, x) => s + x, 0) / samples.length;
		const rms = Math.sqrt(
			samples.reduce((s, x) => s + (x - mean) ** 2, 0) / samples.length,
		);
		if (!Number.isFinite(rms) || rms <= best) continue;
		best = rms;
		for (let i = 0; i < n; i++) loop[i] = samples[i] - mean;
		for (let i = 0; i < overlap; i++) {
			const t = i / (overlap - 1);
			const blend = t * t * (3 - 2 * t);
			loop[i] = samples[n + i] - mean + blend * (samples[i] - samples[n + i]);
		}
	}
	if (best < 0.0001)
		throw new Error(t("Recording too quiet. Choose a clip with audible idle."));
	// Match generated idle RMS, retaining headroom for sharp peaks.
	const peak = loop.reduce((p, x) => Math.max(p, Math.abs(x)), 0);
	const gain = Math.min(0.213 / best, 0.94 / peak);
	for (let i = 0; i < n; i++) loop[i] *= gain;
	return loop;
}

export function idleRate(rpm: number, reference: number) {
	return clamp(rpm, 0.55 * recordedRpm, 5.2 * recordedRpm) / reference;
}

// Project world-space sources onto the rendered camera's right axis.
export function perspective(f: SoundFrame) {
	const { listener, pose, dimensions, parked, other = pose } = f;
	const driver = f.view === "driver";
	// Parts of the own car keep their level for the driver. Everything else
	// fades with distance.
	function point(
		source: Point,
		height: number,
		level: number,
		cutoff: number,
		own = true,
	) {
		const dx = source.x - listener.x,
			dy = height - listener.y,
			dz = source.z - listener.z;
		const distance = Math.max(0.01, Math.hypot(dx, dy, dz));
		const pan =
			(0.82 *
				(dx * listener.rightX + dy * listener.rightY + dz * listener.rightZ)) /
			distance;
		return {
			pan,
			level:
				driver && own
					? level
					: (driver ? level : 1) * Math.min(1.35, 3.8 / (distance + 0.6)),
			cutoff: driver ? cutoff : 7400,
		};
	}
	return {
		front: point(offset(pose, 0, -dimensions.wheelbase), 0.68, 0.86, 1850),
		exhaust: point(
			offset(pose, -0.46, dimensions.overhang - 0.21),
			0.27,
			0.32,
			490,
		),
		rear: point(offset(parked, 0, -dimensions.drawbar / 2), 0.47, 0.47, 1200),
		dash: point(offset(pose, -0.3, -0.7 * dimensions.wheelbase), 0.96, 1, 5800),
		traffic: point(other, 0.6, 0.8, 2600, false),
	};
}

// The engine, rubber and road textures run on the audio thread. Frame data
// controls their envelopes without restarting a loop at each throttle change.
export function levels(f: SoundFrame, time: number) {
	const speed = Math.abs(f.speed);
	const moving = unit(speed / 0.32);
	const load = unit(f.load);
	const revs = idleRate(f.rpm, recordedRpm);
	const outside = f.view !== "driver";
	const roll = unit(speed / 2.36);
	// Beyond manoeuvring speed the tyres and then the wind drown the engine.
	const pace = unit(speed / 36);
	const wind = pace ** 2;
	const scrub = unit(
		Math.abs(f.steerRate) * 1.5 * (1 - unit(speed / 8)) +
			moving *
				(1 - 0.6 * pace) *
				(0.39 * Math.abs(f.steering) + 0.26 * Math.abs(f.lateral)),
	);
	const gust =
		1 +
		(1 - 0.7 * pace) *
			(0.2 * Math.sin(time * 1.1) + 0.12 * Math.sin(time * 2.7 + 1.2));
	const buffet = unit(Math.abs(f.buffet ?? 0) / 900);
	const { other } = f;
	const wiping =
		f.rain && f.wiper > 0 && f.wiper < 1
			? Math.abs(Math.sin(f.wiper * 2 * Math.PI))
			: 0;
	const brake = unit(
		(-f.longitudinal * Math.sign(f.speed)) / brakingDeceleration,
	);
	const active = f.rpm > 0;
	return {
		idle: { level: active ? 0.215 + 0.043 * load : 0, rate: revs },
		power: { level: active ? 0.24 * load ** 0.72 : 0, rate: revs },
		exhaust: { level: active ? 0.082 + 0.12 * load : 0, rate: revs },
		gearbox: {
			level: f.gear === "R" ? 0.015 * moving * (0.42 + load) : 0,
			rate: 0.18 + 0.97 * speed,
		},
		road: {
			level:
				moving *
				(0.024 + 0.037 * roll + 0.055 * unit(f.roughness) + 0.31 * pace),
			rate: 0.56 + 0.69 * roll + 0.55 * pace,
		},
		tread: {
			level: moving * (0.008 + 0.04 * roll + 0.23 * pace) * (f.rain ? 1.65 : 1),
			rate: 0.6 + 0.57 * roll + 0.6 * pace,
		},
		scrub: { level: 0.091 * scrub, rate: 0.62 + 0.32 * scrub + 0.22 * roll },
		brakes: { level: 0.112 * moving * brake, rate: 0.5 + 0.58 * moving },
		air: {
			level:
				gust *
					(outside
						? 0.046 + 0.022 * roll + 0.07 * pace
						: 0.009 + 0.004 * roll + 0.3 * wind) +
				0.13 * buffet,
			rate: 0.72 + 0.17 * roll + 0.45 * pace + 0.2 * buffet,
		},
		// Oncoming traffic sounds higher until it has passed.
		passing: other
			? {
					level: (other.heavy ? 1.5 : 0.95) * unit(other.speed / 30),
					rate:
						(other.heavy ? 0.72 : 1.05) *
						(0.7 + 0.3 * unit(other.speed / 30)) *
						(1 + other.closing / 343),
				}
			: { level: 0, rate: 1 },
		shower: { level: f.rain ? (outside ? 0.166 : 0.083) : 0, rate: 1 },
		blade: { level: 0.064 * wiping, rate: 0.52 + 0.6 * wiping },
	};
}

type Loop = keyof ReturnType<typeof levels>;
type Hit = Exclude<Clip, Loop>;
type Play = (
	clip: Hit,
	location: Location,
	level: number,
	rate?: number,
) => void;

// Detect edges before scheduling short, self-terminating buffer sources.
// Hitch tension is positive, overrun compression negative. Crossing slack
// without appreciable load must stay quiet, even with noisy measurements.
export class SoundEvents {
	private last?: SoundFrame;
	private tension = 0;
	private nextHitch = 0;
	private nextRattle = 0;
	step(f: SoundFrame, now: number, play: Play) {
		const prev = this.last;
		this.last = f;
		const tension = Math.abs(f.hitchForce) > 420 ? Math.sign(f.hitchForce) : 0;
		if (!prev) {
			this.tension = tension;
			return;
		}
		if (prev.signal !== f.signal)
			play(f.signal ? "relayOn" : "relayOff", "dash", 0.185);
		if (f.gear !== prev.gear)
			play("selector", "dash", 0.27, f.gear === "R" ? 0.89 : 1.04);
		if (f.brake !== prev.brake) play("pedal", "dash", 0.12, f.brake ? 1 : 1.18);
		if (f.impact && !prev.impact)
			play("thump", prev.speed < 0 ? "rear" : "front", 0.53);
		else if (f.speed === 0 && prev.speed !== 0 && f.brake)
			play("stop", "front", 0.125);
		if (prev.rain && f.rain && prev.wiper < f.wiper) {
			if (prev.wiper < 0.5 && f.wiper >= 0.5) play("wiper", "dash", 0.095, 1.4);
			if (f.wiper === 1) play("wiper", "dash", 0.145);
		}
		if (f.attached !== prev.attached) {
			play("link", "rear", 0.42, f.attached ? 1 : 0.87);
			this.tension = tension;
			this.nextHitch = now + 0.24;
		} else if ((f.procedureStep ?? 0) > (prev.procedureStep ?? 0)) {
			play("rattle", "rear", 0.21, 0.83 + ((f.procedureStep ?? 0) % 4) * 0.095);
		}
		if (!f.attached) return;
		if (tension && tension !== this.tension) {
			if (now >= this.nextHitch) {
				play(
					"hitch",
					"rear",
					0.2 + 0.21 * unit(Math.abs(f.hitchForce) / 3500),
					tension > 0 ? 1.12 : 0.86,
				);
				this.nextHitch = now + 0.31;
			}
			this.tension = tension;
		}
		if (
			Math.abs(f.speed) > 0.26 &&
			f.roughness > 0.4 &&
			now >= this.nextRattle
		) {
			play(
				"rattle",
				"rear",
				0.1 + 0.15 * f.roughness,
				0.91 + 0.14 * Math.sin(now * 7),
			);
			this.nextRattle = now + 0.54 + 0.4 * (1 + Math.sin(now * 3.1));
		}
	}
}

function ramp(param: AudioParam, target: number, now: number, seconds = 0.042) {
	param.setTargetAtTime(target, now, seconds);
}

function spatialBus(ctx: AudioContext, output: AudioNode) {
	const filter = ctx.createBiquadFilter();
	filter.type = "lowpass";
	filter.Q.value = -3;
	const gain = ctx.createGain();
	const panner = ctx.createStereoPanner();
	filter.connect(gain).connect(panner).connect(output);
	return {
		input: filter,
		move(position: ReturnType<typeof perspective>["front"], now: number) {
			ramp(filter.frequency, position.cutoff, now, 0.095);
			ramp(gain.gain, position.level, now, 0.072);
			ramp(panner.pan, position.pan, now, 0.065);
		},
	};
}

function mixer(ctx: AudioContext) {
	const volume = ctx.createGain();
	volume.gain.value = 0;
	volume.connect(ctx.destination);
	// Combustion pulses have a small DC component that grows with load.
	// Remove it below the idle firing frequency before feeding the speakers.
	const rumbleFilter = ctx.createBiquadFilter();
	rumbleFilter.type = "highpass";
	rumbleFilter.frequency.value = 20;
	rumbleFilter.Q.value = -1;
	const output = ctx.createWaveShaper();
	output.curve = Float32Array.from({ length: 2049 }, (_, i) =>
		Math.tanh(i / 1024 - 1),
	);
	output.connect(rumbleFilter).connect(volume);
	// Early side-glass reflections are shorter on the driver's side.
	// Keep the direct sound intact and fade the reflections outdoors.
	const vehicle = ctx.createGain();
	vehicle.connect(output);
	const reflected = ctx.createGain();
	reflected.gain.value = 0;
	vehicle.connect(reflected);
	for (const [seconds, pan] of [
		[0.0032, -0.75],
		[0.0075, 0.75],
	]) {
		const delay = ctx.createDelay(0.01);
		delay.delayTime.value = seconds;
		const side = ctx.createStereoPanner();
		side.pan.value = pan;
		reflected.connect(delay).connect(side).connect(output);
	}
	const buses = {
		front: spatialBus(ctx, vehicle),
		exhaust: spatialBus(ctx, vehicle),
		rear: spatialBus(ctx, vehicle),
		dash: spatialBus(ctx, vehicle),
		traffic: spatialBus(ctx, vehicle),
	};
	const buffers = new Map<Clip, AudioBuffer>();
	for (const [id, channels] of Object.entries(recordings())) {
		const buffer = ctx.createBuffer(
			channels.length,
			channels[0].length,
			sampleRate,
		);
		for (const [i, pcm] of channels.entries())
			buffer.getChannelData(i).set(pcm);
		buffers.set(id as Clip, buffer);
	}
	function voice(clip: Clip, location?: Location, buffer = buffers.get(clip)) {
		const source = ctx.createBufferSource();
		source.buffer = buffer ?? null;
		const gain = ctx.createGain();
		gain.gain.value = 0;
		source.connect(gain).connect(location ? buses[location].input : output);
		return { source, gain };
	}
	const start = ctx.currentTime + 0.015;
	function continuous(loop: Loop, location?: Location, clip = loop as Clip) {
		const { source, gain } = voice(clip, location);
		source.loop = true;
		source.start(start);
		return (mix: ReturnType<typeof levels>, now: number) => {
			ramp(gain.gain, mix[loop].level, now, loop === "scrub" ? 0.022 : 0.05);
			ramp(source.playbackRate, mix[loop].rate, now, 0.034);
		};
	}
	const loops = [
		continuous("idle", "front"),
		continuous("power", "front"),
		continuous("exhaust", "exhaust"),
		continuous("gearbox", "front"),
		continuous("road", "front"),
		continuous("tread", "front"),
		continuous("scrub", "front"),
		continuous("brakes", "front"),
		continuous("blade", "dash"),
		continuous("passing", "traffic", "tread"),
		continuous("air"),
		continuous("shower"),
	];
	let events = new SoundEvents();
	let localIdle: (ReturnType<typeof voice> & { rpm: number }) | undefined;
	const active = new Set<AudioBufferSourceNode>();
	const play: Play = (clip, location, level, rate = 1) => {
		const { source, gain } = voice(clip, location);
		gain.gain.value = level;
		source.playbackRate.value = rate;
		active.add(source);
		source.onended = () => {
			active.delete(source);
			source.disconnect();
			gain.disconnect();
		};
		source.start();
	};
	let faded = false;
	return {
		useRecording(recording?: IdleRecording) {
			const previous = localIdle;
			if (recording) {
				const node = voice("idle", "front", recording.buffer);
				node.source.loop = true;
				node.source.start();
				localIdle = { ...node, rpm: recording.rpm };
			} else localIdle = undefined;
			if (previous) {
				const { source, gain } = previous;
				ramp(gain.gain, 0, ctx.currentTime, 0.012);
				source.onended = () => {
					source.disconnect();
					gain.disconnect();
				};
				source.stop(ctx.currentTime + 0.08);
			}
		},
		fade(result: boolean) {
			if (faded || ctx.state === "suspended") return;
			faded = true;
			const now = ctx.currentTime;
			// Give the last contact or coupling sound room to decay on the results screen.
			ramp(volume.gain, 0, now, result ? 0.095 : 0.012);
			for (const source of active) source.stop(now + (result ? 0.45 : 0.07));
			active.clear();
			events = new SoundEvents();
		},
		update(frame: SoundFrame) {
			faded = false;
			const now = ctx.currentTime;
			ramp(volume.gain, unit(frame.volume ?? 0.8), now, 0.035);
			ramp(reflected.gain, frame.view === "driver" ? 0.092 : 0, now, 0.08);
			const mix = levels(frame, now);
			if (localIdle) {
				ramp(localIdle.gain.gain, mix.idle.level, now, 0.05);
				ramp(
					localIdle.source.playbackRate,
					idleRate(frame.rpm, localIdle.rpm),
					now,
					0.034,
				);
				// Keep the generated idle in phase with power and exhaust for reset.
				mix.idle.level = 0;
			}
			for (const set of loops) set(mix, now);
			const positions = perspective(frame);
			for (const id of ["front", "exhaust", "dash", "rear", "traffic"] as const)
				buses[id].move(positions[id], now);
			events.step(frame, now, play);
		},
	};
}

export class Engine {
	private context?: AudioContext;
	private scene?: ReturnType<typeof mixer>;
	private sleep?: ReturnType<typeof setTimeout>;
	private recording?: IdleRecording;
	private selection = 0;
	enabled = false;
	get recordingName() {
		return this.recording?.name ?? "";
	}
	async useRecording(file: File | null, rpm: number): Promise<void> {
		const selection = ++this.selection;
		if (!file) {
			this.scene?.useRecording();
			this.recording = undefined;
			return;
		}
		if (!Number.isFinite(rpm) || rpm < 500 || rpm > 1500)
			throw new Error(t("Enter the recorded idle speed from 500 to 1500 RPM."));
		if (!file.size || file.size > 12 * 1024 * 1024)
			throw new Error(t("Choose a non-empty recording up to 12 MiB."));
		let decoder: OfflineAudioContext;
		let decoded: AudioBuffer;
		try {
			const bytes = await file.arrayBuffer();
			if (selection !== this.selection) return;
			decoder = new OfflineAudioContext(1, 1, sampleRate);
			decoded = await decoder.decodeAudioData(bytes);
		} catch {
			if (selection !== this.selection) return;
			throw new Error(
				t("Could not read the recording. Try a short WAV or MP3 file."),
			);
		}
		if (selection !== this.selection) return;
		const pcm = idleLoop(
			Array.from({ length: decoded.numberOfChannels }, (_, i) =>
				decoded.getChannelData(i),
			),
			rpm,
		);
		const buffer = decoder.createBuffer(1, pcm.length, sampleRate);
		buffer.getChannelData(0).set(pcm);
		const recording = { name: file.name, rpm, buffer };
		this.scene?.useRecording(recording);
		this.recording = recording;
	}
	toggle() {
		if (!this.context) {
			if (typeof AudioContext === "undefined") return;
			try {
				this.context = new AudioContext();
				this.scene = mixer(this.context);
				this.scene.useRecording(this.recording);
			} catch {
				this.context = undefined;
				this.scene = undefined;
				return;
			}
		}
		this.enabled = !this.enabled;
		if (this.enabled) {
			clearTimeout(this.sleep);
			void this.context.resume().catch(() => {
				this.enabled = false;
			});
		} else {
			this.pause();
			this.sleep = setTimeout(() => {
				if (!this.enabled) void this.context?.suspend().catch(() => {});
			}, 170);
		}
	}
	pause(result = false) {
		this.scene?.fade(result);
	}
	reset() {
		this.pause();
	}
	update(frame: SoundFrame) {
		if (this.enabled) this.scene?.update(frame);
	}
}
