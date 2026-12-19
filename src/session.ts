import { Corrections, evaluate, maxKerbGap } from "./assessment.ts";
import { Challenge, type ChallengePlan } from "./challenge.ts";
import type { Course, Route, Sample } from "./course.ts";
import {
	collision,
	dockError,
	nearest,
	route,
	straightMarkerHalfLength,
} from "./course.ts";
import { DriveLog, driveAdvice, drivingRoute } from "./drive.ts";
import { Dynamics } from "./dynamics.ts";
import {
	blocked,
	coneContact,
	detachedContact,
	parkedCars,
	type Traffic,
} from "./parking.ts";
import { Procedure } from "./procedure.ts";
import type { Dimensions, Rig } from "./rig.ts";
import {
	advance,
	angle,
	axle,
	brakingDeceleration,
	clamp,
	dt,
	handwheelDegrees,
	lock,
	rad,
	stationaryWheels,
	type WheelTravel,
	wheelTravel,
} from "./rig.ts";
import { Steering } from "./steering.ts";
import { Encounter, type RoadUsers } from "./traffic.ts";
import { yardAdvice, yardContact, yardRoute } from "./yard.ts";

export interface Command {
	clutch?: number;
	brakePedal?: number;
	pedal: number;
	brake: boolean;
	slow: boolean;
	turn: number;
	steerTo?: number;
	source?: "pointer" | "stick" | "centre" | "wheel";
}
interface Snapshot {
	elapsed: number;
	encounter: Encounter;
	pose: Rig;
	wheels: WheelTravel;
	steer: number;
	distance: number;
	counter: Corrections;
	direction: number;
	indicator: number;
	cancelDirection: number;
	log: DriveLog;
	strikes: number;
}
export class Session {
	challenge?: Challenge;
	procedureErrors = 0;
	elapsed = 0;
	encounter: Encounter;
	course: Course;
	d: Dimensions;
	route: Route;
	pose: Rig;
	readonly steering = new Steering();
	readonly dynamics = new Dynamics();
	get steer() {
		return this.steering.angle;
	}
	set steer(value: number) {
		this.steering.reset(value);
	}
	speed = 0;
	distance = 0;
	wheels = stationaryWheels();
	private demoWheels = [stationaryWheels()];
	direction = 0;
	counter = new Corrections();
	log = new DriveLog();
	parkedVehicles: ReturnType<typeof parkedCars>;
	get corrections() {
		return this.counter.count;
	}
	failed = false;
	get inYard() {
		return this.course === "point" || this.course === "recover";
	}
	get inspecting() {
		return this.course === "prepare";
	}
	look = 0;
	indicator = 0;
	cancelDirection = 0;
	toggleIndicator(side: number) {
		this.indicator = this.indicator === side ? 0 : side;
		this.cancelDirection = 0;
	}
	private checkStalk() {
		// Approximate the steering-column cam. Arm only after turning into
		// the selected side. Small corrections and hazards stay latched.
		const side = this.indicator;
		if (side !== -1 && side !== 1) {
			this.cancelDirection = 0;
			return;
		}
		const degrees = side * handwheelDegrees(this.steer);
		if (degrees >= 85) this.cancelDirection = side;
		if (this.cancelDirection === side && degrees <= 18)
			this.toggleIndicator(side);
	}
	readonly assessed: boolean;
	spotterRequested: boolean;
	contact = "";
	blockedDirection = 0;
	strikes = 0;
	attached = true;
	couplingProgress = 1;
	watching = false;
	playhead = 0;
	playing = false;
	outcome = "";
	rigWork = false;
	brakeTest = false;
	brakeStarted = false;
	brakeHeld = false;
	// A Guided warning can pause the simulation at speed. When resuming,
	// hold the pedals until the driver deliberately takes control.
	instructorBrake = false;
	procedure: Procedure;
	history: Snapshot[] = [];
	historyClock = 0;
	constructor(
		course: Course,
		d: Dimensions,
		traffic: Traffic = "clear",
		assessed = false,
		roadUsers: RoadUsers = "off",
		plan?: ChallengePlan,
	) {
		if (plan && course === "corner") this.challenge = new Challenge(plan, d);
		this.encounter = new Encounter(
			course === "drive" ? roadUsers : "off",
			traffic,
		);
		this.assessed = assessed;
		this.spotterRequested =
			!!this.challenge || !assessed || course !== "corner";
		this.parkedVehicles = this.challenge?.cars ?? parkedCars(course, traffic);
		this.course = course;
		this.d = d;
		this.route =
			this.challenge?.route ??
			(this.inYard
				? yardRoute(course, d)
				: course === "drive"
					? drivingRoute(d)
					: route(course, d));
		this.pose = this.route.start;
		this.attached = course !== "couple";
		this.rigWork = course === "uncouple";
		this.procedure = new Procedure(course === "couple");
		this.direction = this.route.direction;
		this.challenge?.tick(this);
	}
	// Removing a foot brake at rest can cause creep or roll on a grade.
	get pauseOnControlLoss() {
		const { gear, parkingBrake } = this.dynamics;
		return !!(
			this.speed ||
			this.playing ||
			(gear && gear !== "P" && !parkingBrake)
		);
	}
	get gear() {
		if (
			!this.watching &&
			!this.rigWork &&
			!this.inspecting &&
			!this.outcome &&
			this.dynamics.gear
		)
			return this.dynamics.gear;
		return this.rigWork || this.outcome || this.inspecting
			? "P"
			: this.direction < 0
				? "R"
				: "D";
	}
	// A coasting vehicle can roll against the selected gear on a slope.
	// Only predict a gear change once actual travel has stopped.
	get travelDirection() {
		if (this.speed) return Math.sign(this.speed);
		const gear = this.gear;
		if (gear === "R") return -1;
		if (gear === "D" || gear === "1" || gear === "2") return 1;
		return this.direction || this.route.direction;
	}
	get canDemo() {
		return (
			!this.challenge &&
			this.course === "corner" &&
			!this.assessed &&
			!this.outcome
		);
	}
	get canRewind() {
		return (
			!this.assessed &&
			!this.outcome &&
			!this.rigWork &&
			!this.brakeTest &&
			!this.inspecting
		);
	}
	get bend() {
		return angle(this.pose.trailer - this.pose.yaw);
	}
	get end() {
		return this.route.path.length - 1;
	}
	get result() {
		if (this.challenge) return this.challenge.result(this.pose);
		return evaluate(this.pose, this.d, this.course, this.route);
	}
	get dock() {
		return dockError(this.pose, this.route.target, this.d);
	}
	contactAt(p: Rig) {
		if (this.challenge) return this.challenge.contact(p, this.encounter.actors);
		if (this.inYard) return yardContact(p, this.d);
		return (
			collision(p, this.d, this.attached) ||
			blocked(p, this.d, this.parkedVehicles, this.attached) ||
			(!this.attached
				? detachedContact(p, this.d, this.route.target)
				: this.course === "straight"
					? coneContact(p, this.d, this.route.target)
					: "")
		);
	}
	get parked() {
		return this.attached ? axle(this.pose, this.d) : this.route.target;
	}
	// Smoothly ease the trailer onto the tow ball over 0.4 s after coupling.
	get trailerPose() {
		if (!this.attached) return this.route.target;
		const coupled = axle(this.pose, this.d);
		if (this.couplingProgress >= 1) return coupled;
		const u = clamp(this.couplingProgress, 0, 1);
		const t = u * u * (3 - 2 * u);
		const start = this.route.target;
		return {
			x: start.x + (coupled.x - start.x) * t,
			z: start.z + (coupled.z - start.z) * t,
			yaw: start.yaw + angle(coupled.yaw - start.yaw) * t,
		};
	}
	get nearHitch() {
		return (
			this.course === "couple" &&
			!this.outcome &&
			!this.contact &&
			!this.rigWork &&
			!this.attached &&
			!this.speed &&
			Math.abs(this.dock.lateral) < 0.14 &&
			this.dock.back >= -1e-8 &&
			this.dock.back < 0.17 &&
			Math.abs(angle(this.pose.yaw)) < 14 * rad
		);
	}
	stepOut() {
		if (!this.nearHitch) return false;
		this.rigWork = true;
		this.dynamics.pauseDrive();
		this.dynamics.reset(0, this.distance);
		this.steering.reset(this.steer);
		return true;
	}
	get sample() {
		// Until the driver moves, preserve the exact sample from the demo,
		// even when it falls between two points of the live nearest-path search.
		const example = this.route.path[Math.round(this.playhead)];
		return this.pose === example ? example : nearest(this.pose, this.route);
	}
	get goalSteering() {
		return this.steeringFor(this.sample);
	}
	steeringFor(t: Sample) {
		if (this.pose === t || !this.attached || this.inYard) return t.steer;
		const lateral = lateralDistance(this.pose, t);
		if (this.route.direction > 0) {
			// Curvature feedback per metre of cross-track error and per radian
			// of heading error. This changes only the suggested handwheel angle.
			const correction = 0.11 * lateral + 0.63 * angle(this.pose.yaw - t.yaw);
			return clamp(
				Math.atan(Math.tan(t.steer) - this.d.wheelbase * correction),
				-lock,
				lock,
			);
		}
		const a = angle(this.bend - (t.trailer - t.yaw));
		const heading = angle(this.pose.trailer - t.trailer);
		return clamp(
			t.steer - 1.82 * a - 1.03 * heading + 0.19 * lateral,
			-lock,
			lock,
		);
	}
	demo(index: number) {
		if (!this.canDemo) return;
		this.watching = true;
		this.contact = "";
		this.blockedDirection = 0;
		this.instructorBrake = false;
		this.direction = this.route.direction;
		this.playhead = clamp(index, 0, this.end);
		const i = Math.round(this.playhead);
		// Cache the wheel readings at each visited point for arbitrary seeks.
		const path = this.route.path;
		for (let j = this.demoWheels.length; j <= i; j++) {
			const start = path[j - 1],
				end = path[j];
			this.demoWheels.push(
				wheelTravel(
					this.demoWheels[j - 1],
					start,
					end,
					start.distance - end.distance,
					this.d,
					true,
				),
			);
		}
		this.wheels = this.demoWheels[i];
		this.pose = this.route.path[i];
		this.distance = -this.route.path[i].distance;
		this.steer = this.route.path[i].steer;
		this.speed = this.playing ? -1 : 0;
		if (this.playing) {
			this.steering.rate =
				(path[Math.min(i + 1, this.end)].steer -
					path[Math.max(0, i - 1)].steer) /
				0.04;
		} else this.dynamics.reset(0, this.distance);
		if (i === this.end) {
			this.playing = false;
			this.speed = 0;
			this.steering.rate = 0;
			this.dynamics.reset(0, this.distance);
		}
	}
	pauseAt(moment: "turnIn" | "follow" | "align") {
		if (!this.canDemo) return;
		const distance = this.route[moment];
		this.playing = false;
		this.demo(
			this.route.path.findIndex((sample) => sample.distance >= distance),
		);
	}
	takeOver() {
		if (!this.canDemo || !this.watching) return;
		if (this.playhead > 0) this.counter.tick(-0.01);
		this.watching = false;
		this.playing = false;
		this.speed = 0;
		this.steering.reset(this.steer);
		this.dynamics.reset(0, this.distance);
		this.history = [];
	}
	rewind() {
		if (!this.canRewind) return;
		this.instructorBrake = false;
		if (this.watching) {
			this.demo(this.playhead - 150);
			return;
		}
		const n = Math.max(0, this.history.length - 30);
		const old = this.history[n];
		if (old) Object.assign(this, old);
		this.history.length = n;
		this.historyClock = 0;
		this.speed = 0;
		this.steering.reset(this.steer);
		this.dynamics.reset(0, this.distance);
		this.contact = "";
		this.outcome = "";
	}
	handleProcedure(item: string) {
		if (this.outcome || !this.rigWork) return;
		if (!this.procedure.choose(item)) {
			this.procedureErrors++;
			if (this.assessed)
				this.procedure.feedback = "Check the sequence and try again.";
			return;
		}
		if (!this.attached && this.procedure.done.has("Engage coupling")) {
			this.attached = true;
			this.couplingProgress = 0;
			this.pose = { ...this.pose, trailer: this.route.target.yaw };
		}
		if (!this.procedure.complete) return;
		this.rigWork = false;
		if (this.course === "uncouple") {
			this.attached = false;
			this.couplingProgress = 1;
			this.outcome = "Trailer disconnected";
		} else {
			this.couplingProgress = 1;
			this.brakeTest = true;
			this.dynamics.pauseDrive();
			this.direction = 1;
			this.steer = 0;
			this.history = [];
		}
	}
	fail(reason: string) {
		this.outcome = reason;
		this.failed = true;
		this.speed = 0;
	}
	// Parked in Solo or reviewing a result. Let the revs and suspension
	// settle without accepting controls or advancing the assessment.
	settle() {
		this.dynamics.pauseDrive();
		if (!this.dynamics.active) return;
		this.dynamics.step(
			0,
			{ pedal: 0, brake: false, slow: false, turn: 0 },
			this.steer,
			this.bend,
			this.d,
			this.attached,
		);
	}
	tick(c: Command) {
		if (this.outcome) return this.settle();
		if (!this.watching) this.elapsed += dt;
		if (this.couplingProgress < 1)
			this.couplingProgress = Math.min(1, this.couplingProgress + dt / 0.4);
		if (this.rigWork || this.inspecting) return;
		if (this.instructorBrake) {
			if (c.brake || c.pedal) this.instructorBrake = false;
			else c = { ...c, brake: true, brakePedal: 1, slow: true, clutch: 1 };
		}
		if (!this.spotterRequested && (c.pedal < 0 || this.dynamics.gear))
			c = { ...c, pedal: 0, brake: true, brakePedal: 1 };
		if (this.course === "drive") {
			this.log.tick(
				this.pose,
				this.d,
				this.speed,
				this.indicator,
				dt,
				this.look,
			);
			const violation = this.encounter.step(
				this.pose,
				this.d,
				this.speed,
				this.log,
				dt,
			);
			if (this.log.missed || violation) {
				if (violation.startsWith("Contact")) {
					this.contact = violation;
					this.strikes++;
					this.dynamics.impact(this.speed);
				}
				this.fail(violation || this.log.missed);
				return;
			}
			if (
				!this.speed &&
				driveAdvice(this.pose, this.d, this.route, this.log).done
			) {
				this.outcome = "Road exercise complete";
				return;
			}
		}
		if (this.watching) {
			if (this.playing) {
				this.demo(this.playhead + dt / 0.02);
				// The instructor follows the recorded path. Feed the same speed into
				// the running gear without letting the pedals move the recording.
				if (this.playing) this.dynamics.demoStep(this.steer, this.bend, this.d);
			}
			return;
		}
		this.steering.step(c, this.speed, this.attached ? this.bend : 0);
		this.checkStalk();
		if (this.challenge) {
			this.challenge.tick(this);
			if (this.outcome) return;
		}
		if (this.contact) {
			const gearDirection =
				this.dynamics.gear === "R"
					? -1
					: this.dynamics.gear === "D" ||
							this.dynamics.gear === "1" ||
							this.dynamics.gear === "2"
						? 1
						: 0;
			const intent = Math.sign(c.pedal) || (c.brake ? 0 : gearDirection);
			let isBlocked = intent === this.blockedDirection;
			if (this.contact === "Hitch angle limit" && intent) {
				const probe = advance(this.pose, this.steer, intent * 0.005, this.d);
				const probeBend = Math.abs(angle(probe.trailer - probe.yaw));
				isBlocked =
					probeBend >= Math.abs(this.bend) - 1e-9 &&
					this.contactAt(probe) === "Hitch angle limit";
			}
			if (isBlocked) {
				this.dynamics.step(
					0,
					{ ...c, pedal: 0, brake: true },
					this.steer,
					this.bend,
					this.d,
					this.attached,
				);
				return;
			}
		}
		if (this.brakeTest) {
			if (!c.brake) this.brakeStarted = false;
			if (c.brake && !this.brakeHeld)
				this.brakeStarted = this.speed * 3.6 >= 5 && this.speed * 3.6 <= 8;
			this.brakeHeld = c.brake;
		}
		this.dynamics.heading = this.pose.yaw;
		const nextSpeed = this.dynamics.step(
			this.speed,
			c,
			this.steer,
			this.attached ? this.bend : 0,
			this.d,
			this.attached,
		);
		const step = (this.speed + nextSpeed) * 0.5 * dt;
		this.speed = nextSpeed;
		if (step === 0) return;
		const p = advance(this.pose, this.steer, step, this.d);
		if (!this.attached) p.trailer = this.route.target.yaw;
		const impact = this.contactAt(p);
		if (impact) {
			const fresh = !this.contact;
			if (fresh) this.strikes++;
			this.blockedDirection = Math.sign(step);
			this.contact = impact;
			if (fresh) this.dynamics.impact(this.speed);
			this.speed = 0;
			if (this.assessed || impact.startsWith("Contact with "))
				this.fail(impact);
			return;
		}
		this.contact = "";
		if (this.direction !== Math.sign(step)) {
			this.direction = Math.sign(step);
		}
		if (this.historyClock <= 0) {
			const { pose, steer, distance, direction, strikes } = this;
			this.history.push({
				elapsed: this.elapsed,
				encounter: this.encounter.copy(),
				pose,
				wheels: this.wheels,
				steer,
				distance,
				counter: this.counter.copy(),
				direction,
				indicator: this.indicator,
				cancelDirection: this.cancelDirection,
				strikes,
				log: Object.assign(new DriveLog(), this.log),
			});
			if (this.history.length > 600) this.history.shift();
			this.historyClock = 0.1;
		}
		this.historyClock -= dt;
		if (this.course === "corner") {
			this.counter.tick(step);
			if (this.corrections > 3) {
				this.fail("Fourth forward correction");
				return;
			}
		}
		this.wheels = wheelTravel(
			this.wheels,
			this.pose,
			p,
			step,
			this.d,
			this.attached,
		);
		this.pose = p;
		this.distance += step;
		if (this.speed !== 0) return;
		if (this.brakeTest) {
			if (this.brakeStarted && c.brake) this.outcome = "Brake check complete";
			this.brakeStarted = false;
		} else if (
			this.attached &&
			(this.inYard
				? yardAdvice(this.course, this.pose, this.d, this.route).done
				: this.result.done)
		)
			this.outcome = "Target reached";
	}
}

function lateralDistance(p: Rig, t: Sample) {
	return (p.x - t.x) * Math.cos(t.yaw) + (p.z - t.z) * Math.sin(t.yaw);
}

export function coaching(s: Session) {
	const { course, route: r, pose: p } = s;
	const stage = (
		title: string,
		detail: string,
		part: number,
		aim: number | null = null,
	) => ({ title, detail, part, aim });
	if (s.outcome) return stage(s.outcome, "Restart to practise again.", -1);
	if (s.contact)
		return stage(
			s.contact,
			"Stop. Move away in the opposite direction or rewind to try again.",
			-1,
		);
	if (s.brakeTest)
		return stage(
			"Brake check",
			"Drive forward at 5–8 km/h, then hold the brake until stopped.",
			3,
		);
	if (s.challenge) return s.challenge.coach(s);

	const t = s.sample;
	const aim = s.steeringFor(t);
	const headingOffset = Math.abs(angle(p.yaw - t.yaw));
	const lateralOffset = Math.abs(lateralDistance(p, t));
	// Along the exit straight, driving farther than the example can still
	// be a valid finish. Limit steering advice by heading and cross-track error.
	const missedTurn = headingOffset > 18 * rad || lateralOffset > 1.35;
	const retryTurn = () =>
		stage(
			"Off the example path",
			"Stop and check all around. Rewind to practise the turn from the approach.",
			-1,
		);
	if (s.inYard || course === "drive") {
		const tip = s.inYard
			? yardAdvice(course, p, s.d, r)
			: driveAdvice(p, s.d, r, s.log);
		if (course === "drive" && !tip.done && tip.part >= 0 && missedTurn)
			return retryTurn();
		if (course === "drive" && s.encounter.advice && !tip.done)
			return stage("Check the crossing", s.encounter.advice, 1, aim);
		return {
			...tip,
			aim: tip.done || tip.part < 0 ? null : aim,
		};
	}
	if (!s.attached) {
		const err = s.dock;
		if (s.nearHitch)
			return stage("At the hitch", "Step out to connect the trailer.", 3);
		const side = err.lateral < 0 ? "left" : "right";
		const lateral = Math.abs(err.lateral);
		if (s.speed > 0)
			return stage(
				"Repositioning",
				"Check all around. Stop before reversing again.",
				-1,
			);
		if (
			err.back < 0 ||
			(err.back < 0.2 && lateral >= 0.14) ||
			lateralOffset > 0.22 ||
			headingOffset > 8 * rad
		)
			return stage(
				"Pull forward",
				"Stop. Pull forward when clear or rewind. Line up the ball with the socket before reversing again.",
				-1,
			);
		if (
			err.back < 0.17 + s.speed ** 2 / (2 * brakingDeceleration) &&
			lateral < 0.14
		)
			return stage(
				"Brake at the hitch",
				"Stop with the ball just short of the socket before stepping out.",
				3,
			);
		return stage(
			"Line up the hitch",
			`Socket ${err.back.toFixed(2)} m back, ${lateral.toFixed(2)} m ${side}. Stop less than 17 cm short and within 14 cm sideways.`,
			1,
			aim,
		);
	}

	const q = t.distance;
	const bend = s.bend / rad;
	const wheelOffLine = Math.abs(s.steer - aim) > 2 * rad;
	const pos = s.result;
	if (Math.abs(bend) > 46)
		return stage(
			"Check the angle",
			"Stop. Check all around and pull forward gently to reduce the bend.",
			-1,
		);
	if (pos.done) {
		const detail =
			course === "straight"
				? "The trailer axle is between the markers."
				: course === "forward"
					? "Both vehicles are clear of the junction and aligned in the lane."
					: "Both vehicles are parallel, clear of the corner and within the kerb limit.";
		return stage("Stop here", `${detail} Brake to finish.`, 3);
	}
	if (s.speed * r.direction < 0)
		return stage(
			"Repositioning",
			"Check the mirrors and your surroundings. Stop before changing direction.",
			-1,
		);
	if (course === "straight") {
		const remaining = r.target.z - s.parked.z;
		if (remaining < -straightMarkerHalfLength)
			return stage(
				"Pull forward",
				"Move the trailer axle back between the cones.",
				-1,
			);
		return stage(
			"Reverse straight",
			Math.abs(bend) > 1.5 || wheelOffLine
				? `${wheelInstruction(s.steer, aim)} Compare the trailer edges in both mirrors.`
				: `Compare both mirrors. ${Math.max(0, remaining).toFixed(1)} m to the stop mark.`,
			1,
			aim,
		);
	}
	if (course === "forward") {
		if (missedTurn) return retryTurn();
		if (q < r.turnIn)
			return stage(
				"Approach the junction",
				`${wheelOffLine ? wheelInstruction(s.steer, aim) : s.indicator !== 1 ? "Check mirrors and signal right (K)." : "Hold Shift to creep."} Begin the right turn in ${(r.turnIn - q).toFixed(1)} m.`,
				0,
				aim,
			);
		if (q < r.align - 0.5)
			return stage(
				"Right turn",
				`${wheelInstruction(s.steer, aim)} Watch the inside wheel in the right mirror. Allow room for it to cut in.`,
				1,
				aim,
			);
		return stage(
			"Straighten up",
			`${wheelInstruction(s.steer, aim)} Clear the junction with the whole trailer.`,
			3,
			aim,
		);
	}

	// Distance alone cannot tell whether the trailer has started to turn.
	// Retire the reference as soon as the real bend or heading departs too
	// far from it. These are coaching thresholds, never scoring boundaries.
	const bendError = angle(s.bend - (t.trailer - t.yaw)) / rad;
	const headingError = angle(p.trailer - t.trailer) / rad;
	if (pos.clear && pos.gap > maxKerbGap)
		return stage(
			"Check the gap",
			`Stop. The wider vehicle is ${pos.gap.toFixed(2)} m from the kerb. Reposition within 1 m.`,
			-1,
		);
	if (
		Math.hypot(p.x - t.x, p.z - t.z) > 1.75 ||
		Math.abs(headingError) > 14 ||
		Math.abs(bendError) > 12 ||
		bend < -6
	) {
		const reason =
			bend < -6
				? "Trailer turning right"
				: bendError < -12 && bend < 4
					? "Missed the opening"
					: bendError > 12
						? "Too much bend"
						: "Off the example path";
		return stage(
			reason,
			"Stop and check both mirrors. Pull forward to reposition when clear, or rewind and retry.",
			-1,
		);
	}
	const action = wheelInstruction(s.steer, aim);
	if (q < r.turnIn - 0.04)
		return stage(
			"Approach the corner",
			Math.abs(bend) > 1.5 || wheelOffLine
				? `${action} Line up the trailer before it reaches the opening.`
				: `Reverse straight. In ${(r.turnIn - q).toFixed(1)} m the trailer axle will be near the entrance. Watch the left mirror.`,
			0,
			aim,
		);
	// The paused example and an exact handover are already at the target.
	// Explain the next movement as the driver resumes reversing. Once the
	// driver deviates, follow the live feedback angle instead.
	const exampleIndex = Math.round(s.playhead);
	const next =
		p === r.path[exampleIndex] && s.steer === aim
			? r.path[exampleIndex + 1]
			: undefined;
	if (q < r.align && p.trailer < 1.27) {
		if (bend < 6 || (q < r.follow && aim >= 0)) {
			let detail = `${action} Watch the left trailer wheel as the trailer enters the side street.`;
			if (next && next.steer < t.steer && aim > 0)
				detail =
					"Ease off the right lock as you reverse. Watch the left trailer wheel enter the side street.";
			else if (bend < 4 && aim > 0 && s.steer <= aim)
				detail =
					"Turn right so the bottom of the wheel moves left. Watch the trailer wheel at the opening.";
			else if (next && next.steer > t.steer)
				detail =
					"Add a little more right steering as you reverse. Watch the trailer start to turn left.";
			return stage("Point the trailer", detail, 1, aim);
		}
		return stage(
			"Follow the trailer",
			next && next.steer < t.steer && aim <= 0
				? "As you reverse, steer left to follow the trailer. Watch the inside wheel and the front swing."
				: `${action} Watch the inside wheel and the front swing.`,
			2,
			aim,
		);
	}
	if (Math.abs(bend) > 3) {
		let detail = `${action} Watch the angle shrink as the trailer lines up with the kerb.`;
		if (next && next.steer < t.steer && aim < 0)
			detail =
				"Add a little left steering as you reverse to bring the car in line. Watch the hitch angle shrink.";
		else if (next && next.steer > t.steer && aim < 0)
			detail =
				"Ease the wheel back towards centre as you reverse. Compare the trailer edges in both mirrors.";
		return stage("Bring the car in line", detail, 3, aim);
	}
	return stage(
		"Finish parallel",
		`${action} Clear the corner and stop parallel to the kerb.`,
		3,
		aim,
	);
}

// Describe movement towards the same road-wheel angle used by the HUD.
// A decreasing right-hand angle calls for unwinding, not more right lock.
function wheelInstruction(current: number, aim: number) {
	if (handwheelDegrees(aim) === 0) return "Ease the wheel to centre.";
	const side = aim > 0 ? "right" : "left";
	if (Math.abs(aim - current) < 0.3 * rad)
		return `Hold a ${side} steering angle.`;
	if (current * aim < 0) return `Unwind through centre and steer ${side}.`;
	if (Math.abs(current) > Math.abs(aim))
		return "Ease the wheel back towards centre.";
	return `Steer ${side}.`;
}
