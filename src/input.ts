import type { Gear } from "./drivetrain.ts";
import { angle, clamp, lock, rad, steeringRatio } from "./rig.ts";
import type { Command } from "./session.ts";
import { gamepads, type Wheel, wheelAxes } from "./wheel.ts";

// Keep short taps during slow frames but never replay a long gap as driving.
export const frameSeconds = (now: number, previous: number) =>
	clamp((now - previous) / 1000, 0, 0.25);

const axis = (n = 0) =>
	Math.abs(n) <= 0.115 ? 0 : (Math.sign(n) * (Math.abs(n) - 0.115)) / 0.885;
export function controller(pad?: {
	axes: readonly number[];
	buttons: readonly { value: number }[];
}) {
	const get = (i: number) => pad?.buttons[i]?.value ?? 0;
	return {
		active: !!pad,
		steer: axis(pad?.axes[0]),
		look: axis(pad?.axes[2]),
		pitch: axis(pad?.axes[3]),
		pedal: get(7) - get(6),
		brake: get(0) > 0.5,
		slow: get(2) > 0.5,
		focus: Number(get(5) > 0.5) - Number(get(4) > 0.5),
		pause: get(9) > 0.5,
		resetView: get(1) > 0.5,
		lean: get(3) > 0.5,
		indicator: Number(get(15) > 0.5) - Number(get(14) > 0.5),
	};
}
export type Pad = ReturnType<typeof controller>;
export class Input {
	keys = new Set<string>();
	// A tap may start and finish within the same render frame. Replay key
	// transitions against the physics clock while views and buttons stay live.
	private driveKeys = new Set<string>();
	private events: { key: string; pressed: boolean; time: number }[] = [];
	setKey(key: string, pressed: boolean, time: number) {
		if (this.keys.has(key) === pressed) return;
		if (pressed) this.keys.add(key);
		else this.keys.delete(key);
		this.events.push({ key, pressed, time });
	}
	private cancelGesture = () => {};
	wheelPoint: (x: number, y: number) => { x: number; y: number } | null = () =>
		null;
	orbit = false;
	azimuth = -1.05;
	elevation = 0.29;
	zoom = 8.1;
	yaw = 0;
	pitch = 0;
	focus = 0;
	pointerTarget?: number;
	private stick = false;
	private stickReady = true;
	pad = controller();
	gear?: Gear;
	wheel?: Wheel;
	device?: Gamepad;
	private brakeAxis = 0;
	private heldBrake = false;
	private clutchAxis?: number;
	waitForNeutral = true;
	getSteering = () => 0;
	canSteerFromView = () => true;
	private pointerCanSteer() {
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
	private manualSteering(target?: number) {
		// A held stick must cross neutral before reclaiming control. The
		// triggers can still supply throttle while the mouse steers.
		this.stick = false;
		this.stickReady = !this.pad.steer;
		this.pointerTarget =
			target === undefined ? undefined : clamp(target, -lock, lock);
	}
	constructor(scene: HTMLCanvasElement, changed: () => void) {
		let drag:
			| {
					pointerId: number;
					x: number;
					y: number;
					start: number;
					pitch: number;
					wheel: boolean;
					grip?: number;
					target: number;
					orbit: boolean;
			  }
			| undefined;
		this.cancelGesture = () => {
			drag = undefined;
		};
		scene.addEventListener("pointerdown", (e) => {
			if (drag || e.button !== 0) return;
			const hit = this.pointerCanSteer()
				? this.wheelPoint(e.clientX, e.clientY)
				: null;
			const radius = hit ? Math.hypot(hit.x, hit.y) : 0;
			const wheel = radius >= 0.72 && radius <= 1.24;
			drag = {
				pointerId: e.pointerId,
				orbit: this.orbit,
				x: e.clientX,
				y: e.clientY,
				grip: wheel && hit ? Math.atan2(hit.x, hit.y) : undefined,
				target: this.getSteering(),
				start: this.orbit ? this.azimuth : this.yaw,
				pitch: this.orbit ? this.elevation : this.pitch,
				wheel,
			};
			if (!wheel) this.focus = 0;
			scene.setPointerCapture(e.pointerId);
			changed();
		});
		scene.addEventListener("pointermove", (e) => {
			if (!drag || e.pointerId !== drag.pointerId) return;
			if (
				drag.orbit !== this.orbit ||
				(drag.wheel && !this.pointerCanSteer())
			) {
				if (drag.wheel) this.pointerTarget = undefined;
				drag = undefined;
				return;
			}
			const dx = e.clientX - drag.x,
				dy = e.clientY - drag.y;
			if (this.orbit) {
				this.azimuth = drag.start - dx * 0.006;
				this.elevation = clamp(drag.pitch + dy * 0.004, -0.05, 1.48);
			} else if (drag.wheel) {
				// The projected rim may be an ellipse. Work in the unrotated wheel
				// plane and unwrap the angle so one complete circle means one turn.
				const point = this.wheelPoint(e.clientX, e.clientY);
				if (!point || Math.hypot(point.x, point.y) < 0.36) {
					drag.grip = undefined;
					return;
				}
				const grip = Math.atan2(point.x, point.y);
				if (drag.grip !== undefined) {
					drag.target = clamp(
						drag.target + angle(grip - drag.grip) / steeringRatio,
						-lock,
						lock,
					);
					this.manualSteering(drag.target);
				}
				drag.grip = grip;
			} else {
				this.yaw = clamp(drag.start + dx * 0.0046, -2.16, 2.16);
				this.pitch = clamp(drag.pitch - dy * 0.0026, -0.41, 0.4);
			}
			changed();
		});
		const endDrag = (e: PointerEvent) => {
			if (drag?.pointerId !== e.pointerId) return;
			const wasWheel = drag.wheel;
			drag = undefined;
			if (wasWheel && this.pointerTarget !== undefined) {
				this.pointerTarget = undefined;
				changed();
			}
		};
		scene.addEventListener("pointerup", endDrag);
		scene.addEventListener("lostpointercapture", endDrag);
		scene.addEventListener("dblclick", () => {
			this.centreView();
			changed();
		});
		scene.addEventListener(
			"wheel",
			(e) => {
				if (e.ctrlKey) return;
				e.preventDefault();
				const units =
					e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? scene.clientHeight : 1;
				const motion =
					units *
					(Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY);
				if (this.orbit) {
					this.zoom = clamp(this.zoom + motion * 0.012, 2.4, 16);
					changed();
					return;
				}
				if (!this.pointerCanSteer() || !motion) return;
				this.manualSteering(
					(this.pointerTarget ?? this.getSteering()) + motion * rad * 0.038,
				);
				changed();
			},
			{ passive: false },
		);
	}
	centreView() {
		this.yaw = 0;
		this.pitch = 0;
		this.focus = 0;
	}
	release() {
		this.cancelGesture();
		this.events.length = 0;
		this.driveKeys.clear();
		this.keys.clear();
		this.manualSteering();
		this.waitForNeutral = true;
		this.heldBrake = this.pad.brake;
	}
	poll(focused = true) {
		// Controllers keep reporting while the user is in another window.
		const devices = focused ? gamepads() : [];
		const pad = this.wheel
			? devices[this.wheel.index]
			: devices.find((g) => g?.connected && g.mapping === "standard");
		const previous = this.device;
		this.device = pad?.connected ? pad : undefined;
		const next = controller(this.wheel ? undefined : this.device);
		this.brakeAxis = this.clutchAxis = 0;
		if (this.wheel && this.device) {
			const axes = wheelAxes(this.device.axes, this.wheel);
			this.brakeAxis = axes.brake;
			this.clutchAxis = axes.clutch;
			Object.assign(next, {
				active: true,
				steer: axes.steer,
				pedal: axes.accelerator,
				brake: axes.brake > 0,
			});
		} else if (this.device && this.gear) {
			// In an explicit gear the left trigger is a proportional brake.
			next.pedal = this.device.buttons[7]?.value ?? 0;
			this.brakeAxis = this.device.buttons[6]?.value ?? 0;
			next.brake ||= this.brakeAxis > 0.02;
		}
		if (
			this.device &&
			(!previous ||
				this.device.id !== previous.id ||
				this.device.index !== previous.index)
		) {
			this.waitForNeutral = true;
			this.heldBrake = next.brake;
		}
		if (focused && !next.pedal && !next.steer && !next.brake)
			this.waitForNeutral = false;
		if (!next.brake) this.heldBrake = false;
		const pressed = next.pause && !this.pad.pause;
		if (next.resetView && !this.pad.resetView) this.centreView();
		this.pad = next;
		return pressed;
	}
	down(key: string, alt?: string) {
		return this.keys.has(key) || (!!alt && this.keys.has(alt));
	}
	command(time?: number, instructorBrake = false): Command {
		if (time !== undefined) {
			while (this.events.length && this.events[0].time <= time) {
				const event = this.events.shift();
				if (event?.pressed) this.driveKeys.add(event.key);
				else if (event) this.driveKeys.delete(event.key);
			}
		}
		const keys = time === undefined ? this.keys : this.driveKeys;
		const down = (key: string, alt?: string) =>
			keys.has(key) || (!!alt && keys.has(alt));
		const pad = this.pad;
		// A light trigger held through the instructor pause must not replace
		// full braking. Re-arm it independently of the wheel and throttle.
		const padBrake = pad.brake && !(instructorBrake && this.heldBrake);
		const turn =
			Number(down("KeyD", "ArrowRight")) - Number(down("KeyA", "ArrowLeft"));
		const back = down("KeyS", "ArrowDown");
		const pedal = Number(down("KeyW", "ArrowUp")) - Number(back && !this.gear);
		const braking =
			down("Space") ||
			!!(back && this.gear) ||
			!!(padBrake && !this.wheel && this.device?.buttons[0]?.pressed);
		const power = pedal || (this.waitForNeutral ? 0 : pad.pedal);
		const centre = down("KeyC");
		if (!pad.steer) this.stickReady = true;
		if (!pad.active) this.stick = false;
		if (!this.waitForNeutral && this.stickReady && pad.steer) this.stick = true;
		if (turn || centre) this.manualSteering();
		if (
			this.stick ||
			(this.pointerTarget !== undefined && !this.pointerCanSteer())
		)
			this.pointerTarget = undefined;
		const physicalWheel = !!(this.wheel && this.device);
		const wheelLimit = physicalWheel
			? ((clamp(
					this.wheel?.rotation ?? (2 * lock * steeringRatio) / rad,
					270,
					1080,
				) /
					2) *
					rad) /
				steeringRatio
			: lock;
		const steerTo = centre
			? 0
			: this.stick
				? clamp(pad.steer * wheelLimit, -lock, lock)
				: this.pointerTarget;
		return {
			turn,
			steerTo,
			source: centre
				? "centre"
				: this.stick
					? physicalWheel
						? "wheel"
						: "stick"
					: steerTo !== undefined
						? "pointer"
						: undefined,
			pedal: this.gear === "R" ? -power : power,
			slow: down("ShiftLeft", "ShiftRight") || pad.slow,
			brake: braking || padBrake,
			brakePedal:
				!braking && padBrake && this.brakeAxis ? this.brakeAxis : undefined,
			clutch: this.wheel && this.device ? this.clutchAxis : undefined,
		};
	}
	look() {
		const side = Number(this.down("KeyX")) - Number(this.down("KeyB"));
		const focus = Number(this.down("KeyE")) - Number(this.down("KeyQ"));
		return {
			yaw: side * 1.52 || (this.pad.look ? this.pad.look * 2 : this.yaw),
			pitch: this.pitch - this.pad.pitch * 0.36,
			focus: focus || this.pad.focus || this.focus,
		};
	}
}
