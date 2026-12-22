import { trailerProfiles } from "./profile.ts";
import {
	angle,
	body,
	carOf,
	clamp,
	type Dimensions,
	dt,
	offset,
	type Rig,
	trailerRate,
} from "./rig.ts";

// Cornering at road speed. While parking, every wheel rolls where it points and
// geometry alone decides the path. Above walking pace the tyres need a slip
// angle to push sideways, the masses resist being turned, and the trailer can
// start to swing. This model adds exactly that: a car with a front and a rear
// axle and a trailer with one, joined at the ball.
//
// Axes: u forwards, v to the right, r turning right. All forces in N.
const gravity = 9.81;
const adhesion = 0.92; // of the vertical load, on a dry road
// Side force per radian of slip and newton of load. The softer front makes
// the car run slightly wide in a fast bend instead of spinning.
const frontGrip = 11.5;
const rearGrip = 16.5;
const trailerGrip = 11;
// Brake control lets the rear wheels work less than the front ones, because
// they are the ones that keep a braking car straight.
const rearBrakeShare = 0.5;
// The kinematic path takes over again below walking pace.
const wakeUp = 3;
const settle = 2.4;

export interface Surroundings {
	grip: number;
	noseWeight: number;
	crossSlope: number; // sideways pull of the road's camber on the car, m/s²
	trailerCrossSlope: number;
	carWind: number; // side force from wind and passing lorries, N
	trailerWind: number;
	carBrake: number; // force of the car's own brakes, N
	trailerBrake: number; // force of the trailer's brake, N
}
export const calm: Surroundings = {
	grip: 1,
	noseWeight: 0.05,
	crossSlope: 0,
	trailerCrossSlope: 0,
	carWind: 0,
	trailerWind: 0,
	carBrake: 0,
	trailerBrake: 0,
};

type State = [v: number, r: number, bend: number, r2: number];

// A tyre pushes back in proportion to its slip angle until it starts to slide.
const sideForce = (
	slip: number,
	load: number,
	stiffness: number,
	mu: number,
) => (load <= 0 ? 0 : mu * load * Math.tanh((stiffness * slip) / mu));

export class Handling {
	active = false;
	lateral = 0; // sideways acceleration felt in the car
	trailerLateral = 0;
	effort = 0; // highest share of side grip in use, 0 to 1
	sway = 0; // fading memory of how fast the trailer swings, rad/s
	private v = 0;
	private r = 0;
	private r2 = 0;

	reset() {
		this.active = false;
		this.lateral = this.trailerLateral = this.effort = this.sway = 0;
		this.v = this.r = this.r2 = 0;
	}
	copy() {
		return Object.assign(new Handling(), this);
	}

	// Move the rig on by one tick. Returns undefined at parking speed, where the
	// caller follows the exact geometric path.
	step(
		p: Rig,
		u: number,
		acceleration: number,
		steer: number,
		d: Dimensions,
		attached: boolean,
		around: Surroundings = calm,
	): Rig | undefined {
		if (u < (this.active ? settle : wakeUp)) {
			if (this.active) this.reset();
			return undefined;
		}
		const model = this.model(u, acceleration, steer, d, attached, around);
		const bend = attached ? angle(p.trailer - p.yaw) : 0;
		if (!this.active) {
			// Start from rolling without slip, so nothing jumps.
			const k = Math.tan(steer) / d.wheelbase;
			this.active = true;
			this.r = u * k;
			this.v = this.r * model.rear;
			this.r2 = attached ? u * trailerRate(bend, k, d) : 0;
		}
		const start: State = [this.v, this.r, bend, this.r2];
		const next = rungeKutta(start, model.rates);
		const mid = (start[1] + next[1]) / 2;
		const v = (start[0] + next[0]) / 2;
		// The pose is stored at the rear axle, which now also drifts sideways.
		const turn = mid * dt;
		const drift = (v - mid * model.rear) * dt;
		const moved = offset({ ...p, yaw: p.yaw + turn / 2 }, drift, -u * dt);
		const rates = model.rates(next);
		this.lateral = rates[0] + u * next[1];
		[this.v, this.r, , this.r2] = next;
		this.effort = model.effort(next);
		const swing = Math.abs(next[3] - next[1]);
		this.sway = Math.max(swing, this.sway * (1 - dt / 1.2));
		this.trailerLateral = u * next[3];
		const yaw = p.yaw + turn;
		return { ...moved, yaw, trailer: attached ? yaw + next[2] : p.trailer };
	}

	private model(
		u: number,
		acceleration: number,
		steer: number,
		d: Dimensions,
		attached: boolean,
		around: Surroundings,
	) {
		const car = carOf(d);
		const defaults = trailerProfiles[d.trailerType ?? "box"].d;
		const m1 = d.carMass ?? car.mass;
		const m2 = attached ? (d.mass ?? defaults.mass) : 0;
		const rear = 0.55 * d.wheelbase, // centre of mass to each axle
			front = d.wheelbase - rear;
		const hitch = rear + d.overhang;
		const lever = d.drawbar * (1 - around.noseWeight); // ball to trailer mass
		const size = body(d);
		const inertia1 = m1 * front * rear;
		// Walls, axle and equipment sit further out than in an even slab.
		const inertia2 =
			(1.15 * m2 * (d.width ** 2 + (size.boxFront + size.boxBack) ** 2)) / 12;
		// Weight on each axle, including what braking and the ball shift forward.
		const tongue = m2 * gravity * around.noseWeight;
		const shift = (-m1 * acceleration * car.centreHeight) / d.wheelbase;
		const tail = (tongue * d.overhang) / d.wheelbase;
		const frontLoad = (m1 * gravity * rear) / d.wheelbase + shift - tail;
		const rearLoad =
			(m1 * gravity * front) / d.wheelbase - shift + tail + tongue;
		const axleLoad = m2 * gravity - tongue;
		// Braking uses up part of the grip that could push sideways.
		const grip = adhesion * clamp(around.grip, 0.3, 1);
		const left = (brake: number, load: number) =>
			grip * Math.sqrt(1 - clamp(brake / (grip * load), 0, 0.94) ** 2);
		const shared = frontLoad + rearBrakeShare * rearLoad;
		const mu = {
			front: left(around.carBrake, shared),
			rear: left(rearBrakeShare * around.carBrake, shared),
			trailer: left(around.trailerBrake, Math.max(1, axleLoad)),
		};
		const cosSteer = Math.cos(steer);
		const slips = ([v, r, bend, r2]: State) => {
			const side = v - hitch * r,
				c = Math.cos(bend),
				s = Math.sin(bend);
			return {
				front: steer - Math.atan2(v + front * r, u),
				rear: -Math.atan2(v - rear * r, u),
				trailer: -Math.atan2(
					side * c - u * s - d.drawbar * r2,
					Math.max(0.5, u * c + side * s),
				),
			};
		};
		const rates = (state: State): State => {
			const [v, r, bend, r2] = state;
			const slip = slips(state);
			const ff =
				sideForce(slip.front, frontLoad, frontGrip, mu.front) * cosSteer;
			const fr = sideForce(slip.rear, rearLoad, rearGrip, mu.rear);
			const pull = m1 * around.crossSlope + around.carWind;
			if (!m2)
				return [
					(ff + fr + pull) / m1 - u * r,
					(front * ff - rear * fr) / inertia1,
					0,
					0,
				];
			const c = Math.cos(bend),
				s = Math.sin(bend);
			const ft = sideForce(slip.trailer, axleLoad, trailerGrip, mu.trailer);
			const push = m2 * around.trailerCrossSlope + around.trailerWind;
			// Newton's laws for both bodies with the shared force at the ball
			// eliminated. Unknowns: v', r' and the trailer's own turning rate r2'.
			// A braking trailer stretches the rig. That pulls the car straight.
			const known = (ft + push) * c - around.trailerBrake * s;
			const swing = m2 * (u * r + lever * r2 * r2 * s);
			const surge = acceleration - v * r + hitch * r * r;
			return solve(
				m1 + m2,
				-m2 * hitch,
				-m2 * lever * c,
				inertia1 + m2 * hitch ** 2,
				m2 * hitch * lever * c,
				inertia2 + m2 * lever ** 2,
				ff + fr + pull - m1 * u * r + known - swing,
				front * ff - rear * fr - hitch * (known - swing),
				-d.drawbar * ft - lever * push + m2 * lever * (u * r * c - surge * s),
				r2 - r,
			);
		};
		const effort = (state: State) => {
			const slip = slips(state);
			const use = (angle: number, stiffness: number, mu: number) =>
				Math.tanh(Math.abs((stiffness * angle) / mu));
			return Math.max(
				use(slip.front, frontGrip, mu.front),
				use(slip.rear, rearGrip, mu.rear),
				m2 ? use(slip.trailer, trailerGrip, mu.trailer) : 0,
			);
		};
		return { rates, rear, effort };
	}
}

// Symmetric 3 × 3 system by elimination, returned in the order of State.
function solve(
	a: number,
	b: number,
	c: number,
	e: number,
	f: number,
	i: number,
	x: number,
	y: number,
	z: number,
	bendRate: number,
): State {
	const e1 = e - (b * b) / a,
		f1 = f - (b * c) / a,
		i1 = i - (c * c) / a,
		y1 = y - (b * x) / a,
		z1 = z - (c * x) / a;
	const r2 = (z1 - (f1 * y1) / e1) / (i1 - (f1 * f1) / e1);
	const r = (y1 - f1 * r2) / e1;
	return [(x - b * r - c * r2) / a, r, bendRate, r2];
}

function rungeKutta(s: State, rates: (s: State) => State): State {
	const at = (k: State, h: number) =>
		s.map((value, i) => value + h * k[i]) as State;
	const a = rates(s),
		b = rates(at(a, dt / 2)),
		c = rates(at(b, dt / 2)),
		e = rates(at(c, dt));
	return s.map(
		(value, i) => value + (dt * (a[i] + 2 * b[i] + 2 * c[i] + e[i])) / 6,
	) as State;
}
