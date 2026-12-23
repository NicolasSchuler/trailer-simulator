import { Corrections, evaluate } from "./assessment.ts";
import { Challenge, type ChallengePlan } from "./challenge.ts";
import type { Course, Route, Sample } from "./course.ts";
import {
	collision,
	dockError,
	lateralDistance,
	nearest,
	route,
	sampleStep,
} from "./course.ts";
import { DriveLog, driveAdvice, drivingRoute } from "./drive.ts";
import { gearDirection } from "./drivetrain.ts";
import { Dynamics } from "./dynamics.ts";
import { Example } from "./example.ts";
import {
	blocked,
	coneContact,
	detachedContact,
	jackknifed,
	parkedCars,
	type Traffic,
} from "./parking.ts";
import { Procedure } from "./procedure.ts";
import type { Dimensions, Rig } from "./rig.ts";
import {
	advance,
	angle,
	axle,
	clamp,
	dt,
	handwheelDegrees,
	lock,
	rad,
	stationaryWheels,
	type WheelTravel,
	wheelTravel,
} from "./rig.ts";
import { isRoad, RoadDrive } from "./road-drive.ts";
import { RoadDynamics } from "./road-dynamics.ts";
import { Steering } from "./steering.ts";
import { Encounter, type RoadUsers } from "./traffic.ts";
import { beforeTheStart, farEnough } from "./way-out.ts";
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
	reversed: number;
	reversedAgain: number;
	direction: number;
	indicator: number;
	cancelDirection: number;
	log: DriveLog;
	strikes: number;
	noticed: string[];
}
const aside = 0.9; // rad, a look to the side

export class Session {
	challenge?: Challenge;
	readonly road?: RoadDrive;
	procedureErrors = 0;
	elapsed = 0;
	encounter: Encounter;
	course: Course;
	d: Dimensions;
	route: Route;
	pose: Rig;
	readonly steering = new Steering();
	readonly dynamics: Dynamics;
	get steer() {
		return this.steering.angle;
	}
	set steer(value: number) {
		this.steering.reset(value);
	}
	speed = 0;
	distance = 0;
	wheels = stationaryWheels();
	direction = 0;
	reversed = 0; // metres rolled back in all
	reversedAgain = Infinity; // and since the rig last went forward
	farEnough = false; // it may stop going forward and reverse again
	noticed: string[] = []; // faults that hurt nobody today
	marked = false; // the amber mark has shown how far to steer
	gauged = false; // a gauge in Solo has shown how far the wheel is turned
	seenLeft = false; // looks to both sides before the turn into Reverse left
	seenRight = false;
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
	look = 0; // direction of the driver's view, positive to the right
	glance = 0; // enlarged mirror, -1 left or 1 right
	indicator = 0;
	cancelDirection = 0;
	toggleIndicator(side: number) {
		this.indicator = this.indicator === side ? 0 : side;
		this.cancelDirection = 0;
	}
	checkStalk() {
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
	private exampleDrive?: Example;
	// Who drove. Stars are for drives of one's own, from the start to the finish.
	driven: "whole" | "partly" | "demonstration" = "whole";
	outcome = "";
	rigWork = false;
	brakeTest = false;
	brakeStarted = false;
	brakeHeld = false;
	// A Guided warning can pause the simulation at speed. When resuming,
	// hold the pedals until the driver deliberately takes control.
	instructorBrake = false;
	halted = false; // a drill is over, whatever the driver still presses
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
		if (isRoad(course))
			this.road = new RoadDrive(course, d, roadUsers === "off" ? 0 : 1);
		this.dynamics = this.road ? new RoadDynamics() : new Dynamics();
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
			this.road?.route ??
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
	// Begin at another place, before anybody has touched the controls.
	startOn(route: Route) {
		this.route = route;
		this.pose = route.start;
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
		return gearDirection(this.gear) || this.direction || this.route.direction;
	}
	// The example shows the exercises that depend on the right moment to steer.
	get canDemo() {
		return (
			!this.challenge &&
			!this.assessed &&
			!this.outcome &&
			(this.course === "couple"
				? !this.attached && !this.rigWork
				: this.course === "corner" || this.course === "forward")
		);
	}
	get canRewind() {
		if (this.road)
			return !this.assessed && !this.outcome && this.road.canRewind;
		return (
			!this.assessed &&
			!this.outcome &&
			!this.halted &&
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
	// The example stands at the target, so there is nothing left to take over.
	get exampleDone() {
		return this.watching && !this.playing && this.playhead >= this.end - 0.5;
	}
	get result() {
		if (this.challenge) return this.challenge.result(this.pose);
		if (this.road) return this.road.result(this.pose);
		return evaluate(this.pose, this.d, this.course, this.route);
	}
	get dock() {
		return dockError(this.pose, this.route.target, this.d);
	}
	contactAt(p: Rig) {
		if (this.road) return this.contact;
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
			!this.watching &&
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
	// The wheel that brings the rig back to the example, driving in its direction
	// or, after a mistake, the other way. It only moves the suggested angle.
	steeringFor(t: Sample, direction = this.route.direction) {
		// The lessons in the yard hold the wheel still. In front of the start of
		// the first one the rig has to come back straight.
		const early = this.course === "point" && beforeTheStart(this) > 0.3;
		const example = direction === this.route.direction;
		if (this.pose === t || (this.inYard && example && !early)) return t.steer;
		const base = early ? 0 : t.steer;
		const lateral = lateralDistance(this.pose, t);
		if (direction > 0 || !this.attached) {
			// Curvature per metre beside the line and per radian of heading. A car
			// alone steers the other way round in reverse.
			const turned = angle(this.pose.yaw - t.yaw);
			const curve =
				direction > 0
					? -0.11 * lateral - 0.63 * turned
					: -0.36 * lateral + 0.9 * turned;
			const steer = Math.atan(Math.tan(base) + this.d.wheelbase * curve);
			return clamp(steer, -lock, lock);
		}
		const a = angle(this.bend - (t.trailer - t.yaw));
		const heading = angle(this.pose.trailer - t.trailer);
		return clamp(
			base - 1.82 * a - 1.03 * heading + 0.19 * lateral,
			-lock,
			lock,
		);
	}
	private get example() {
		this.exampleDrive ??= new Example(this.route, this.d, this.attached);
		return this.exampleDrive;
	}
	demo(index: number) {
		if (!this.canDemo) return;
		this.watching = true;
		this.driven = "demonstration";
		this.contact = "";
		this.blockedDirection = 0;
		this.instructorBrake = false;
		const { direction } = this.route;
		this.direction = direction;
		this.playhead = clamp(index, 0, this.end);
		if (Math.round(this.playhead) === this.end) this.playing = false;
		const { sample, wheels, speed, turning } = this.playing
			? this.example.passing(this.playhead)
			: this.example.at(this.playhead);
		this.pose = sample;
		this.wheels = wheels;
		this.distance = direction * sample.distance;
		this.speed = this.playing ? direction * speed : 0;
		this.steer = sample.steer;
		this.steering.rate = turning;
		if (this.course === "forward")
			this.indicator = sample.distance < this.route.align ? 1 : 0;
		if (!this.playing) this.dynamics.reset(0, this.distance);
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
		this.playing = false;
		this.demo(this.playhead); // stand exactly on a point of the example
		if (this.playhead > 0) {
			this.counter.tick(this.route.direction * 0.01);
			// Whoever joins on the way finds everything in place.
			this.spotterRequested = this.seenLeft = this.seenRight = true;
		} else this.marked = false;
		this.reversed = Math.max(0, -this.distance);
		this.driven = this.playhead > 0 ? "partly" : "whole";
		this.watching = false;
		this.speed = 0;
		this.steering.reset(this.steer);
		this.dynamics.reset(0, this.distance);
		this.history = [];
	}
	rewind() {
		if (!this.canRewind) return;
		this.instructorBrake = false;
		if (this.road) return this.road.rewind(this);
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
		this.farEnough = false;
	}
	handleProcedure(item: string) {
		if (this.outcome || !this.rigWork) return;
		if (!this.procedure.choose(item)) {
			this.procedureErrors++;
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
		if (this.road)
			return this.road.tick(this, this.road.waiting ? c : this.instructed(c));
		if (!this.watching) this.elapsed += dt;
		if (this.couplingProgress < 1)
			this.couplingProgress = Math.min(1, this.couplingProgress + dt / 0.4);
		if (this.rigWork || this.inspecting) return;
		const command = this.instructed(c);
		if (this.course === "drive" && this.townRules()) return;
		if (this.watching) return this.playDemo();
		if (this.look < -aside || this.glance < 0) this.seenLeft = true;
		if (this.look > aside || this.glance > 0) this.seenRight = true;
		this.steering.step(command, this.speed);
		this.checkStalk();
		if (this.challenge) {
			this.challenge.tick(this);
			if (this.outcome) return;
		}
		if (this.contact && this.pushesOn(command)) {
			this.advanceForces(0, { ...command, pedal: 0, brake: true });
			return;
		}
		if (this.brakeTest) this.watchBrakeTest(command);
		this.dynamics.heading = this.pose.yaw;
		const speed = this.speed;
		this.speed = this.advanceForces(speed, command);
		this.move((speed + this.speed) * 0.5 * dt, command);
	}
	private advanceForces(speed: number, c: Command) {
		return this.dynamics.step(
			speed,
			c,
			this.steer,
			this.attached ? this.bend : 0,
			this.d,
			this.attached,
		);
	}
	// Pedals are taken over after an instructor stop, and while nobody secures
	// the way back.
	private instructed(c: Command): Command {
		if (this.halted)
			return { ...c, pedal: 0, brake: true, brakePedal: 1, slow: true };
		if (this.instructorBrake) {
			if (c.brake || c.pedal) this.instructorBrake = false;
			else return { ...c, brake: true, brakePedal: 1, slow: true, clutch: 1 };
		}
		if (this.unwatched(c))
			return { ...c, pedal: 0, brake: true, brakePedal: 1 };
		return c;
	}
	// The car does not reverse before somebody stands behind the trailer.
	unwatched({ pedal }: Command) {
		return !this.spotterRequested && (pedal < 0 || !!this.dynamics.gear);
	}
	// Stop line, right of way and signals in town. True once the drive is over.
	private townRules() {
		this.log.tick(this.pose, this.d, this.speed, this.indicator, dt, this.look);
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
		} else if (
			!this.speed &&
			driveAdvice(this.pose, this.d, this.route, this.log).done
		)
			this.outcome = "Road exercise complete";
		return !!this.outcome;
	}
	private playDemo() {
		if (!this.playing) return;
		const { speed } = this.example.passing(this.playhead);
		this.demo(this.playhead + (dt * speed) / sampleStep);
		// The instructor follows the recorded path. Feed the same speed into
		// the running gear without letting the pedals move the recording.
		if (this.playing)
			this.dynamics.demoStep(this.speed, this.steer, this.bend, this.d);
	}
	// After a contact, only driving away from the obstacle is allowed.
	private pushesOn(c: Command) {
		const intent =
			Math.sign(c.pedal) || (c.brake ? 0 : gearDirection(this.dynamics.gear));
		if (this.contact === jackknifed && intent) {
			const probe = advance(this.pose, this.steer, intent * 0.005, this.d);
			const probeBend = Math.abs(angle(probe.trailer - probe.yaw));
			return (
				probeBend >= Math.abs(this.bend) - 1e-9 &&
				this.contactAt(probe) === jackknifed
			);
		}
		return intent === this.blockedDirection;
	}
	private watchBrakeTest(c: Command) {
		if (!c.brake) this.brakeStarted = false;
		if (c.brake && !this.brakeHeld)
			this.brakeStarted = this.speed * 3.6 >= 5 && this.speed * 3.6 <= 8;
		this.brakeHeld = c.brake;
	}
	private move(step: number, c: Command) {
		if (step === 0) return;
		const p = advance(this.pose, this.steer, step, this.d);
		if (!this.attached) p.trailer = this.route.target.yaw;
		const impact = this.contactAt(p);
		if (impact) return this.touch(impact, Math.sign(step));
		this.contact = "";
		this.direction = Math.sign(step);
		this.remember();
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
		if (this.course === "forward") this.watchSignal(p);
		if (this.course === "corner" && !this.challenge) this.watchLooks(p);
		this.pose = p;
		this.distance += step;
		if (step > 0) this.reversedAgain = 0;
		else {
			this.reversed -= step;
			this.reversedAgain -= step;
		}
		this.farEnough = step > 0 && this.route.direction < 0 && farEnough(this);
		if (this.speed === 0) this.checkFinish(c);
	}
	// Somebody behind has to know about the turn before it begins.
	private watchSignal(next: Rig) {
		if (this.indicator !== 1)
			this.noteAtTurn(next, "Turned without signalling");
	}
	// The nose of the car swings out into the road, and somebody may come along.
	private watchLooks(next: Rig) {
		if (!this.seenLeft || !this.seenRight)
			this.noteAtTurn(next, "Turned in without looking round");
	}
	private noteAtTurn(next: Rig, slip: string) {
		const { route, pose, noticed } = this;
		const turning = (p: Rig) => nearest(p, route).distance >= route.turnIn;
		if (!noticed.includes(slip) && turning(next) && !turning(pose))
			noticed.push(slip);
	}
	private touch(impact: string, direction: number) {
		const fresh = !this.contact;
		if (fresh) this.strikes++;
		this.blockedDirection = direction;
		this.contact = impact;
		if (fresh) this.dynamics.impact(this.speed);
		this.speed = 0;
		if (this.assessed || impact.startsWith("Contact with ")) this.fail(impact);
	}
	private remember() {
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
				reversed: this.reversed,
				reversedAgain: this.reversedAgain,
				direction,
				indicator: this.indicator,
				cancelDirection: this.cancelDirection,
				strikes,
				noticed: [...this.noticed],
				log: Object.assign(new DriveLog(), this.log),
			});
			if (this.history.length > 600) this.history.shift();
			this.historyClock = 0.1;
		}
		this.historyClock -= dt;
	}
	private checkFinish(c: Command) {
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
