import type { Action } from "./actions.ts";
import type { Gear } from "./drivetrain.ts";
import type { Input } from "./input.ts";
import { t } from "./language.ts";
import type { Session } from "./session.ts";

const standing = 0.3; // m/s
const walkingPace = 3;

const isDriving = (s: Session) =>
	!s.watching && !s.outcome && !s.inspecting && !s.rigWork;

// Carries out every gear change, whether it comes from a click, a key, a
// paddle or an H-pattern shifter.
export class GearLever {
	private input: Input;
	private message: (text: string) => void;
	private session?: Session;
	private gear?: Gear; // as the last change here has left it
	private seen?: Gear; // where the H-pattern lever was the last time
	private wanted?: Gear; // where it is, until the gearbox has followed
	private explained = false; // why it has not followed yet

	constructor(input: Input, message: (text: string) => void) {
		this.input = input;
		this.message = message;
	}

	// Assisted hides the gearbox. The throttle of a real wheel cannot ask for
	// reverse as the S key does, so there the lever chooses the direction. It
	// starts with the one that the exercise needs.
	gears({ dynamics: d }: Session): readonly Gear[] {
		if (d.transmission !== "assisted") return d.gears;
		const { device, wheel } = this.input;
		return device && wheel?.accelerator ? ["R", "D"] : [];
	}
	// Six gears name their own number keys. Fewer go by their place.
	keysNameGears(s: Session) {
		return this.gears(s).length > 4;
	}

	private get pedals() {
		const { input } = this;
		return {
			brake:
				input.down("KeyS", "ArrowDown") ||
				input.down("Space") ||
				input.pad.brake,
			clutch: input.down("ShiftLeft", "ShiftRight") || input.pad.slow,
		};
	}
	// Returns the reason when a gear cannot be engaged.
	private engage(gear: Gear, s: Session) {
		const { dynamics: d, speed } = s;
		if (d.gear) {
			const { brake, clutch } = this.pedals;
			return d.engage(gear, speed, brake, clutch);
		}
		if (gear === s.gear) return "";
		if (Math.abs(speed) > standing) return "Stop before changing direction.";
		this.point(gear, s);
		return "";
	}
	private point(gear: Gear, s: Session) {
		s.direction = this.input.direction = gear === "R" ? -1 : 1;
	}
	private report(notice: string, s: Session) {
		if (notice) this.message(notice);
		this.wanted = undefined;
		this.input.gear = this.gear = s.dynamics.gear;
	}
	choose(gear: Gear, s: Session) {
		if (isDriving(s)) this.report(this.engage(gear, s), s);
	}
	perform(action: Action, s: Session) {
		if (!isDriving(s)) return;
		const d = s.dynamics;
		const { brake, clutch } = this.pedals;
		if (action === "gearUp" || action === "gearDown") {
			const up = action === "gearUp";
			if (d.gear) this.report(d.shift(up ? 1 : -1, s.speed, brake, clutch), s);
			else if (this.gears(s).length) this.choose(up ? "D" : "R", s);
		} else if (action === "parkingBrake")
			this.report(d.toggleParkingBrake(s.speed), s);
		else if (action === "restartEngine" && d.gear)
			this.report(d.restart(s.speed, clutch), s);
	}
	// Returns whether the key has chosen a gear. On the open road 5 is the
	// parking brake as long as the car hardly moves, and fifth gear after that.
	key(e: KeyboardEvent, s: Session) {
		const number = /^(?:Digit|Numpad)([1-6])$/.exec(e.code)?.[1];
		if (!number) return false;
		const byName = this.keysNameGears(s);
		const gear = byName ? (number as Gear) : this.gears(s)[Number(number) - 1];
		if (!gear || (gear === "5" && Math.abs(s.speed) < walkingPace))
			return false;
		e.preventDefault();
		if (!e.repeat) this.choose(gear, s);
		return true;
	}

	update(s: Session) {
		const { gear } = s.dynamics;
		// A new start or a rewind moves the gearbox, but never the real lever.
		if (s !== this.session || gear !== this.gear) this.seen = undefined;
		this.session = s;
		this.gear = gear;
		if (isDriving(s)) this.follow(s);
		this.input.gear = this.gear = s.dynamics.gear;
		this.input.direction = s.direction < 0 ? -1 : 1;
	}
	// An H-pattern lever may move before the clutch is down. The gear follows
	// as soon as the gearbox accepts it.
	private follow(s: Session) {
		const at = this.input.shifter;
		const d = s.dynamics;
		if (!d.gear) {
			if (at && at !== "N" && Math.abs(s.speed) <= standing) this.point(at, s);
			return;
		}
		if (at && at !== this.seen) {
			// Found in neutral, it must not take a parked car out of P.
			const found = !this.seen;
			this.wanted = found && at === "N" ? undefined : at;
			this.explained = found;
			this.seen = at;
		}
		const { wanted } = this;
		if (!wanted) return;
		const manual = d.transmission === "manual";
		const gear = manual || wanted === "R" || wanted === "N" ? wanted : "D";
		const notice = d.gears.includes(gear)
			? this.engage(gear, s)
			: t("The yard only needs 1, 2 and reverse.");
		if (!notice) this.wanted = undefined;
		else if (!this.explained) this.message(notice);
		this.explained = true;
	}

	// The next thing to do, or else the engine speed.
	hint(s: Session) {
		const d = s.dynamics;
		const manual = d.transmission === "manual";
		if (!d.gear)
			return t`The throttle drives ${s.direction < 0 ? "backwards" : "forwards"}`;
		if (d.stalled) return t("Stalled");
		if (d.gear === "N" && manual)
			return t(d.openRoad ? "Choose first gear" : "Hold the clutch to shift");
		if (d.gear === "N" || d.gear === "P") return t("Hold the brake to shift");
		if (d.parkingBrake) return t("Release the parking brake");
		const speed = t`${Math.round(d.rpm / 25) * 25} rpm`;
		return manual && !d.openRoad
			? t`${speed} · Clutch ${Math.round(100 * d.clutch)}%`
			: speed;
	}
}
