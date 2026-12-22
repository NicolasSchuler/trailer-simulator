import { angle, body, clamp, dt, lock } from "./rig.ts";
import { RoadDrive } from "./road-drive.ts";
import {
	along,
	bays,
	bendSpeed,
	crossSection,
	joinEnd,
	joinStart,
	leaveEnd,
	leaveStart,
	limitAt,
	motorwayLane,
	onward,
	roadAt,
	slipCentre,
	slipStart,
} from "./road-map.ts";
import { trafficSizes } from "./road-traffic.ts";
import type { Command, Session } from "./session.ts";

// The instructor at the wheel: drives a road course the way it is taught, with
// signals, looks, early braking and calm hands. Used for the demonstration and
// to test that every course can be driven cleanly with every rig.
export class RoadPilot {
	private steer = 0;
	private lane?: number; // offset the car is being guided to
	private path = 0;
	private clock = 0;
	private leaving = false;

	drive(s: Session): Command {
		const road = s.road;
		if (!(road instanceof RoadDrive))
			throw new Error("The road pilot needs an open-road course.");
		this.clock += dt;
		if (this.lane === undefined) this.lane = this.path = road.q;
		const wanted = this.guide(s, road);
		// Change lanes over about four seconds at speed, slower when parking.
		const rate = clamp(0.1 * s.speed, 0, 1.15);
		this.lane += clamp(wanted - this.lane, -rate * dt, rate * dt);
		this.path += (this.lane - this.path) * Math.min(1, 1.6 * dt);
		return {
			turn: 0,
			slow: false,
			source: "wheel",
			steerTo: this.wheel(s, road),
			...this.pedals(s, road, wanted),
		};
	}

	// Which part of the road to use, and what to announce before moving there.
	private guide(s: Session, road: RoadDrive) {
		const own = crossSection(road.s + 4).own;
		const at = road.s;
		const look = (side: number) => {
			s.look = side * 1.5;
		};
		s.look = 0;
		if (road.travelled < 60) {
			s.indicator = -1;
			if (this.clock > 0.8 && this.clock < 1.6) look(-1);
			if (
				!this.leaving &&
				this.clock > 2 &&
				this.free(road, "ahead", 110, 12)
			) {
				look(-1);
				this.leaving = true;
			}
			return this.leaving ? own : road.q;
		}
		if (at > slipStart && at < joinStart) {
			s.indicator = at > joinStart - 60 ? -1 : 0;
			return slipCentre;
		}
		if (at >= joinStart && at < joinEnd + 60 && !road.joined) {
			s.indicator = -1;
			look(-1);
			const ready = s.speed > 19 || at > joinEnd - 90;
			return at > joinStart + 25 && ready && this.free(road, "right", 24, 16)
				? motorwayLane / 2
				: Math.max(this.lane ?? 0, slipCentre);
		}
		if (at > leaveStart - 300 && at < leaveEnd) {
			s.indicator = 1;
			return at > leaveStart - 5 ? slipCentre : own;
		}
		const target = this.bay(road);
		const far = target ? onward(at, target.from) : Infinity;
		if (target && far < 150 && far > -80) {
			s.indicator = 1;
			return far < 8 ? (target.left + target.right) / 2 : own;
		}
		if (Math.abs(road.q - own) < 0.5) s.indicator = 0;
		return own;
	}
	// The free drive ends where it began, after a complete lap.
	private bay(road: RoadDrive) {
		return road.target ?? (road.travelled > 9000 ? bays.north : undefined);
	}
	private free(
		road: RoadDrive,
		lane: "ahead" | "right",
		behind: number,
		ahead: number,
	) {
		return road.traffic.vehicles.every((v) => {
			if (v.lane !== lane) return true;
			const p = along(road.s, road.traffic.loopPosition(v));
			const { front, back } = trafficSizes[v.kind];
			return p > 0 ? p - back > ahead : -p - front > behind;
		});
	}

	// Aim at a point ahead, corrected by the present error.
	private wheel(s: Session, road: RoadDrive) {
		const v = Math.max(1, s.speed);
		const here = roadAt(road.s),
			ahead = roadAt(road.s + 0.45 * v + 1);
		const slope = (this.lane ?? 0) - this.path;
		const heading =
			angle(s.pose.yaw - here.yaw) - clamp((slope * 1.6) / v, -0.12, 0.12);
		const error = road.q - this.path;
		const stiffness = s.d.wheelbase + 0.0027 * v * v;
		const wanted =
			Math.atan(stiffness * ahead.k) -
			(stiffness / v) * (1.7 * heading + clamp(error, -1.5, 1.5) * (1.3 / v));
		const quick = clamp(3.2 / v, 0.1, 0.7) * dt;
		this.steer += clamp(wanted - this.steer, -quick, quick);
		this.steer = clamp(this.steer, -lock, lock);
		return this.steer;
	}

	private pedals(s: Session, road: RoadDrive, wanted: number) {
		const v = s.speed;
		let target = limitAt(road.s).rig / 3.6 - 0.4;
		const reach = (speed: number, far: number) =>
			Math.sqrt(speed * speed + 2 * 1.15 * Math.max(0, far));
		for (let far = 0; far < 260; far += 10) {
			const at = road.s + far;
			target = Math.min(
				target,
				reach(limitAt(at).rig / 3.6 - 0.4, far - 12),
				reach(bendSpeed(roadAt(at).k, 1.75) / 3.6, far),
			);
		}
		const lead = road.traffic.gapAhead(road.learner(s));
		if (lead.gap < 150)
			target = Math.min(target, lead.speed + (lead.gap - 2 * v - 5) * 0.22);
		if (road.travelled < 60 && !this.leaving) target = 0;
		// Without a gap, wait at the end of the acceleration lane.
		if (road.s > joinStart && !road.joined && wanted > motorwayLane)
			target = Math.min(target, reach(0, joinEnd + 20 - road.s));
		const bay = this.bay(road);
		if (bay && onward(road.s, bay.from) < 200) {
			const nose = onward(road.s, bay.to) - body(s.d).carFront - 5;
			target = Math.min(target, nose < 0.3 ? 0 : reach(0, nose) * 0.85);
		}
		const error = Math.max(0, target) - v;
		if (error < -0.5 || (target < 0.2 && v))
			return {
				pedal: 0,
				brake: true,
				brakePedal: clamp(0.06 - error * 0.14, 0.05, 0.75),
			};
		return {
			pedal: target > 0.1 ? clamp(0.16 + error * 0.55, 0, 1) : 0,
			brake: target <= 0.1,
			brakePedal: target <= 0.1 ? 0.2 : undefined,
		};
	}
}
