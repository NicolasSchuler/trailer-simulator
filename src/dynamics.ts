import { Gearbox, idle } from "./drivetrain.ts";
import { trailerProfiles } from "./profile.ts";
import {
	axleOffset,
	body,
	brakingDeceleration,
	carHalfTrack,
	carTyreRadius,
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

export class Dynamics extends Gearbox {
	grip = 1;
	grade = 0; // rise per 100 m towards negative Z
	heading = 0;
	texture = 1;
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

	private travel = 0;
	private previousCurvature: number | undefined = undefined;
	private traction = 0;
	private overrun = 0;
	private verticalRate = 0;
	private pitchRate = 0;
	private rollRate = 0;
	private trailerVerticalRate = 0;
	private trailerRollRate = 0;

	// Continue rendering the brief suspension and engine run-down at rest.
	get active() {
		return (
			(!this.stalled && Math.abs(this.rpm - idle) > 0.5) ||
			this.load > 0.001 ||
			this.roughness > 0.001 ||
			(this.noseWeight === 0.05 &&
				this.offset === 0 &&
				this.grade === 0 &&
				Math.abs(this.heave) +
					Math.abs(this.pitch) +
					Math.abs(this.roll) +
					Math.abs(this.trailerHeave) +
					Math.abs(this.trailerRoll) >
					0.00003) ||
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
		const { grip, grade, heading, texture, noseWeight, offset, transmission } =
			this;
		Object.assign(this, new Dynamics(), {
			grip,
			grade,
			heading,
			texture,
			noseWeight,
			offset,
		});
		this.setupTransmission(transmission);
		this.travel = travel;
		this.rpm = idle + Math.abs(speed) * 145;
	}

	copy() {
		return Object.assign(new Dynamics(), this);
	}

	// A demonstration has its own moving reference. The driver's selected
	// gearbox stays parked until a stationary handover.
	demoStep(steer: number, bend: number, d: Dimensions) {
		const { gear, parkingBrake } = this;
		this.gear = undefined;
		this.parkingBrake = false;
		this.step(
			-1,
			{ turn: 0, brake: false, slow: false, pedal: -1 / 1.08 },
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
		const k = Math.tan(steer) / d.wheelbase;
		const boxTurn = trailerRate(bend, k, d);
		// Project hitch speed onto the trailer. The box's translational and
		// yaw inertia are reflected to the car by kinetic energy equivalence.
		const ratio = Math.cos(bend) - d.overhang * k * Math.sin(bend);
		const defaults = trailerProfiles[d.trailerType ?? "box"].d;
		const carMass = d.carMass ?? defaults.carMass;
		const trailerMass = attached ? (d.mass ?? defaults.mass) : 0;
		const tongue = trailerMass * (this.noseWeight - 0.05);
		const slope = Math.sin(Math.atan(this.grade / 100));
		const climbing = gravity * slope * Math.cos(this.heading);
		const trailerClimbing = gravity * slope * Math.cos(this.heading + bend);
		const gradeForce =
			carMass * climbing + trailerMass * trailerClimbing * ratio;
		const braked = attached && (d.braked ?? defaults.braked);
		const size = body(d);
		// Approximate the yaw inertia of the loaded body by a uniform slab.
		const boxYawRadius =
			Math.hypot(d.width, size.boxFront + size.boxBack) / Math.sqrt(12);
		// Moving a load right reduces its speed during a right turn.
		const effectiveMass =
			carMass +
			trailerMass *
				((ratio - this.offset * boxTurn) ** 2 +
					(boxYawRadius * boxTurn) ** 2 +
					((this.noseWeight - 0.05) * d.drawbar * boxTurn) ** 2);
		const grip = clamp(this.grip, 0.35, 1);
		const friction = 0.81 * grip;
		// A balanced tandem has one effective steering centre. The two
		// axles scrub in opposite directions during a turn. Project the work
		// lost to scrub back onto the tow car's direction of travel.
		const slip = Math.abs(axleOffset(d) * boxTurn);
		const scrub = trailerMass * gravity * slip * Math.min(friction, 2.4 * slip);
		const resistance = 1 + 0.12 * (this.texture - 1);
		const boxDrag = (trailerMass - tongue) * gravity * 0.016 * resistance;
		const rolling =
			(carMass + tongue) * gravity * (0.013 + 0.014 * steer ** 2) * resistance +
			Math.abs(ratio) * boxDrag +
			scrub;
		const pedal = clamp(cmd.pedal, -1, 1);
		const target = pedal * (cmd.slow ? 0.42 : pedal > 0 ? 2.36 : 1.08);
		const stop = cmd.brake || speed * target < 0;
		const margin = Math.abs(target) - Math.abs(speed);
		const frontLoad =
			0.55 * carMass * gravity - (tongue * gravity * d.overhang) / d.wheelbase;
		const driveLimit = Math.max(0, friction * frontLoad);
		let next = speed;

		if (this.gear) {
			const power = this.power(
				speed,
				cmd,
				effectiveMass,
				driveLimit,
				gradeForce,
				rolling,
			);
			this.traction = Math.abs(power);
			const service = cmd.brake ? clamp(cmd.brakePedal ?? 1, 0, 1) : 0;
			const rate = brakingDeceleration * grip * service;
			const demand = Math.min(
				friction * (trailerMass - tongue) * gravity,
				Math.max(0, trailerMass * rate * ratio - boxDrag) * 0.82,
			);
			this.overrun =
				braked && speed > 0
					? this.overrun + ((demand - this.overrun) * dt) / 0.1
					: 0;
			const carBrake = Math.min(
				friction * (carMass + tongue) * gravity,
				Math.max(0, rate * effectiveMass - this.overrun * ratio),
			);
			const stalledResistance =
				this.stalled && this.gear !== "N" ? 2000 * (1 - this.clutch) : 0;
			// Static friction must hold at rest without reversing the rig.
			// In neutral, hills can overcome it and the wheels roll freely.
			const free = speed + (dt * (power - gradeForce)) / effectiveMass;
			const drag =
				rolling + this.overrun * ratio + carBrake + stalledResistance;
			// A shift from second into neutral must not instantly remove speed.
			const maximum = Math.max(Math.abs(speed), this.gear === "2" ? 3.8 : 2.36);
			next =
				this.gear === "P" || this.parkingBrake
					? 0
					: clamp(
							towards(free, 0, (dt * drag) / effectiveMass),
							-maximum,
							maximum,
						);
			if (
				this.transmission === "automatic" &&
				(this.gear === "D" || this.gear === "R") &&
				pedal
			) {
				const direction = this.gear === "D" ? 1 : -1;
				// Retain the brake on a hill start until the converter can
				// carry the load, within the available tyre force.
				if (
					speed * direction >= 0 &&
					next * direction < 0 &&
					direction * gradeForce + rolling <= driveLimit
				)
					next = 0;
				// Prevent converter lag causing overspeed downhill. Engaging
				// the limiter on the move must still decelerate gradually.
				const limit = cmd.slow ? 0.42 : direction < 0 ? 1.08 : 2.36;
				const permitted = Math.max(limit, speed * direction - 1.55 * dt);
				if (next * direction > permitted) next = direction * permitted;
			}
		} else if (stop || !pedal || margin < 0 || this.parkingBrake) {
			this.traction = 0;
			// A direction change first brakes to a true stop. Releasing
			// the drive key retains a gentler parking-speed automatic brake.
			// A lower grip budget limits firm braking. Gentle automatic
			// braking on lift-off is unchanged until it meets that limit.
			const limit = brakingDeceleration * grip;
			const rate = stop
				? limit * clamp(cmd.brakePedal ?? 1, 0, 1)
				: Math.min(limit, !pedal ? 1.85 : 1.55);
			// Forward compression builds the trailer's overrun brake with a
			// delay. The reverse release leaves the braking to the car.
			const demand = Math.min(
				friction * (trailerMass - tongue) * gravity,
				0.82 * Math.max(0, trailerMass * rate * ratio - boxDrag),
			);
			this.overrun =
				braked && speed > 0
					? this.overrun + ((demand - this.overrun) * dt) / 0.1
					: 0;
			// The driver modulates the tow car's brake to maintain the
			// requested deceleration, limited by available tyre force.
			const passive = rolling + this.overrun * ratio;
			const carBrake = clamp(
				rate * effectiveMass - passive,
				0,
				friction * (carMass + tongue) * gravity,
			);
			next = towards(
				speed,
				stop ? 0 : target,
				(dt * Math.max(0, carBrake + passive + Math.sign(speed) * gradeForce)) /
					effectiveMass,
			);
		} else {
			this.overrun = 0;
			// Clutch take-up and a soft approach to the manoeuvring speed
			// governor. A given tractive force accelerates the solo car sooner.
			// Estimate 55% of the car's normal load on the driven wheels.
			const slopeLoad = Math.max(0, Math.sign(pedal) * gradeForce);
			const force = Math.min(
				driveLimit,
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
			this.traction = Math.min(this.traction, driveLimit);
			const a =
				Math.max(0, this.traction - rolling - Math.sign(pedal) * gradeForce) /
				effectiveMass;
			next = towards(speed, target, dt * a);
		}

		const v = (speed + next) / 2;
		this.longitudinal = (next - speed) / dt;
		this.lateral = v * v * k;
		// Differentiate the projected hitch speed with respect to both bend
		// and curvature. A fresh pose establishes its own steering baseline.
		const curvatureRate = (k - (this.previousCurvature ?? k)) / dt;
		this.previousCurvature = k;
		const bendRate = v * (boxTurn - k);
		const ratioRate =
			-(Math.sin(bend) + d.overhang * k * Math.cos(bend)) * bendRate -
			d.overhang * Math.sin(bend) * curvatureRate;
		const trailerAcceleration = this.longitudinal * ratio + v * ratioRate;
		const reaction =
			trailerMass * (trailerAcceleration + trailerClimbing) +
			Math.sign(v * ratio) * boxDrag;
		// During the fractional final braking step, overrun cannot apply
		// more braking than the trailer's remaining compression warrants.
		this.overrun = Math.min(this.overrun, Math.max(0, -reaction));
		this.hitchForce = reaction + this.overrun;
		const requestedLoad = Math.min(
			1,
			Math.max(this.throttle, this.traction / launchForce),
		);
		this.load += ((requestedLoad - this.load) * dt) / 0.085;
		const geared =
			(Math.abs(next) * (next < 0 ? 17.8 : 16) * 60) / (tau * carTyreRadius);
		const revs =
			Math.max(idle + Math.abs(next) * 115, geared) + this.load * 480;
		if (!this.gear)
			this.rpm += ((revs - this.rpm) * dt) / (revs > this.rpm ? 0.1 : 0.19);
		this.travel += v * dt;
		this.suspension(
			v,
			d,
			trailerMass,
			trailerAcceleration,
			v * v * ratio * boxTurn,
		);
		return next;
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
		const amplitude = this.texture * Math.min(1, Math.abs(v) / 0.55);
		const carMass = d.carMass ?? trailerProfiles.box.d.carMass;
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
		const surfaceRoll = (frontR + rearR - frontL - rearL) / (4 * carHalfTrack);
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
			trailerMass * gravity * (this.noseWeight - 0.05);
		const transfer =
			(carMass * this.longitudinal * 0.54 +
				this.hitchForce * ballHeight -
				tongueRelief * d.overhang) /
			d.wheelbase;
		const rear = rearHeight - (transfer - tongueRelief) / 53000;
		const nose = frontHeight + transfer / 57000;
		const pitch = (nose - rear) / d.wheelbase;
		const roll = surfaceRoll + (carMass * this.lateral * 0.54) / 105000;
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
