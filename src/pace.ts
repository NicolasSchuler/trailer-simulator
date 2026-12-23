import { pedalSpeed } from "./drivetrain.ts";
import { clamp, dt, rad, towards } from "./rig.ts";
import type { Command, Session } from "./session.ts";

// In Assisted a key is either down or up, so the simulator is the right foot. It
// does what every instructor asks for: roll slowly, steer briskly. At full
// walking speed the example needs 450° of steering a second, and a learner who
// sees the mark half a second late no longer gets round the corner.
// All values are shares of the walking speed.
const lesson = 0.4; // the first two lessons, with time to look around
export const back = 0.6;
export const ahead = 0.7;
const steering = 0.25; // while the hands turn the wheel, and at the coupling
// Turning speed of the front wheels at which the foot begins to ease off, and
// at which the car is down to its slowest.
const calm = 2 * rad;
const brisk = 12 * rad;
// Somebody who reads first needs time as well. While the front wheels are far
// from the angle that the coach asks for, the car hardly moves.
const waiting = 0.1;
const near = 4 * rad;
const far = 9 * rad;
// In m/s². Easing off is gentler than braking, so the brake lamps stay dark. The
// car speeds up again only when the hands have rested.
const easeOff = 1.1;
const speedUp = 0.35;

export class Pace {
	private share = lesson;
	waiting = false; // for the hands, and the gauge says so

	// The suggested angle is null when the learner has to find it.
	follow(s: Session, c: Command, aim: number | null = null): Command {
		this.waiting = false;
		if (s.road || s.dynamics.gear) return c;
		const usual = c.pedal < 0 ? back : s.course === "drive" ? 1 : ahead;
		const free = s.inYard ? lesson : usual;
		const hands = Math.abs(s.steering.rate);
		const busy = clamp((hands - calm) / (brisk - calm), 0, 1);
		// Nobody sees the ball from the seat, so the last metre is a crawl too.
		const docking = !s.attached && s.dock.back < 1;
		const rolling = docking ? steering : free + (steering - free) * busy;
		const gap = aim === null ? 0 : Math.abs(aim - s.steer);
		const lost = clamp((gap - near) / (far - near), 0, 1);
		this.waiting = !!c.pedal && !c.slow && lost > 0.5;
		const goal = rolling + (Math.min(waiting, rolling) - rolling) * lost;
		const change = goal < this.share ? easeOff : speedUp;
		const step = (change * dt) / pedalSpeed(c.pedal);
		this.share = towards(this.share, goal, step);
		return { ...c, pedal: c.pedal * (c.slow ? usual : this.share) };
	}
}
