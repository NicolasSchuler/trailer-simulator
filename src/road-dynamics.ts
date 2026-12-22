import { type Gear, gearDirection, type Transmission } from "./drivetrain.ts";
import { Dynamics, type Loads } from "./dynamics.ts";
import {
	AutoShift,
	airDensity,
	efficiency,
	engineDrag,
	type ForwardGear,
	forwardGears,
	fullTorque,
	idle,
	radiansPerRpm,
	ratios,
	redline,
	rpmIn,
	trailerDragArea,
} from "./engine.ts";
import { calm, Handling } from "./handling.ts";
import { t } from "./language.ts";
import {
	advance,
	carOf,
	clamp,
	type Dimensions,
	dt,
	type Rig,
	towards,
} from "./rig.ts";
import type { Command } from "./session.ts";

// Driving at real speeds: engine and gears instead of a walking-pace governor,
// air resistance, stronger brakes and tyres that need a slip angle to corner.
// Loads, hitch, trailer brakes and suspension are shared with the yard model.
const serviceBrake = 7.2; // m/s² on a dry road
const crawl = 1.4; // m/s with Shift held, for parking
const reverseSpeed = 1.6;
const isForward = (gear?: Gear): gear is ForwardGear =>
	forwardGears.includes(gear as ForwardGear);

export class RoadDynamics extends Dynamics {
	readonly handling = new Handling();
	cruise?: number; // m/s
	brakeLevel = 0; // pedal travel after the foot has moved, 0 to 1
	private service = 0; // force of the car's brakes, N
	headwind = 0; // m/s
	carWind = 0; // side forces, N
	trailerWind = 0;
	airDrag = 0;
	override openRoad = true;
	protected override brakeStrength = serviceBrake;
	protected override clutchCapacity = 620;
	private auto = new AutoShift();
	private spec = carOf({} as Dimensions);
	// Holding S to stop must not turn into reversing. Let go once first.
	private mayReverse = true;
	private clutchPedal = false; // the driver has one

	override setupTransmission(mode: Transmission) {
		super.setupTransmission(mode);
		this.cruise = undefined;
	}
	override pauseDrive() {
		super.pauseDrive();
		this.cruise = undefined;
	}
	// Another gearbox on the move, in the gear that fits the speed.
	changeGearbox(mode: Transmission, speed: number) {
		this.setupTransmission(mode);
		if (speed < 1) return;
		this.auto.reset(speed, this.tyreRadius);
		this.parkingBrake = false;
		if (mode === "automatic") this.gear = "D";
		if (mode !== "manual") return;
		this.gear = this.forwardGear(speed, 0.5);
		this.rpm = rpmIn(this.gear, speed, this.tyreRadius);
	}
	override reset(speed = 0, travel = 0) {
		super.reset(speed, travel);
		this.handling.reset();
		this.auto.reset(speed, this.tyreRadius);
		this.cruise = undefined;
		this.brakeLevel = this.service = this.airDrag = 0;
		this.mayReverse = true;
	}
	protected override fresh() {
		return new RoadDynamics();
	}
	override copy() {
		const copy = Object.assign(new RoadDynamics(), this);
		return Object.assign(copy, {
			handling: this.handling.copy(),
			auto: this.auto.copy(),
		});
	}
	// Continue exactly where a copy was taken, for rewinding at speed.
	restore(from: RoadDynamics) {
		Object.assign(this, from.copy());
	}

	// Cruise control keeps the speed the driver has just reached.
	toggleCruise(speed: number) {
		if (this.cruise !== undefined) {
			this.cruise = undefined;
			return "Cruise control off.";
		}
		if (speed * 3.6 < 30) return "Cruise control works from 30 km/h.";
		this.cruise = speed;
		return t`Cruise control holds ${Math.round(speed * 3.6)} km/h. Brake to cancel.`;
	}

	// On the move the clutch works by itself when there is no clutch pedal.
	override engage(
		next: Gear,
		speed: number,
		braking: boolean,
		clutchDown: boolean,
	) {
		if (isForward(next) && rpmIn(next, speed, this.tyreRadius) > redline)
			return t`Too fast for gear ${next}. Brake first.`;
		return super.engage(next, speed, braking, clutchDown || !this.clutchPedal);
	}
	// Without a clutch pedal: up to the bite point quickly, balance it there by
	// the engine note until the car has caught up, then let go.
	protected override closing(speed: number) {
		const shaft = isForward(this.gear)
			? rpmIn(this.gear, speed, this.tyreRadius)
			: (Math.abs(speed) * ratios.R) / (this.tyreRadius * radiansPerRpm);
		// An engine being dragged down also closes the gap, so check its revs.
		if (Math.abs(speed) > 2.5 || (shaft > 780 && this.rpm - shaft < 120))
			return 3.4;
		if (this.clutch > 0.62) return 1.8;
		return clamp((this.rpm - 1000) / 900, -1.5, 0.45);
	}
	protected override engineTorque(idleTarget: number) {
		const lift = clamp((idleTarget - this.rpm) * 0.45, 0, 70);
		return (
			lift +
			this.throttle * fullTorque(this.rpm, this.spec) -
			(this.rpm > idleTarget
				? (1 - this.throttle) * engineDrag(this.rpm, this.spec)
				: 0)
		);
	}

	override step(
		speed: number,
		cmd: Command,
		steer: number,
		bend: number,
		d: Dimensions,
		attached: boolean,
	) {
		this.spec = carOf(d);
		this.peakTorque = this.spec.torque;
		this.clutchPedal = cmd.clutch !== undefined;
		const l = this.loads(speed, steer, bend, d, attached);
		const area =
			this.spec.dragArea +
			(attached ? trailerDragArea[d.trailerType ?? "box"] : 0);
		const wind = speed + this.headwind;
		this.airDrag = 0.5 * airDensity * area * wind * Math.abs(wind);

		const { transmission, gear } = this;
		const assisted = transmission === "assisted";
		if (!cmd.pedal && !cmd.brake && !speed) this.mayReverse = true;
		else if (speed > 0.01) this.mayReverse = false;
		const wantsBack = assisted && cmd.pedal < 0;
		const backwards = assisted
			? speed < 0 || (wantsBack && !speed && this.mayReverse)
			: gear === "R";
		const direction = assisted ? (backwards ? -1 : 1) : gearDirection(gear);
		// Without a selector W and S mean "forwards" and "backwards", so either
		// one brakes first while the rig still rolls the other way.
		const against = assisted && cmd.pedal * speed < 0;
		const holding = wantsBack && !speed && !this.mayReverse;
		const braking = cmd.brake || against || holding;
		this.moveBrake(cmd, braking);
		if (
			braking ||
			(transmission === "manual" && (cmd.slow || (cmd.clutch ?? 0) > 0.3))
		)
			this.cruise = undefined;

		const locked = gear === "P" || this.parkingBrake;
		let pedal = braking ? 0 : Math.abs(cmd.pedal);
		const resisting = l.rolling + this.airDrag + l.gradeForce;
		if (this.cruise !== undefined) {
			if (pedal) this.cruise = Math.max(this.cruise, speed);
			else pedal = this.cruisePedal(speed, resisting, l.effectiveMass);
		}
		// Ease off while the clutch changes gear by itself, or the revs would flare.
		if (this.clutch > 0.3 && cmd.clutch === undefined && speed > 2.5)
			pedal *= 0.15;
		const drive =
			transmission === "manual"
				? this.power(
						speed,
						{ ...cmd, pedal },
						l.effectiveMass,
						l.driveLimit,
						l.gradeForce,
						l.rolling,
					)
				: this.automatic(
						speed,
						pedal,
						direction,
						cmd.slow && assisted,
						braking,
					);
		const force = clamp(drive, -l.driveLimit, l.driveLimit);
		this.traction = Math.max(0, force * direction);

		this.service = Math.min(
			this.brakeLevel * l.carMaxBrakeForce,
			l.carBrakeLimit,
		);
		// An assisted driver need not hold the brake on a hill.
		const resting =
			assisted && !speed && !pedal
				? l.carBrakeLimit
				: assisted && !pedal && Math.abs(speed) < 1
					? 0.4 * l.carMass
					: 0;
		const free =
			speed +
			(dt * (force - l.gradeForce - l.inertialForce - this.airDrag)) /
				l.effectiveMass;
		const drag = l.rolling + Math.max(this.service, resting);
		const slowed = (f: number) =>
			locked ? 0 : towards(free, 0, (dt * f) / l.effectiveMass);
		let next = slowed(drag + this.applyOverrun(speed, slowed(drag), l));
		// Never pass through standstill within one tick.
		if (speed * next < 0) next = 0;
		// On a hill the car waits until the engine can hold it.
		if (assisted && !speed && next * direction < 0) next = 0;
		if (assisted && cmd.slow && pedal)
			next = clamp(next, -crawl, Math.max(crawl, speed - 1.8 * dt));
		if (direction < 0) next = Math.max(next, Math.min(-reverseSpeed, speed));
		this.settleForces(speed, next, l, d);
		return next;
	}

	// A foot needs a moment to build up pressure. Analogue pedals already did.
	private moveBrake(cmd: Command, braking: boolean) {
		const wanted = !braking
			? 0
			: cmd.brake
				? (cmd.brakePedal ?? 1)
				: 0.65 * Math.abs(cmd.pedal);
		const rate = cmd.brakePedal !== undefined ? 12 : cmd.brake ? 2.6 : 0.8;
		this.brakeLevel = towards(
			this.brakeLevel,
			clamp(wanted, 0, 1),
			dt * (wanted > this.brakeLevel ? rate : 7),
		);
	}

	private cruisePedal(speed: number, resisting: number, mass: number) {
		const target = this.cruise ?? 0;
		const gear =
			this.transmission === "manual" ? this.gear : forwardGears[this.auto.gear];
		if (!isForward(gear)) return 0;
		const rpm = Math.max(1000, rpmIn(gear, speed, this.tyreRadius));
		const full =
			(fullTorque(rpm, this.spec) * ratios[gear] * efficiency) /
			this.tyreRadius;
		return clamp((resisting + mass * 0.8 * (target - speed)) / full, 0, 1);
	}
	private forwardGear(speed: number, throttle: number) {
		return this.auto.step(Math.max(0, speed), throttle, this.tyreRadius, 0);
	}

	// Automatic gearbox with a torque converter that slips when moving off.
	private automatic(
		speed: number,
		pedal: number,
		direction: number,
		slow: boolean,
		braking: boolean,
	) {
		this.throttle = towards(
			this.throttle,
			pedal,
			dt * (pedal > this.throttle ? 1.9 : 6),
		);
		if (!direction) {
			this.driveLoad = this.throttle;
			this.turn(idle + 1500 * this.throttle);
			return 0;
		}
		const gear =
			direction > 0
				? this.auto.step(speed, this.throttle, this.tyreRadius, dt)
				: "R";
		const wheel = ratios[gear] / this.tyreRadius;
		const shaft = Math.max(0, (speed * direction * wheel) / radiansPerRpm);
		const slipping = 980 + 1150 * this.throttle;
		const rpm = Math.max(shaft, slipping);
		this.turn(this.throttle || shaft > 1000 ? rpm : idle);
		const multiplier = 1 + 0.75 * clamp(1 - shaft / slipping, 0, 1);
		const push = this.throttle * fullTorque(rpm, this.spec) * multiplier;
		const back =
			shaft > 1000 ? (1 - this.throttle) * engineDrag(shaft, this.spec) : 0;
		this.driveLoad = this.throttle;
		let force =
			(push * efficiency - back) * wheel * this.auto.engaged * direction;
		if (slow) force = clamp(force, -2600, 2600);
		// A real automatic creeps as soon as the brake is released.
		if (this.gear && !pedal && !braking && !this.parkingBrake)
			force += direction * clamp((1.5 - speed * direction) * 1400, 0, 900);
		return force;
	}
	private turn(rpm: number) {
		this.rpm += ((rpm - this.rpm) * dt) / (rpm > this.rpm ? 0.13 : 0.2);
	}
	// The gearbox above already sets the engine speed.
	protected override assistedRevs() {}
	protected override cornering(v: number, l: Loads) {
		return this.handling.active
			? [
					this.handling.lateral + l.crossSlope,
					this.handling.trailerLateral + l.trailerCrossSlope,
				]
			: super.cornering(v, l);
	}

	// Move the rig by one tick, on its exact path at walking pace and with tyre
	// slip above it.
	travelOn(
		p: Rig,
		speed: number,
		next: number,
		steer: number,
		d: Dimensions,
		attached: boolean,
	): Rig {
		const mean = (speed + next) / 2;
		return (
			this.handling.step(p, mean, this.longitudinal, steer, d, attached, {
				...calm,
				grip: this.grip * this.footing,
				noseWeight: this.noseWeight,
				crossSlope: -this.crossSlope,
				trailerCrossSlope: -this.trailerCrossSlope,
				carWind: this.carWind,
				trailerWind: this.trailerWind,
				carBrake: this.service,
				trailerBrake: this.overrun,
			}) ?? advance(p, steer, mean * dt, d)
		);
	}
}
