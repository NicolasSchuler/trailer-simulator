import { clamp } from "./rig.ts";

export interface Binding {
	axis: number;
	rest: number;
	end: number;
}
export interface Wheel {
	index: number;
	rotation?: number; // lock-to-lock degrees (270–1080)
	steer?: Binding;
	accelerator?: Binding;
	brake?: Binding;
	clutch?: Binding;
}

export function gamepads() {
	try {
		return navigator.getGamepads?.() ?? [];
	} catch {
		// Embedded or restricted contexts can deny the gamepad API. All
		// keyboard and pointer controls must continue to work in that case.
		return [];
	}
}

// Sample a single gesture relative to the actual neutral. Hardware pedals
// sometimes sit at +1 and travel to -1, sometimes use half an axis.
export function learn(
	start: readonly number[],
	axes: readonly number[],
	prior?: Binding,
) {
	let best = prior;
	for (let i = 0; i < Math.min(start.length, axes.length); i++) {
		const range = Math.abs(axes[i] - start[i]);
		if (range > Math.max(0.35, best ? Math.abs(best.end - best.rest) : 0))
			best = { axis: i, rest: start[i], end: axes[i] };
	}
	return best;
}
export function read(
	axes: readonly number[],
	binding?: Binding,
	signed = false,
) {
	if (!binding) return 0;
	const { axis, rest, end } = binding;
	const fraction = (axes[axis] - rest) / (end - rest);
	if (!Number.isFinite(fraction)) return 0;
	const dz = signed ? 0.008 : 0.035;
	const value = clamp((Math.abs(fraction) - dz) / (1 - dz), 0, 1);
	return (
		(signed ? Math.sign(fraction) : 1) * (signed || fraction > 0 ? value : 0)
	);
}
export function wheelAxes(axes: readonly number[], wheel: Wheel) {
	return {
		steer: read(axes, wheel.steer, true),
		accelerator: read(axes, wheel.accelerator),
		brake: read(axes, wheel.brake),
		clutch: wheel.clutch ? read(axes, wheel.clutch) : undefined,
	};
}

// Use short, bounded rumble bursts only on controllers exposing the browser
// haptic actuator. No raw device reports or assumption of wheel torque.
export class Feedback {
	private next = 0;
	private enabled = true;
	private last?: string;
	get unsupported() {
		return !this.enabled;
	}
	pulse(
		device: Gamepad | undefined,
		now: number,
		scrub: number,
		rough: number,
		impact: boolean,
	) {
		const id = device ? `${device.index}:${device.id}` : undefined;
		if (id !== this.last) {
			this.enabled = true;
			this.last = id;
		}
		const actuator = device?.vibrationActuator;
		if (!this.enabled || !actuator?.playEffect || now < this.next) return;
		const weak = clamp(rough * 0.4 + scrub * 0.1, 0, 0.42);
		const strong = impact ? 0.6 : clamp(scrub * 0.14, 0, 0.24);
		if (strong + weak < 0.035) return;
		this.next = now + 85;
		const fail = () => {
			if (this.last === id) this.enabled = false;
		};
		try {
			void actuator
				.playEffect("dual-rumble", {
					duration: 90,
					startDelay: 0,
					weakMagnitude: weak,
					strongMagnitude: strong,
				})
				.catch(fail);
		} catch {
			fail();
		}
	}
}
