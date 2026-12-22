import * as T from "three";
import { fabric, glove, jacket, upperArm } from "./gloves.ts";
import { wheelRadius } from "./head.ts";
import { clamp, rad } from "./rig.ts";

// The hands turn the wheel the way driving schools teach it. One hand holds the
// rim and pushes or pulls it, while the other slides back along its own half to
// take the next hold. Small corrections need no new hold, and at rest both
// hands return to a quarter to three. So the arms never cross.

// Angles on the hand's own half of the rim: 0° at three or nine o'clock, 90° at
// twelve and -90° at six.
const home = 14 * rad;
const comfortable = { from: -24 * rad, to: 50 * rad };
const reach = { from: -56 * rad, to: 72 * rad };
const takeHold = { from: -42 * rad, to: 58 * rad };
// The rim slips through before a wrist or a glove gets to the other half.
const edge = { from: -66 * rad, to: 80 * rad };

const quickest = 950 * rad; // per second along the rim, about 3 m/s
const pause = 0.35; // s, the wheel has stopped for good
const leap = 150 * rad; // no hand follows this in one picture
const smooth = (u: number) => u * u * (3 - 2 * u);

class Hand {
	readonly side: -1 | 1;
	angle = home;
	private left = home; // spot on the rim it has let go of, turning with it
	private aim = home;
	private wait = 0; // s until it holds the rim again
	private duration = 1;
	constructor(side: -1 | 1) {
		this.side = side;
	}
	get holding() {
		return this.wait === 0;
	}
	get tired() {
		return this.angle < comfortable.from || this.angle > comfortable.to;
	}
	private get progress() {
		return 1 - this.wait / this.duration;
	}
	// 0 with the fingers closed around the rim, 1 half way to the next hold.
	get open() {
		return (4 * this.progress * (1 - this.progress)) ** 2;
	}
	// Seconds until the rim has carried this hand to the end of its reach.
	reserve(speed: number) {
		const along = speed * this.side;
		if (!along) return Number.POSITIVE_INFINITY;
		const room = along > 0 ? reach.to - this.angle : this.angle - reach.from;
		return Math.max(0, room) / Math.abs(along);
	}
	moveTo(aim: number, duration: number) {
		this.left = this.angle;
		this.aim = aim;
		this.wait = this.duration = duration;
	}
	reset() {
		this.angle = home;
		this.wait = 0;
	}
	step(turn: number, speed: number, seconds: number) {
		let next = this.angle + turn * this.side;
		if (this.wait) {
			// Let go of one moving spot and arrive on another at its speed. If the
			// wheel stops meanwhile, go straight home.
			if (Math.abs(speed) < 40 * rad)
				this.aim += (home - this.aim) * (1 - Math.exp(-seconds / 0.05));
			this.left += turn * this.side;
			this.wait = Math.max(0, this.wait - seconds);
			const target = this.aim - speed * this.side * this.wait;
			next = T.MathUtils.lerp(this.left, target, smooth(this.progress));
			const most = quickest * seconds;
			next = clamp(next, this.angle - most, this.angle + most);
		}
		this.angle = clamp(next, edge.from, edge.to);
	}
}

export class HandMotion {
	readonly hands: readonly [Hand, Hand] = [new Hand(-1), new Hand(1)];
	private rotation = Number.NaN;
	private speed = 0; // of the wheel, rad/s
	private rested = 0; // s

	// The hands are on their way, or will be if the wheel stays where it is.
	get settling() {
		return this.hands.some((hand) => !hand.holding || hand.tired);
	}
	step(rotation: number, seconds: number) {
		const turned = rotation - this.rotation;
		this.rotation = rotation;
		// A new exercise, or another moment of a replay
		if (!(Math.abs(turned) < leap)) {
			this.speed = this.rested = 0;
			for (const hand of this.hands) hand.reset();
			return;
		}
		// The same movement at every frame rate
		const time = Math.max(seconds, 0.001);
		const steps = Math.ceil(time * 120);
		for (let i = 0; i < steps; i++) this.advance(turned / steps, time / steps);
	}
	private advance(turn: number, seconds: number) {
		const change = 1 - Math.exp(-seconds / 0.04);
		this.speed += (turn / seconds - this.speed) * change;
		this.rested = Math.abs(this.speed) < 4 * rad ? this.rested + seconds : 0;
		for (const hand of this.hands) hand.step(turn, this.speed, seconds);
		if (this.hands.every((hand) => hand.holding)) this.changeHold();
	}
	private changeHold() {
		const { hands, speed } = this;
		if (this.rested > pause) {
			hands.find((hand) => hand.tired)?.moveTo(home, 0.4);
			return;
		}
		const [next, other] = [...hands].sort(
			(a, b) => a.reserve(speed) - b.reserve(speed),
		);
		const left = next.reserve(speed);
		const holds = other.reserve(speed);
		// Go early if the other hand would soon run out of reach as well.
		if (left > 0.02 && (left > 0.25 || holds - left > 0.2)) return;
		next.moveTo(
			speed * next.side > 0 ? takeHold.from : takeHold.to,
			clamp(0.85 * holds, 0.16, 0.45),
		);
	}
}

// Radius and direction of the rim under a hand. The Sport rim has a flat
// bottom: there the fingers lie along the chord between both sides of the palm.
export function rimAt(angle: number, rotation: number, sport: boolean) {
	const radius = wheelRadius(sport);
	const flat = (a: number) =>
		sport && Math.sin(a) < -0.835 ? -0.835 / Math.sin(a) : 1;
	const local = angle - rotation;
	if (!sport) return { radius, tilt: angle };
	const near = local - 0.036 / radius,
		far = local + 0.036 / radius;
	const tilt = Math.atan2(
		Math.cos(near) * flat(near) - Math.cos(far) * flat(far),
		Math.sin(far) * flat(far) - Math.sin(near) * flat(near),
	);
	return { radius: radius * flat(local), tilt: tilt + rotation };
}

export function driverHands(wheel: T.Group, sport: boolean) {
	const root = new T.Group();
	wheel.parent?.add(root);
	root.name = "Driver";
	const accent = sport ? "#e04c33" : "#cf9b46";
	const gloveMesh = glove(accent),
		upper = upperArm(sport),
		sleeveMesh = jacket(accent, sport);
	const surface = fabric();
	const motion = new HandMotion();
	const parts = motion.hands.map((hand) => {
		const grip = new T.Mesh(gloveMesh, surface);
		grip.scale.x = hand.side;
		const sleeve = new T.Mesh(sleeveMesh, surface);
		sleeve.add(new T.Mesh(upper, surface));
		root.add(grip, sleeve);
		return { hand, grip, sleeve };
	});
	const elbow = new T.Vector3(),
		forearm = new T.Vector3(0, 0, 1);
	return {
		get settling() {
			return root.visible && motion.settling;
		},
		update(enabled: boolean, seconds: number) {
			root.visible = enabled;
			const rotation = wheel.rotation.z;
			motion.step(rotation, seconds);
			if (!enabled) return;
			for (const { hand, grip, sleeve } of parts) {
				const { side, open } = hand;
				const angle = side > 0 ? hand.angle : Math.PI - hand.angle;
				const rim = rimAt(angle, rotation, sport);
				// An open hand skims over the spokes and the corners of the Sport rim.
				const radius = T.MathUtils.lerp(
					rim.radius,
					wheelRadius(sport) + 0.012,
					open,
				);
				grip.position.set(
					Math.cos(angle) * radius,
					Math.sin(angle) * radius,
					0.026 * open,
				);
				// High and low on the rim the wrist stays a little straighter.
				const wrist = 0.16 * (hand.angle - home) * side;
				const tilt = rim.tilt - open * Math.sin(rim.tilt - angle) - wrist;
				grip.rotation.z = side > 0 ? tilt : tilt - Math.PI;
				if (grip.morphTargetInfluences) grip.morphTargetInfluences[0] = open;
				sleeve.position
					.set(0.025 * side, -0.045, 0.097)
					.applyQuaternion(grip.quaternion)
					.add(grip.position);
				elbow.set(0.276 * side, 0.6 * sleeve.position.y - 0.232, 0.33);
				sleeve.quaternion.setFromUnitVectors(
					forearm,
					elbow.sub(sleeve.position).normalize(),
				);
			}
		},
	};
}
