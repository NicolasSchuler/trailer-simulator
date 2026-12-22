import { cars } from "./cars.ts";
import { idle, radiansPerRpm, ratios } from "./engine.ts";
import { clamp, dt, towards } from "./rig.ts";
import type { Command } from "./session.ts";

export type Transmission = "assisted" | "automatic" | "manual";
// The training ground offers the low gears. The open road unlocks the rest.
const selector = {
	assisted: [],
	automatic: ["P", "R", "N", "D"],
	manual: ["N", "R", "1", "2"],
} as const;
const openRoad = ["3", "4", "5", "6"] as const;
export type Gear =
	(typeof selector)[Transmission][number] | (typeof openRoad)[number];
// Order of the lever for paddles and sequential shifters.
const lever: Record<Transmission, readonly Gear[]> = {
	assisted: [],
	automatic: ["P", "R", "N", "D"],
	manual: ["R", "N", "1", "2", ...openRoad],
};
// Direction in which a gear drives the car. Neutral and Park drive nothing.
export const gearDirection = (gear?: Gear) =>
	gear === "R" ? -1 : !gear || gear === "N" || gear === "P" ? 0 : 1;
const flywheel = 0.26; // equivalent engine and flywheel inertia, kg m²
const smooth = (t: number) => t * t * (3 - 2 * t);

// What a fully pressed pedal asks for at walking pace, in m/s.
const walking = { ahead: 2.36, back: 1.08, creep: 0.42 };
export function pedalSpeed(direction: number, slow = false) {
	if (slow) return walking.creep;
	return direction < 0 ? walking.back : walking.ahead;
}

// A manoeuvring model. Speeds are limited to the training ground. Explicit
// selectors allow free rolling, a parking brake, creep and clutch mistakes.
// State is scalar so a dynamics snapshot can be copied without shared parts.
export class Gearbox {
	transmission: Transmission = "assisted";
	openRoad = false;
	gear?: Gear;
	parkingBrake = false;
	stalled = false;
	rpm = idle;
	clutch = 0; // 1 fully depressed (no drive)
	throttle = 0;
	protected driveLoad = 0;
	protected hillHold = 0;
	// Set by the force model, which knows the vehicle.
	protected tyreRadius = cars.estate.tyreRadius;
	protected peakTorque = 146;
	protected clutchCapacity = 190;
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

	// Gears available where the rig is being driven.
	get gears(): readonly Gear[] {
		return this.openRoad && this.transmission === "manual"
			? [...selector.manual, ...openRoad]
			: selector[this.transmission];
	}
	// Number keys: the first four gears, then the parking brake on 5.
	select(index: number, speed: number, braking: boolean, clutchDown: boolean) {
		if (this.transmission === "assisted") return "";
		if (index === 5) return this.toggleParkingBrake(speed);
		const next = selector[this.transmission][index - 1];
		return next ? this.engage(next, speed, braking, clutchDown) : "";
	}
	toggleParkingBrake(speed: number) {
		if (this.transmission === "assisted") return "";
		if (!this.parkingBrake && Math.abs(speed) > 0.01)
			return "Stop before setting the parking brake.";
		this.parkingBrake = !this.parkingBrake;
		return this.parkingBrake
			? "Parking brake set. Release it {with parkingBrake} before you drive off."
			: "Parking brake released.";
	}
	// One step along the lever: paddles, a sequential stick or the , and . keys.
	shift(step: number, speed: number, braking: boolean, clutchDown: boolean) {
		const order = lever[this.transmission].filter((g) =>
			this.gears.includes(g),
		);
		const next = this.gear && order[order.indexOf(this.gear) + step];
		return next ? this.engage(next, speed, braking, clutchDown) : "";
	}
	// Move the lever straight to a gear, as an H-pattern shifter does. Returns
	// the reason when the gear cannot be engaged.
	engage(
		next: Gear,
		speed: number,
		braking: boolean,
		clutchDown: boolean,
	): string {
		if (next === this.gear || !this.gears.includes(next)) return "";
		const forwardChange =
			gearDirection(next) > 0 &&
			(gearDirection(this.gear) > 0 || this.gear === "N") &&
			speed >= 0;
		if (Math.abs(speed) > 0.01 && next !== "N" && !forwardChange)
			return "Stop fully before changing direction or selecting Park.";
		if (this.transmission === "automatic") {
			if (!braking && (next !== "N" || this.gear === "P"))
				return "Hold the brake {with brake} to shift.";
		} else {
			if (!clutchDown && this.clutch < 0.92)
				return "Press the clutch {with creep} before changing gear.";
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
			return "Press the clutch {with creep} or select neutral to restart.";
		if (clutchDown) this.clutch = 1;
		this.stalled = false;
		this.startTime = 0.28;
		return "Engine restarting.";
	}

	// Torque at the flywheel. In the yard a governor holds each gear at walking
	// speed, so full throttle can never outrun an exercise.
	protected engineTorque(idleTarget: number) {
		const [top, span] =
			this.gear === "R"
				? [1100, 240]
				: this.gear === "1"
					? [1640, 300]
					: this.gear === "2"
						? [1680, 300]
						: [2540, 580];
		return (
			clamp((idleTarget - this.rpm) * 0.35, -28, 40) +
			this.throttle * this.peakTorque * clamp((top - this.rpm) / span, 0, 1)
		);
	}
	// How fast an unpressed clutch closes, negative to open it a little again.
	// Undefined: feel for the bite point as in the yard.
	protected closing(_speed: number): number | undefined {
		return undefined;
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
		if (this.transmission === "automatic")
			return clamp(
				this.convert(speed, cmd.slow, gradeForce, rolling),
				-driveLimit,
				driveLimit,
			);
		const { gear } = this;
		const ratio =
			(gear && gear !== "N" && gear !== "P" && gear !== "D"
				? gearDirection(gear) * ratios[gear]
				: 0) / this.tyreRadius;
		this.moveClutch(speed, cmd, ratio);
		if (this.standing()) {
			this.driveLoad = 0;
			return 0;
		}
		return this.transmit(speed, ratio, mass, driveLimit);
	}

	// The torque converter of the automatic gearbox.
	private convert(
		speed: number,
		slow: boolean,
		gradeForce: number,
		rolling: number,
	) {
		const direction = this.gear === "R" ? -1 : this.gear === "D" ? 1 : 0;
		const limit = pedalSpeed(direction, slow);
		const target = 0.38 + (limit - 0.38) * this.throttle;
		const delta = target - speed * direction;
		// Shift limits speed, not available torque. Feed the signed hill
		// and rolling loads forward under throttle. Keep neutral free.
		const resistance = (direction * gradeForce + rolling) * this.throttle;
		// An unlocked fluid torque converter transmits light engine drag on
		// lift-off rather than symmetric braking force.
		const overrunLimit =
			direction === 0
				? 0
				: 300 * clamp((speed * direction) / walking.ahead, 0, 1);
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
		return this.converterForce;
	}

	// A real clutch pedal supplies its own timing. A key is released gradually
	// through the bite zone, and pressing it is fast.
	private moveClutch(speed: number, cmd: Command, ratio: number) {
		const pedal = cmd.slow ? 1 : clamp(cmd.clutch ?? 0, 0, 1);
		if (cmd.clutch !== undefined && !cmd.slow) {
			this.clutch = towards(this.clutch, pedal, dt * 22);
			return;
		}
		const closing = this.closing(speed);
		const rate =
			pedal > this.clutch
				? 10
				: closing !== undefined
					? Math.abs(closing)
					: this.biteRate(speed, ratio);
		const opening = !cmd.slow && (closing ?? 0) < 0;
		this.clutch = towards(this.clutch, opening ? 0.68 : pedal, dt * rate);
	}
	// Shaft slip modulates the release rate, so idle take-up creeps smoothly on
	// level ground while braking or steep uphill loads still stall.
	private biteRate(speed: number, ratio: number) {
		if (!ratio || this.stalled || this.clutch < 0.45 || this.clutch > 0.72)
			return this.clutch > 0.72 ? 1.5 : 0.95;
		const shaftRpm = (speed * ratio) / radiansPerRpm;
		const slipRpm = Math.max(0, this.rpm - shaftRpm);
		const slipFactor = clamp((slipRpm - 100) / 520, 0, 1);
		const rollingInGear = speed * Math.sign(ratio) > 0.04;
		// Hold the bite point while the rolling rig catches up with the engine.
		const low = this.rpm < Math.min(940, 790 + 400 * this.throttle);
		if (rollingInGear && this.clutch <= 0.6 && low && slipRpm > 120) return 0;
		if (this.throttle >= 0.08 || !rollingInGear || this.clutch > 0.6)
			return 0.9 - 0.62 * slipFactor * (1 - clamp(this.throttle * 1.4, 0, 1));
		return 0.14 + 0.8 * (1 - slipFactor);
	}

	// Whether the engine cannot drive: it has stalled or is still starting.
	private standing() {
		if (this.stalled) return true;
		if (this.startTime <= 0) return false;
		this.startTime = Math.max(0, this.startTime - dt);
		this.rpm = idle * (1 - this.startTime / 0.28);
		return true;
	}

	// Engine and clutch against the road. Slip decides how much gets through.
	private transmit(
		speed: number,
		ratio: number,
		mass: number,
		driveLimit: number,
	) {
		const pressure = smooth(clamp((0.76 - this.clutch) / 0.67, 0, 1));
		// Anti-stall idle governor with clutch-switch idle lift in gear.
		// Traction control caps engine torque to tyre grip so an engaged
		// clutch stays coupled in rain.
		const idleTarget =
			ratio && this.clutch < 0.85 && this.clutch > 0.15 ? idle + 80 : idle;
		const rawTorque = this.engineTorque(idleTarget);
		const maxRoadTorque = ratio ? driveLimit / Math.abs(ratio) : Infinity;
		const torque =
			ratio && pressure > 0 ? Math.min(rawTorque, maxRoadTorque) : rawTorque;
		const free = this.rpm * radiansPerRpm + (dt * torque) / flywheel;
		const slip = free - speed * ratio;
		const locked = slip / (dt * (1 / flywheel + (ratio * ratio) / mass));
		// Wheels that spin cannot hold the engine back harder than their tyres.
		const capacity = ratio
			? Math.min(this.clutchCapacity * pressure, maxRoadTorque)
			: 0;
		const delivered = clamp(locked, -capacity, capacity);
		this.rpm = (free - (dt * delivered) / flywheel) / radiansPerRpm;
		if (this.rpm < 440) {
			this.stalled = true;
			this.rpm = this.throttle = this.driveLoad = 0;
			return 0;
		}
		this.driveLoad = clamp(Math.max(0, torque) / this.peakTorque, 0, 1);
		return clamp(ratio * delivered, -driveLimit, driveLimit);
	}
}
