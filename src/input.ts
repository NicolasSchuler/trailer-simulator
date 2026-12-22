import type { Action } from "./actions.ts";
import type { Hands } from "./control-words.ts";
import type { Gear } from "./drivetrain.ts";
import {
	anywhere,
	followPointer,
	headTilt,
	headTurn,
	type PointerView,
} from "./gestures.ts";
import { Hardware } from "./hardware.ts";
import type { ControlMethod } from "./recording.ts";
import { clamp, dt, lock, rad, steeringRatio, towards } from "./rig.ts";
import type { Command } from "./session.ts";
import { clutchTravel, steeringAngle, type Wheel } from "./wheel.ts";
import { gamepadButtons } from "./wheel-profiles.ts";

// Keep short taps during slow frames but never replay a long gap as driving.
export const frameSeconds = (now: number, previous: number) =>
	clamp((now - previous) / 1000, 0, 0.25);

// A real and the simulated wheel agree when they are this close.
const agreement = (8 * rad) / steeringRatio;
const catchUpRate = 36 * rad; // of the front wheels, per second
const strolling = 0.9; // rad/s round the rig, and the share of the way to it
// Mirrors and side windows are looked at while their key is down. A quick tap
// is a glance, which lasts as long as one does in a car.
const glancing = ["KeyQ", "KeyE", "KeyX", "KeyB"];
const tap = 350; // ms
const glance = 1200; // ms

const axis = (n = 0) =>
	Math.abs(n) <= 0.115 ? 0 : (Math.sign(n) * (Math.abs(n) - 0.115)) / 0.885;
// Sticks, triggers and buttons of a standard gamepad. Pass the held actions
// when the buttons are assigned differently or belong to a wheel.
export function controller(
	pad?: {
		axes: readonly number[];
		buttons: readonly { value: number }[];
	},
	held?: ReadonlySet<Action>,
) {
	const get = (i: number) => pad?.buttons[i]?.value ?? 0;
	const on = (action: Action) => {
		if (held) return held.has(action);
		const press = gamepadButtons[action];
		return !!press && "button" in press && get(press.button) > 0.5;
	};
	return {
		active: !!pad,
		steer: axis(pad?.axes[0]),
		look: axis(pad?.axes[2]),
		pitch: axis(pad?.axes[3]),
		pedal: get(7) - get(6),
		brake: on("brake"),
		slow: on("creep"),
		focus: Number(on("mirrorRight")) - Number(on("mirrorLeft")),
		pause: on("pause"),
		lean: on("lean"),
	};
}
type Pad = ReturnType<typeof controller>;

// What a finger or the mouse steers with: the wheel in the picture, or the bar
// below it.
type Grip = "rim" | "bar" | "stick";

export class Input implements PointerView {
	readonly hardware = new Hardware();
	keys = new Set<string>();
	// A tap may start and finish within the same render frame. Replay key
	// transitions against the physics clock while views and buttons stay live.
	private driveKeys = new Set<string>();
	private events: { key: string; pressed: boolean; time: number }[] = [];
	private cancelGesture: () => void;
	wheelPoint: (x: number, y: number) => { x: number; y: number } | null = () =>
		null;
	getSteering = () => 0;
	canSteerFromView = () => true;
	leastDistance = () => 0;
	orbit = false;
	azimuth = -1.05;
	elevation = 0.29;
	zoom = 8.1;
	reach = anywhere;
	yaw = 0;
	pitch = 0;
	focus = 0;
	pointerTarget?: number;
	private grip: Grip = "rim";

	private pressed = 0; // when the last of those keys went down
	private tapped?: { key: string; until: number };

	pad = controller();
	gear?: Gear;
	// Assisted has no gears. The lever only chooses which way the throttle
	// pedal of a wheel drives.
	direction: 1 | -1 = 1;
	method: ControlMethod = "keyboard"; // what the driver used last
	// The driver has used anything since the last release. A real wheel reports
	// its position all the time, so a command alone does not say that.
	touched = false;
	// One thumb cannot hold two pedals. So a finger switches creep on, and it
	// stays on until the next tap or a new start, also behind a window.
	creeping = false;
	waitForNeutral = true;
	private lastUsed = this.pad; // readings when that was decided
	private brakeAxis = 0;
	private clutchAxis?: number;
	private heldBrake = false;
	private stick = false; // a stick or wheel is steering
	private stickReady = true; // and this one may take over
	private parked = 0; // where the wheel was when keys or mouse took over
	private moved = true; // the driver has turned it since
	private gap = 0; // between the real and the simulated wheel
	private centred = false; // took over from the centre, not where they agree
	private catchUp = 0;

	constructor(scene: HTMLCanvasElement, changed: () => void) {
		this.cancelGesture = followPointer(scene, this, changed);
	}
	get device() {
		return this.hardware.device;
	}
	get deviceName() {
		return this.hardware.name;
	}
	get wheel() {
		return this.hardware.wheel;
	}
	// Fixes the mapping of one port instead of recognising the device.
	set wheel(wheel: Wheel | undefined) {
		this.hardware.pin(wheel);
	}
	// What the driver has in their hands, by the control they used last.
	get hands(): Hands {
		if (document.body.classList.contains("touch")) return "touch";
		if (this.method === "wheel") return "wheel";
		return this.method === "gamepad" ? "pad" : "keys";
	}
	// Gear chosen with an H-pattern shifter, if the wheel in use has one.
	get shifter() {
		return this.hardware.shifter;
	}
	// Buttons pressed on a wheel or gamepad since the last call.
	takeActions() {
		return this.hardware.take();
	}
	held(action: Action) {
		return this.hardware.held.has(action);
	}
	private use(method: ControlMethod) {
		this.method = method;
		this.touched = true;
		this.lastUsed = this.pad;
	}
	setKey(key: string, pressed: boolean, time: number) {
		if (this.keys.has(key) === pressed) return;
		if (pressed) this.keys.add(key);
		else this.keys.delete(key);
		this.events.push({ key, pressed, time });
		if (pressed) this.use("keyboard");
		if (!glancing.includes(key)) return;
		if (pressed) this.pressed = time;
		const short = !pressed && time - this.pressed < tap;
		this.tapped = short ? { key, until: time + glance } : undefined;
	}
	private looksWith(key: string) {
		const { tapped } = this;
		return (
			this.keys.has(key) ||
			(tapped?.key === key && performance.now() < tapped.until)
		);
	}
	down(key: string, alt?: string) {
		return this.keys.has(key) || (!!alt && this.keys.has(alt));
	}

	pointerCanSteer() {
		const view = this.look();
		return (
			!this.orbit &&
			!this.down("KeyZ") &&
			!this.pad.lean &&
			!view.focus &&
			Math.abs(view.yaw) < 0.32 &&
			Math.abs(view.pitch) < 0.16 &&
			this.canSteerFromView()
		);
	}
	// A rim or a bar follows the finger exactly. On the open road the bar is a
	// stick instead: its ends are the most that makes sense at this speed.
	steerTo(target: number, grip: Grip = "rim") {
		this.use("pointer");
		this.manualSteering(target);
		this.grip = grip;
	}
	private manualSteering(target?: number) {
		// A held stick must cross neutral before reclaiming control. The
		// triggers can still supply throttle while the mouse steers.
		this.stick = false;
		this.stickReady = this.centred = !this.pad.steer;
		this.parked = this.pad.steer;
		this.moved = false;
		this.pointerTarget =
			target === undefined ? undefined : clamp(target, -lock, lock);
	}
	// Car and trailer may keep the eye further away than the learner wants to be.
	// Coming closer and stepping back begin where it really is.
	get distance() {
		return Math.max(this.zoom, this.leastDistance());
	}
	walkTo(azimuth: number, elevation: number, zoom: number) {
		const { reach } = this;
		this.azimuth = clamp(azimuth, ...reach.azimuth);
		this.elevation = clamp(elevation, ...reach.elevation);
		this.zoom = clamp(zoom, ...reach.zoom);
	}
	// The right stick walks round the rig and comes closer. So do the driving
	// keys while nobody can drive. In the seat they turn the head.
	stroll(seconds: number, byKeys: boolean) {
		const { driveKeys: keys, pad, azimuth, elevation, zoom } = this;
		const pressed = (...names: string[]) =>
			Number(byKeys && names.some((name) => keys.has(name)));
		const across = pressed("KeyD", "ArrowRight") - pressed("KeyA", "ArrowLeft");
		const ahead = pressed("KeyW", "ArrowUp") - pressed("KeyS", "ArrowDown");
		const step = strolling * seconds;
		const closer = clamp(ahead - pad.pitch, -1, 1);
		if (this.orbit)
			this.walkTo(
				azimuth + step * clamp(across + pad.look, -1, 1),
				elevation,
				closer ? this.distance * Math.exp(-step * closer) : zoom,
			);
		else {
			this.yaw = clamp(this.yaw + step * across, ...headTurn);
			this.pitch = clamp(this.pitch + step * ahead, ...headTilt);
		}
	}
	centreView() {
		this.tapped = undefined;
		this.yaw = 0;
		this.pitch = 0;
		this.focus = 0;
	}
	release() {
		this.cancelGesture();
		this.events.length = 0;
		this.driveKeys.clear();
		this.keys.clear();
		this.hardware.release();
		// A wheel that was steering may go on without being moved first.
		const moved = this.stick || this.moved;
		this.manualSteering();
		this.moved = moved;
		this.gap = 0;
		this.waitForNeutral = true;
		this.heldBrake = this.pad.brake;
		this.touched = false;
		this.lastUsed = this.pad;
	}

	poll(focused = true) {
		const previous = this.device;
		this.hardware.poll(focused);
		const { device, wheel } = this;
		const next = this.readPad();
		if (
			device &&
			(device.id !== previous?.id || device.index !== previous.index)
		) {
			this.waitForNeutral = true;
			this.heldBrake = next.brake;
			this.parked = next.steer;
			this.moved = true;
			this.gap = 0;
			if (wheel) this.stickReady = false;
		}
		const steady = device && wheel ? this.agrees(next.steer) : !next.steer;
		// The brake always works, so a driver may keep a foot on its pedal.
		if (focused && steady && !next.pedal && (wheel || !next.brake))
			this.waitForNeutral = false;
		if (!next.brake) this.heldBrake = false;
		const paused = next.pause && !this.pad.pause;
		this.pad = next;
		this.noticeUse();
		return paused;
	}
	private readPad(): Pad {
		const { device, wheel, hardware } = this;
		const next = controller(wheel ? undefined : device, hardware.held);
		this.brakeAxis = 0;
		this.clutchAxis = undefined;
		if (device && wheel) {
			const { steer, accelerator, brake, clutch } = hardware.axes;
			this.brakeAxis = brake;
			this.clutchAxis = clutch === undefined ? undefined : clutchTravel(clutch);
			next.active = true;
			next.steer = steer;
			next.pedal = accelerator;
			next.brake ||= brake > 0;
		} else if (device && this.gear) {
			// In an explicit gear the left trigger is a proportional brake.
			next.pedal = device.buttons[7]?.value ?? 0;
			this.brakeAxis = device.buttons[6]?.value ?? 0;
			next.brake ||= this.brakeAxis > 0.02;
		}
		return next;
	}
	// A real wheel stays where the driver left it, so it need not return to its
	// centre after a pause. It steers again once both wheels agree or it passes
	// its centre. After keyboard or mouse steering it has to be moved first.
	private agrees(steer: number) {
		const gap = steeringAngle(steer, this.wheel) - this.getSteering();
		const met = Math.abs(gap) < agreement || gap * this.gap < 0;
		this.gap = gap;
		if (Math.abs(steer - this.parked) > 0.01) this.moved = true;
		if (!this.stickReady && this.moved && (met || !steer)) {
			this.stickReady = true;
			this.centred = !met;
		}
		return this.stickReady;
	}
	private noticeUse() {
		const { pad, lastUsed, wheel, hardware } = this;
		if (
			pad.active &&
			(hardware.used ||
				Math.abs(pad.steer - lastUsed.steer) > 0.04 ||
				Math.abs(pad.pedal - lastUsed.pedal) > 0.1 ||
				(pad.brake && !lastUsed.brake))
		)
			this.use(wheel ? "wheel" : "gamepad");
	}
	// Why the driver's wheel or throttle does nothing yet, for a hint.
	get blockedBy(): "wheel" | "throttle" | undefined {
		const { pad, wheel, parked } = this;
		if (!wheel || !pad.active) return undefined;
		const pressing = this.waitForNeutral && pad.pedal > 0.2;
		if (this.stickReady) return pressing ? "throttle" : undefined;
		return pressing || Math.abs(pad.steer - parked) > 0.1 ? "wheel" : undefined;
	}

	// The keys that were down at that moment.
	private keysAt(time: number) {
		while (this.events.length && this.events[0].time <= time) {
			const event = this.events.shift();
			if (event?.pressed) this.driveKeys.add(event.key);
			else if (event) this.driveKeys.delete(event.key);
		}
		return this.driveKeys;
	}
	command(time?: number, instructorBrake = false): Command {
		const keys = time === undefined ? this.keys : this.keysAt(time);
		const down = (key: string, alt?: string) =>
			keys.has(key) || (!!alt && keys.has(alt));
		const { pad, gear } = this;
		const wheel = this.device && this.wheel;
		// A light trigger held through the instructor pause must not replace
		// full braking. Re-arm it independently of the wheel and throttle.
		const padBrake = pad.brake && !(instructorBrake && this.heldBrake);
		const turn =
			Number(down("KeyD", "ArrowRight")) - Number(down("KeyA", "ArrowLeft"));
		const back = down("KeyS", "ArrowDown");
		const pedal = Number(down("KeyW", "ArrowUp")) - Number(back && !gear);
		const braking =
			down("Space") || !!(back && gear) || (padBrake && this.held("brake"));
		const throttle = this.waitForNeutral
			? 0
			: pad.pedal * (wheel && !gear ? this.direction : 1);
		const power = pedal || throttle;
		return {
			turn,
			...this.steering(!!turn, down("KeyC")),
			pedal: gear === "R" ? -power : power,
			slow: this.creeping || down("ShiftLeft", "ShiftRight") || pad.slow,
			brake: braking || padBrake,
			brakePedal:
				!braking && padBrake && this.brakeAxis ? this.brakeAxis : undefined,
			clutch: this.clutchAxis,
		};
	}
	// Who steers, and where to. Without either the wheel turns by itself.
	private steering(byKey: boolean, centre: boolean) {
		const { pad } = this;
		const wheel = this.device && this.wheel;
		if (!wheel && !pad.steer) this.stickReady = true;
		if (!pad.active) this.stick = false;
		const target = wheel ? steeringAngle(pad.steer, wheel) : pad.steer * lock;
		if (
			!this.stick &&
			this.stickReady &&
			pad.steer &&
			(wheel || !this.waitForNeutral)
		) {
			this.stick = true;
			// Turn the car's wheel over quickly instead of letting it jump.
			this.catchUp = wheel && this.centred ? this.getSteering() - target : 0;
			this.centred = false;
		}
		this.catchUp = towards(this.catchUp, 0, catchUpRate * dt);
		if (byKey || centre) this.manualSteering();
		// Nobody turns a rim that is out of sight. The bar stays under the thumb,
		// also while the other one enlarges a mirror.
		if (this.stick || (this.grip === "rim" && !this.pointerCanSteer()))
			this.pointerTarget = undefined;
		const { pointerTarget } = this;
		const steer = (steerTo: number | undefined, source: Command["source"]) => ({
			steerTo,
			source,
		});
		if (centre) return steer(0, "centre");
		if (this.stick)
			return steer(
				clamp(target + this.catchUp, -lock, lock),
				wheel ? "wheel" : "stick",
			);
		return steer(
			pointerTarget,
			pointerTarget === undefined
				? undefined
				: this.grip === "stick"
					? "stick"
					: "pointer",
		);
	}
	look() {
		const right = this.looksWith("KeyB") || this.held("lookRight");
		const left = this.looksWith("KeyX") || this.held("lookLeft");
		const side = Number(right) - Number(left);
		const focus =
			Number(this.looksWith("KeyE")) - Number(this.looksWith("KeyQ"));
		return {
			yaw: side * 1.52 || (this.pad.look ? this.pad.look * 2 : this.yaw),
			pitch: this.pitch - this.pad.pitch * 0.36,
			focus: focus || this.pad.focus || this.focus,
		};
	}
}
