import { carTyreRadius, clamp, dt, towards } from "./rig.ts";
import type { Command } from "./session.ts";

export type Transmission = "assisted" | "automatic" | "manual";
export const selector = {
	assisted: [],
	automatic: ["P", "R", "N", "D"],
	manual: ["N", "R", "1", "2"],
} as const;
export type Gear = (typeof selector)[Transmission][number];
export const idle = 820;
const radiansPerRpm = Math.PI / 30;
const flywheel = 0.26; // equivalent engine and flywheel inertia, kg m²
const smooth = (t: number) => t * t * (3 - 2 * t);

// A manoeuvring model. Speeds are limited to the training ground. Explicit
// selectors allow free rolling, a parking brake, creep and clutch mistakes.
// State is scalar so a dynamics snapshot can be copied without shared parts.
export class Gearbox {
	transmission: Transmission = "assisted";
	gear?: Gear;
	parkingBrake = false;
	stalled = false;
	rpm = idle;
	clutch = 0; // 1 fully depressed (no drive)
	throttle = 0;
	protected driveLoad = 0;
	protected hillHold = 0;
	private converterForce = 0;
	private startTime = 0;

	setupTransmission(mode: Transmission) {
		this.transmission = mode;
		this.stalled = false;
		this.startTime = 0;
		this.clutch = 0;
		this.rpm = idle;
		this.pauseDrive();
	}
	pauseDrive() {
		this.gear =
			this.transmission === "assisted"
				? undefined
				: this.transmission === "manual"
					? "N"
					: "P";
		this.parkingBrake = this.transmission === "manual";
		this.converterForce = this.throttle = this.driveLoad = this.hillHold = 0;
	}

	select(index: number, speed: number, braking: boolean, clutchDown: boolean) {
		if (this.transmission === "assisted") return "";
		if (index === 5) {
			if (!this.parkingBrake && Math.abs(speed) > 0.01)
				return "Stop before setting the parking brake.";
			this.parkingBrake = !this.parkingBrake;
			return this.parkingBrake
				? "Parking brake set. Press 5 to release."
				: "Parking brake released.";
		}
		const next = selector[this.transmission][index - 1];
		if (!next || next === this.gear) return "";
		const forwardChange =
			(next === "1" || next === "2") &&
			(this.gear === "1" || this.gear === "2" || this.gear === "N") &&
			speed >= 0;
		if (Math.abs(speed) > 0.01 && next !== "N" && !forwardChange)
			return "Stop fully before changing direction or selecting Park.";
		if (this.transmission === "automatic") {
			if (!braking && (next !== "N" || this.gear === "P"))
				return "Hold S or Space to shift.";
		} else {
			if (!clutchDown && this.clutch < 0.92)
				return "Hold Shift or depress the clutch before changing gear.";
			if (clutchDown) this.clutch = 1;
		}
		this.gear = next;
		this.converterForce = 0;
		this.hillHold =
			this.transmission === "automatic" &&
			(next === "D" || next === "R") &&
			braking &&
			Math.abs(speed) <= 0.01
				? 1.8
				: 0;
		return "";
	}
	restart(speed: number, clutchDown: boolean) {
		if (!this.stalled) return "Engine already running.";
		if (Math.abs(speed) > 0.01) return "Stop before restarting.";
		if (!clutchDown && this.clutch < 0.92 && this.gear !== "N")
			return "Hold Shift or select neutral to restart.";
		if (clutchDown) this.clutch = 1;
		this.stalled = false;
		this.startTime = 0.28;
		return "Engine restarting.";
	}

	// Gearbox output in N at the tyre contact patches. A positive command
	// always opens the throttle, while the selector determines drive direction.
	protected power(
		speed: number,
		cmd: Command,
		mass: number,
		driveLimit: number,
		gradeForce: number,
		rolling: number,
	) {
		const throttle = Math.abs(cmd.pedal);
		this.throttle = towards(
			this.throttle,
			this.stalled ? 0 : throttle,
			dt * (throttle > this.throttle ? 4.6 : 8),
		);
		if (this.transmission === "automatic") {
			const direction = this.gear === "R" ? -1 : this.gear === "D" ? 1 : 0;
			const limit = cmd.slow ? 0.42 : direction < 0 ? 1.08 : 2.36;
			const target = 0.38 + (limit - 0.38) * this.throttle;
			const delta = target - speed * direction;
			// Shift limits speed, not available torque. Feed the signed hill
			// and rolling loads forward under throttle. Keep neutral free.
			const resistance = (direction * gradeForce + rolling) * this.throttle;
			// An unlocked fluid torque converter transmits light engine drag on
			// lift-off rather than symmetric braking force.
			const overrunLimit =
				direction === 0 ? 0 : 300 * clamp((speed * direction) / 2.36, 0, 1);
			const demand =
				direction *
				clamp(
					delta * 3800 + resistance,
					-overrunLimit,
					1200 + 3000 * this.throttle,
				);
			this.converterForce += ((demand - this.converterForce) * dt) / 0.12;
			const revs =
				idle +
				this.throttle * (direction ? 610 : 1510) +
				Math.abs(direction) * Math.abs(speed) * 105;
			this.rpm += ((revs - this.rpm) * dt) / 0.16;
			this.driveLoad = direction ? 0 : this.throttle;
			return clamp(this.converterForce, -driveLimit, driveLimit);
		}
		const ratio =
			(this.gear === "R"
				? -17.8
				: this.gear === "1"
					? 16
					: this.gear === "2"
						? 9.6
						: 0) / carTyreRadius;
		// Release a digital pedal gradually through the bite zone, modulating
		// release rate by shaft slip so idle take-up creeps smoothly on level
		// ground while braking or steep uphill loads still stall. A real clutch
		// axis supplies its own timing. Depressing the clutch is fast.
		const pedal = cmd.slow ? 1 : clamp(cmd.clutch ?? 0, 0, 1);
		let clutchRate = 0.74;
		if (cmd.clutch !== undefined && !cmd.slow) {
			clutchRate = 22;
		} else if (pedal > this.clutch) {
			clutchRate = 10;
		} else if (
			ratio &&
			!this.stalled &&
			this.clutch >= 0.45 &&
			this.clutch <= 0.72
		) {
			const shaftRpm = (speed * ratio) / radiansPerRpm;
			const slipRpm = Math.max(0, this.rpm - shaftRpm);
			const slipFactor = clamp((slipRpm - 100) / 520, 0, 1);
			const rollingInGear = speed * Math.sign(ratio) > 0.04;
			if (this.throttle < 0.08 && rollingInGear && this.clutch <= 0.6) {
				// Hold the bite point while the rolling rig catches up to idle.
				clutchRate =
					this.rpm < 790 && slipRpm > 120 ? 0 : 0.14 + 0.8 * (1 - slipFactor);
			} else {
				clutchRate =
					0.9 - 0.62 * slipFactor * (1 - clamp(this.throttle * 1.4, 0, 1));
			}
		} else {
			clutchRate = this.clutch > 0.72 ? 1.5 : 0.95;
		}
		this.clutch = towards(this.clutch, pedal, dt * clutchRate);
		const pressure = smooth(clamp((0.76 - this.clutch) / 0.67, 0, 1));
		if (this.stalled) {
			this.driveLoad = 0;
			return 0;
		}
		if (this.startTime > 0) {
			this.startTime = Math.max(0, this.startTime - dt);
			this.rpm = idle * (1 - this.startTime / 0.28);
			this.driveLoad = 0;
			return 0;
		}
		// Anti-stall idle governor with clutch-switch idle lift in gear and
		// smooth per-gear RPM soft governors. Traction control caps engine
		// torque to tyre grip so an engaged clutch stays coupled in rain.
		const idleTarget =
			ratio && this.clutch < 0.85 && this.clutch > 0.15 ? idle + 80 : idle;
		const [govTop, govSpan] =
			this.gear === "R"
				? [1100, 240]
				: this.gear === "1"
					? [1640, 300]
					: this.gear === "2"
						? [1680, 300]
						: [2540, 580];
		const governor = clamp((govTop - this.rpm) / govSpan, 0, 1);
		const rawTorque =
			clamp((idleTarget - this.rpm) * 0.35, -28, 40) +
			this.throttle * 146 * governor;
		const maxRoadTorque = ratio ? driveLimit / Math.abs(ratio) : Infinity;
		const torque =
			ratio && pressure > 0 ? Math.min(rawTorque, maxRoadTorque) : rawTorque;
		const free = this.rpm * radiansPerRpm + (dt * torque) / flywheel;
		const slip = free - speed * ratio;
		const locked = slip / (dt * (1 / flywheel + (ratio * ratio) / mass));
		const capacity = ratio ? 190 * pressure : 0;
		const delivered = clamp(locked, -capacity, capacity);
		this.rpm = (free - (dt * delivered) / flywheel) / radiansPerRpm;
		if (this.rpm < 440) {
			this.stalled = true;
			this.rpm = 0;
			this.throttle = 0;
			this.driveLoad = 0;
			return 0;
		}
		this.driveLoad = clamp(Math.max(0, torque) / 146, 0, 1);
		return clamp(ratio * delivered, -driveLimit, driveLimit);
	}
}
