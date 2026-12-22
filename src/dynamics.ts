import { Gearbox, gearDirection, pedalSpeed } from "./drivetrain.ts";
import { idle, radiansPerRpm, ratios } from "./engine.ts";
import { trailerProfiles } from "./profile.ts";
import {
	axleOffset,
	body,
	brakingDeceleration,
	carOf,
	clamp,
	type Dimensions,
	dt,
	towards,
	trailerHalfTrack,
	trailerRate,
} from "./rig.ts";
import type { Command } from "./session.ts";

// Representative loaded masses in kg. Geometry adjustments do not imply
// a different payload. All forces are in N and distances in metres.
const gravity = 9.81;
const launchForce = 3780;
const ballHeight = 0.44;
const tau = 2 * Math.PI;

// Semi-implicit integration of a damped suspension mode at the rig's 120 Hz.
function springRate(
	x: number,
	rate: number,
	equilibrium: number,
	hz: number,
	damping: number,
) {
	const w = tau * hz;
	return rate + dt * (w * w * (equilibrium - x) - 2 * damping * w * rate);
}

// Small, repeatable undulations along two wheel tracks. Axles see the same
// surface at different times, including in reverse. No clock-based shaking.
function road(s: number, side: number) {
	return (
		0.0026 * Math.sin(s * 2.1 + side * 0.4) +
		0.0018 * Math.sin(s * 5.7 - side * 0.9) +
		0.0009 * Math.sin(s * 14.3 + side * 1.7)
	);
}

export type Loads = ReturnType<Dynamics["loads"]>;
export class Dynamics extends Gearbox {
	grip = 1;
	grade = 0; // steepest rise, m per 100 m
	uphill = 0; // compass direction of that rise, 0 towards negative Z
	heading = 0;
	texture = 1;
	footing = 1; // grip lost on soft ground, times grip
	surface = 1; // roughness of the ground, times texture
	noseWeight = 0.05; // fraction of trailer mass borne by the tow ball
	offset = 0; // lateral payload centre offset in m, positive to the right
	load = 0;
	longitudinal = 0;
	lateral = 0;
	heave = 0;
	pitch = 0;
	roll = 0;
	trailerHeave = 0;
	trailerPitch = 0;
	trailerRoll = 0;
	// Positive drawbar tension, negative compression.
	hitchForce = 0;
	roughness = 0;

	protected brakeStrength = brakingDeceleration;
	private travel = 0;
	private previousCurvature: number | undefined = undefined;
	protected crossSlope = 0;
	protected trailerCrossSlope = 0;
	protected traction = 0;
	protected overrun = 0;
	private verticalRate = 0;
	private pitchRate = 0;
	private rollRate = 0;
	private trailerVerticalRate = 0;
	private trailerRollRate = 0;
	private eqHeave = 0;
	private eqPitch = 0;
	private eqRoll = 0;
	private eqTrailerHeave = 0;
	private eqTrailerRoll = 0;

	// Continue rendering the brief suspension and engine run-down at rest.
	get active() {
		return (
			(!this.stalled && Math.abs(this.rpm - idle) > 0.5) ||
			this.load > 0.001 ||
			this.roughness > 0.001 ||
			Math.abs(this.heave - this.eqHeave) +
				Math.abs(this.pitch - this.eqPitch) +
				Math.abs(this.roll - this.eqRoll) +
				Math.abs(this.trailerHeave - this.eqTrailerHeave) +
				Math.abs(this.trailerRoll - this.eqTrailerRoll) >
				0.00003 ||
			Math.abs(this.verticalRate) +
				Math.abs(this.pitchRate) +
				Math.abs(this.rollRate) +
				Math.abs(this.trailerVerticalRate) +
				Math.abs(this.trailerRollRate) >
				0.0002
		);
	}

	reset(speed = 0, travel = 0) {
		// Rewind and demo handover preserve the chosen road surface.
		const {
			grip,
			grade,
			uphill,
			heading,
			texture,
			noseWeight,
			offset,
			transmission,
		} = this;
		Object.assign(this, this.fresh(), {
			grip,
			grade,
			uphill,
			heading,
			texture,
			noseWeight,
			offset,
		});
		this.setupTransmission(transmission);
		this.travel = travel;
		this.rpm = idle + Math.abs(speed) * 145;
	}

	protected fresh(): Dynamics {
		return new Dynamics();
	}
	copy() {
		return Object.assign(this.fresh(), this);
	}

	// A demonstration has its own moving reference. The driver's selected
	// gearbox stays parked until a stationary handover.
	demoStep(speed: number, steer: number, bend: number, d: Dimensions) {
		const { gear, parkingBrake } = this;
		this.gear = undefined;
		this.parkingBrake = false;
		this.step(
			speed,
			{
				turn: 0,
				brake: false,
				slow: false,
				pedal: speed / pedalSpeed(speed),
			},
			steer,
			bend,
			d,
			true,
		);
		this.gear = gear;
		this.parkingBrake = parkingBrake;
	}

	// Contact is a hard stop in the exercises. Kick the sprung mass in
	// proportion to the incoming speed without moving either footprint.
	impact(speed: number) {
		const impulse = clamp(speed, -2.36, 2.36);
		this.pitchRate -= impulse * 0.079;
		this.verticalRate += impulse * 0.072;
		this.roughness = Math.min(1, Math.abs(impulse));
		this.traction = this.overrun = this.hitchForce = 0;
		this.longitudinal = this.lateral = 0;
	}

	step(
		speed: number,
		cmd: Command,
		steer: number,
		bend: number,
		d: Dimensions,
		attached: boolean,
	) {
		const l = this.loads(speed, steer, bend, d, attached);
		const next = this.gear
			? this.geared(speed, cmd, l)
			: this.governed(speed, cmd, l);
		this.settleForces(speed, next, l, d);
		return next;
	}

	// Everything that pushes or holds the rig back in its current position.
	protected loads(
		speed: number,
		steer: number,
		bend: number,
		d: Dimensions,
		attached: boolean,
	) {
		const k = Math.tan(steer) / d.wheelbase;
		const boxTurn = trailerRate(bend, k, d);
		// Project hitch speed onto the trailer. The box's translational and
		// yaw inertia are reflected to the car by kinetic energy equivalence.
		const ratio = Math.cos(bend) - d.overhang * k * Math.sin(bend);
		const defaults = trailerProfiles[d.trailerType ?? "box"].d;
		const car = carOf(d);
		this.tyreRadius = car.tyreRadius;
		const carMass = d.carMass ?? car.mass;
		const trailerMass = attached ? (d.mass ?? defaults.mass) : 0;
		const tongue = trailerMass * this.noseWeight;
		const slope = Math.sin(Math.atan(this.grade / 100));
		const heading = this.heading - this.uphill;
		const climbing = gravity * slope * Math.cos(heading);
		const trailerClimbing = gravity * slope * Math.cos(heading + bend);
		const size = body(d);
		// Approximate the yaw inertia of the loaded body by a uniform slab.
		const boxYawRadius =
			Math.hypot(d.width, size.boxFront + size.boxBack) / Math.sqrt(12);
		// Moving a load right reduces its speed during a right turn.
		const loadRatio = ratio - this.offset * boxTurn;
		const effectiveMass =
			carMass +
			trailerMass *
				(loadRatio ** 2 +
					(boxYawRadius * boxTurn) ** 2 +
					(this.noseWeight * d.drawbar * boxTurn) ** 2);
		const ratioDeriv = -Math.sin(bend) - d.overhang * k * Math.cos(bend);
		const turnDeriv = -ratio / d.drawbar;
		const massDeriv =
			2 *
			trailerMass *
			(loadRatio * (ratioDeriv - this.offset * turnDeriv) +
				boxYawRadius ** 2 * boxTurn * turnDeriv +
				(this.noseWeight * d.drawbar) ** 2 * boxTurn * turnDeriv);
		const grip = clamp(this.grip * this.footing, 0.35, 1);
		const friction = 0.81 * grip;
		// A balanced tandem has one effective steering centre. The two
		// axles scrub in opposite directions during a turn. Project the work
		// lost to scrub back onto the tow car's direction of travel.
		const tandemSpeed = Math.abs(axleOffset(d) * boxTurn);
		const slipAngle = tandemSpeed / Math.max(0.25, Math.abs(ratio));
		const scrub =
			(trailerMass - tongue) *
			gravity *
			tandemSpeed *
			Math.min(friction, 9 * slipAngle);
		const resistance = 1 + 0.12 * (this.texture - 1);
		const boxDrag = (trailerMass - tongue) * gravity * 0.016 * resistance;
		const frontLoad =
			0.55 * carMass * gravity - (tongue * gravity * d.overhang) / d.wheelbase;
		return {
			k,
			bend,
			boxTurn,
			ratio,
			carMass,
			trailerMass,
			effectiveMass,
			trailerClimbing,
			crossSlope: -gravity * slope * Math.sin(heading),
			trailerCrossSlope: -gravity * slope * Math.sin(heading + bend),
			gradeForce: carMass * climbing + trailerMass * trailerClimbing * ratio,
			// Nonholonomic kinetic-energy coupling: 1/2 (dM_eff/ds) v^2 resists
			// acceleration as straightening raises the trailer's reflected inertia.
			inertialForce: 0.5 * massDeriv * (boxTurn - k) * speed * speed,
			boxDrag,
			rolling:
				(carMass + tongue) *
					gravity *
					(0.013 + 0.014 * steer ** 2) *
					resistance +
				Math.abs(ratio) * boxDrag +
				scrub,
			driveLimit: Math.max(0, friction * frontLoad),
			carMaxBrakeForce: carMass * this.brakeStrength * 1.06,
			carBrakeLimit:
				Math.min(
					friction * gravity,
					(this.brakeStrength - 0.013 * gravity) * grip,
				) *
				(carMass + tongue),
			trailerBrakeLimit:
				attached && (d.braked ?? defaults.braked)
					? Math.min(friction * gravity, brakingDeceleration * 1.2 * grip) *
						(trailerMass - tongue)
					: 0,
		};
	}

	// The trailer pushes on its drawbar and so applies its own brakes.
	protected applyOverrun(speed: number, unbrakedNext: number, l: Loads) {
		const { ratio, trailerMass } = l;
		const reaction =
			trailerMass *
				(((unbrakedNext - speed) / dt) * ratio + l.trailerClimbing) +
			Math.sign(speed * ratio) * l.boxDrag;
		const gain = 24;
		const threshold = 80;
		const demand = Math.min(
			l.trailerBrakeLimit,
			(gain * Math.max(0, -reaction - threshold)) /
				(1 + gain * (l.carMass / l.effectiveMass) * ratio * ratio),
		);
		this.overrun =
			l.trailerBrakeLimit && speed * ratio > 0
				? this.overrun + ((demand - this.overrun) * dt) / 0.1
				: 0;
		return this.overrun * Math.abs(ratio);
	}

	// Automatic and manual gearboxes at manoeuvring speed.
	private geared(speed: number, cmd: Command, l: Loads) {
		const { effectiveMass, gradeForce, rolling, carBrakeLimit } = l;
		const power = this.power(
			speed,
			cmd,
			effectiveMass,
			l.driveLimit,
			gradeForce,
			rolling,
		);
		const driveDir = gearDirection(this.gear);
		// Only positive driving work loads the engine; engine braking does not.
		this.traction = Math.max(0, power * driveDir);
		const service = cmd.brake ? clamp(cmd.brakePedal ?? 1, 0, 1) : 0;
		const carBrake = Math.min(service * l.carMaxBrakeForce, carBrakeLimit);
		const stalledResistance =
			this.stalled && this.gear !== "N" ? 2000 * (1 - this.clutch) : 0;
		let holdBrake = 0;
		const automatic = this.transmission === "automatic";
		if (automatic) {
			if (!driveDir) {
				this.hillHold = 0;
			} else if (speed === 0 && (cmd.brake || this.parkingBrake)) {
				this.hillHold = 1.8;
			} else if (speed * driveDir > 0.01) {
				this.hillHold = 0;
			} else if (this.hillHold > 0 && speed * driveDir >= 0) {
				this.hillHold = Math.max(0, this.hillHold - dt);
				const holdFraction = clamp(this.hillHold / 0.35, 0, 1);
				const opposing = driveDir * gradeForce - power * driveDir;
				if (opposing > 0)
					holdBrake = Math.min(carBrakeLimit, holdFraction * opposing);
			}
		}
		// Static friction must hold at rest without reversing the rig.
		// In neutral, hills can overcome it and the wheels roll freely.
		const locked = this.gear === "P" || this.parkingBrake;
		const free =
			speed + (dt * (power - gradeForce - l.inertialForce)) / effectiveMass;
		const drag = rolling + carBrake + stalledResistance + holdBrake;
		const slowed = (force: number) =>
			locked ? 0 : towards(free, 0, (dt * force) / effectiveMass);
		let next = slowed(drag + this.applyOverrun(speed, slowed(drag), l));
		if (!automatic || !driveDir) return next;
		if (next === 0 && (cmd.brake || this.parkingBrake)) this.hillHold = 1.8;
		if (cmd.pedal) {
			// Prevent converter lag causing overspeed downhill. Engaging
			// the limiter on the move must still decelerate gradually.
			const limit = pedalSpeed(driveDir, cmd.slow);
			const permitted = Math.max(limit, speed * driveDir - 1.55 * dt);
			if (next * driveDir > permitted) next = driveDir * permitted;
		}
		return next;
	}

	// Assisted driving: the pedal asks for a walking speed in either direction.
	private governed(speed: number, cmd: Command, l: Loads) {
		const { effectiveMass, gradeForce, rolling } = l;
		const pedal = clamp(cmd.pedal, -1, 1);
		const target = pedal * pedalSpeed(pedal, cmd.slow);
		const stop = cmd.brake || speed * target < 0;
		const margin = Math.abs(target) - Math.abs(speed);
		this.driveLoad = 0;
		if (stop || !pedal || margin < 0 || this.parkingBrake) {
			this.traction = 0;
			// A direction change first brakes to a true stop. Releasing
			// the drive key retains a gentler parking-speed automatic brake.
			// Service braking scales pedal effort to tow-car brake force and
			// clamps at tyre adhesion rather than pre-scaling light pedals.
			const service =
				stop || this.parkingBrake
					? this.parkingBrake
						? 1
						: clamp(cmd.brakePedal ?? 1, 0, 1)
					: (!pedal ? 1.85 : 1.55) / brakingDeceleration;
			const drag =
				rolling + Math.min(service * l.carMaxBrakeForce, l.carBrakeLimit);
			const free =
				speed - (dt * (gradeForce + l.inertialForce)) / effectiveMass;
			const goal = stop || this.parkingBrake ? 0 : target;
			const slowed = (force: number) =>
				towards(free, goal, (dt * force) / effectiveMass);
			return slowed(drag + this.applyOverrun(speed, slowed(drag), l));
		}
		this.overrun = 0;
		// Clutch take-up and a soft approach to the manoeuvring speed
		// governor. A given tractive force accelerates the solo car sooner.
		// Estimate 55% of the car's normal load on the driven wheels.
		const slopeLoad = Math.max(0, Math.sign(pedal) * gradeForce);
		const force = Math.min(
			l.driveLimit,
			launchForce,
			launchForce * (cmd.slow ? 0.58 : 1) * (0.36 + 0.64 * Math.abs(pedal)) +
				slopeLoad,
		);
		const balance = rolling + slopeLoad;
		const demand = Math.min(
			force,
			balance + (force - balance) * Math.min(1, Math.sqrt(margin / 0.22)),
		);
		// Start at clutch bite so even a short tap produces motion. Only
		// the torque in excess of rolling resistance accelerates the rig.
		this.traction = Math.max(this.traction, rolling);
		this.traction += ((demand - this.traction) * dt) / 0.1;
		this.traction = Math.min(this.traction, l.driveLimit);
		const a =
			Math.max(
				0,
				this.traction -
					rolling -
					Math.sign(pedal) * (gradeForce + l.inertialForce),
			) / effectiveMass;
		return towards(speed, target, dt * a);
	}

	// Forces in the hitch, engine load and body movement after the speed is known.
	protected settleForces(speed: number, next: number, l: Loads, d: Dimensions) {
		const { k, bend, ratio, trailerMass } = l;
		const v = (speed + next) / 2;
		this.longitudinal = (next - speed) / dt;
		const [lateral, trailerLateral] = this.cornering(v, l);
		this.lateral = lateral;
		this.crossSlope = l.crossSlope;
		this.trailerCrossSlope = l.trailerCrossSlope;
		// Differentiate the projected hitch speed with respect to both bend
		// and curvature. A fresh pose establishes its own steering baseline.
		const curvatureRate = (k - (this.previousCurvature ?? k)) / dt;
		this.previousCurvature = k;
		const bendRate = v * (l.boxTurn - k);
		const ratioRate =
			-(Math.sin(bend) + d.overhang * k * Math.cos(bend)) * bendRate -
			d.overhang * Math.sin(bend) * curvatureRate;
		const trailerAcceleration = this.longitudinal * ratio + v * ratioRate;
		const reaction =
			trailerMass * (trailerAcceleration + l.trailerClimbing) +
			Math.sign(v * ratio) * l.boxDrag;
		// During the fractional final braking step, overrun cannot apply
		// more braking than the trailer's remaining compression warrants.
		this.overrun = Math.min(this.overrun, Math.max(0, -reaction));
		this.hitchForce = reaction + this.overrun;
		const requestedLoad = Math.min(
			1,
			Math.max(this.gear ? this.driveLoad : 0, this.traction / launchForce),
		);
		this.load += ((requestedLoad - this.load) * dt) / 0.085;
		if (!this.gear) this.assistedRevs(next);
		this.travel += v * dt;
		this.suspension(v, d, trailerMass, trailerAcceleration, trailerLateral);
	}

	// Sideways acceleration of car and trailer when the wheels roll without slip.
	protected cornering(v: number, l: Loads) {
		return [
			v * v * l.k + l.crossSlope,
			v * v * l.ratio * l.boxTurn + l.trailerCrossSlope,
		];
	}

	protected assistedRevs(speed: number) {
		const geared =
			(Math.abs(speed) * (speed < 0 ? ratios.R : ratios[1])) /
			(this.tyreRadius * radiansPerRpm);
		const revs =
			Math.max(idle + Math.abs(speed) * 115, geared) + this.load * 480;
		this.rpm += ((revs - this.rpm) * dt) / (revs > this.rpm ? 0.1 : 0.19);
	}

	private suspension(
		v: number,
		d: Dimensions,
		trailerMass: number,
		trailerAcceleration: number,
		trailerLateral: number,
	) {
		// Dynamic wheel input fades at walking pace to leave the static
		// chassis level with the planar parking ground.
		const amplitude =
			this.texture * this.surface * Math.min(1, Math.abs(v) / 0.55);
		const car = carOf(d);
		const carMass = d.carMass ?? car.mass;
		const height = d.height ?? trailerProfiles[d.trailerType ?? "box"].d.height;
		const centreHeight = 0.79 + 0.17 * (height - trailerProfiles.box.d.height);
		const front = this.travel + d.wheelbase;
		const back = this.travel;
		const frontL = amplitude * road(front, -1);
		const frontR = amplitude * road(front, 1);
		const rearL = amplitude * road(back, -1);
		const rearR = amplitude * road(back, 1);
		const rearHeight = (rearL + rearR) / 2;
		const frontHeight = (frontL + frontR) / 2;
		const surfaceRoll = (frontR + rearR - frontL - rearL) / (4 * car.halfTrack);
		const texture =
			Math.min(amplitude, 1) *
			Math.min(1, (Math.abs(frontL - rearL) + Math.abs(frontR - rearR)) * 65);
		this.roughness += ((texture - this.roughness) * dt) / 0.055;

		// Axle load transfer with estimated centre-of-mass heights and
		// combined spring rates per axle. Positive pitch raises the nose,
		// positive roll lowers the left side. Heave is at the rear axle.
		const tongueRelief =
			(trailerMass * trailerAcceleration * centreHeight -
				this.hitchForce * ballHeight) /
				d.drawbar -
			trailerMass * gravity * this.noseWeight;
		const transfer =
			(carMass * this.longitudinal * car.centreHeight +
				this.hitchForce * ballHeight -
				tongueRelief * d.overhang) /
			d.wheelbase;
		const rear = rearHeight - (transfer - tongueRelief) / 53000;
		const nose = frontHeight + transfer / 57000;
		const pitch = (nose - rear) / d.wheelbase;
		const roll =
			surfaceRoll +
			(carMass * this.lateral * car.centreHeight) / car.rollStiffness;
		this.eqHeave = rear;
		this.eqPitch = pitch;
		this.eqRoll = roll;
		this.verticalRate = springRate(
			this.heave,
			this.verticalRate,
			rear,
			1.55,
			0.72,
		);
		this.pitchRate = springRate(this.pitch, this.pitchRate, pitch, 1.7, 0.71);
		this.rollRate = springRate(this.roll, this.rollRate, roll, 1.5, 0.74);
		this.heave += this.verticalRate * dt;
		this.pitch += this.pitchRate * dt;
		this.roll += this.rollRate * dt;

		if (!trailerMass) {
			this.trailerHeave = this.trailerPitch = this.trailerRoll = 0;
			this.trailerVerticalRate = this.trailerRollRate = 0;
			this.eqTrailerHeave = this.eqTrailerRoll = 0;
			return;
		}
		const axle = back - d.overhang - d.drawbar;
		const span = axleOffset(d);
		const surface = (side: number) =>
			span
				? (road(axle + span, side) + road(axle - span, side)) / 2
				: road(axle, side);
		const left = amplitude * surface(-1);
		const right = amplitude * surface(1);
		const boxHeight = (left + right) / 2 - tongueRelief / 61000;
		const boxRoll =
			(right - left) / (2 * trailerHalfTrack(d)) +
			(trailerMass * (trailerLateral * centreHeight - this.offset * gravity)) /
				87000;
		this.eqTrailerHeave = boxHeight;
		this.eqTrailerRoll = boxRoll;
		this.trailerVerticalRate = springRate(
			this.trailerHeave,
			this.trailerVerticalRate,
			boxHeight,
			2.25,
			0.54,
		);
		this.trailerRollRate = springRate(
			this.trailerRoll,
			this.trailerRollRate,
			boxRoll,
			2.05,
			0.61,
		);
		this.trailerHeave += this.trailerVerticalRate * dt;
		this.trailerRoll += this.trailerRollRate * dt;
		// Constrain the height at the tow ball while the two axles bounce
		// independently. The trailer pivots about its axle.
		const ball = this.heave - d.overhang * Math.sin(this.pitch);
		this.trailerPitch = Math.asin(
			clamp((ball - this.trailerHeave) / d.drawbar, -1, 1),
		);
	}
}
