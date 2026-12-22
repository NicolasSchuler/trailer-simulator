import { type CarSpec, cars } from "./cars.ts";
import { clamp } from "./rig.ts";

// Engine and gear data for the open road. The training yard keeps its own
// gentle low-speed governor in drivetrain.ts.
export const idle = 820;
export const redline = 4400;
export const radiansPerRpm = Math.PI / 30;
export const efficiency = 0.92; // of the drivetrain
export const airDensity = 1.2;

// Overall ratios, engine turns per wheel turn. Reverse and the first two are
// also used in the yard.
export const ratios = {
	R: 17.8,
	"1": 16,
	"2": 9.6,
	"3": 6.2,
	"4": 4.4,
	"5": 3.4,
	"6": 2.75,
} as const;
export type ForwardGear = Exclude<keyof typeof ratios, "R">;
export const forwardGears = ["1", "2", "3", "4", "5", "6"] as const;

// Full-load torque of a turbo diesel: weak below the boost threshold, flat in
// the middle, then limited by power.
export function fullTorque(rpm: number, car: CarSpec = cars.estate) {
	if (rpm <= 0) return 0;
	const boost = clamp((rpm - 900) / 850, 0, 1);
	const spooled = 0.42 + 0.58 * boost * boost * (3 - 2 * boost);
	const limited = (car.power * 1000) / (rpm * radiansPerRpm);
	const governor = clamp((redline + 200 - rpm) / 300, 0, 1);
	return Math.min(car.torque * spooled, limited) * governor;
}
// Friction and pumping losses that slow the car when the driver lifts off.
export const engineDrag = (rpm: number, car: CarSpec = cars.estate) =>
	car.torque * (0.07 + 0.09 * clamp(rpm / redline, 0, 1));

export const rpmIn = (gear: ForwardGear, speed: number, tyreRadius: number) =>
	(Math.abs(speed) * ratios[gear]) / (tyreRadius * radiansPerRpm);

// Extra drag area behind the car, m². Low loads hide in its slipstream.
export const trailerDragArea = {
	box: 1.05,
	utility: 0.25,
	covered: 0.95,
	caravan: 1.65,
	horse: 1.5,
	boat: 0.5,
	flatbed: 0.6,
	transporter: 0.8,
} as const;

// An automatic picks the gear from speed and pedal: early changes under light
// throttle, later ones when the driver asks for power, never hunting between.
export class AutoShift {
	gear = 0; // index into forwardGears
	private rest = 0; // seconds until the next change is allowed
	reset(speed = 0, tyreRadius = cars.estate.tyreRadius) {
		this.rest = 0;
		this.gear = 0;
		while (
			this.gear < 5 &&
			rpmIn(forwardGears[this.gear], speed, tyreRadius) > 2100
		)
			this.gear++;
	}
	copy() {
		return Object.assign(new AutoShift(), this);
	}
	step(speed: number, throttle: number, tyreRadius: number, seconds: number) {
		this.rest = Math.max(0, this.rest - seconds);
		const rpm = rpmIn(forwardGears[this.gear], speed, tyreRadius);
		if (!this.rest) {
			const up = 1750 + 1950 * throttle ** 1.6,
				down = 1150 + 950 * throttle ** 2;
			if (rpm > up && this.gear < 5) this.change(1);
			else if (rpm < down && this.gear > 0) {
				// Do not kick down into a gear that would change straight back.
				const lower = rpmIn(forwardGears[this.gear - 1], speed, tyreRadius);
				if (lower < up - 120 || rpm < 1000) this.change(-1);
			}
		}
		return forwardGears[this.gear];
	}
	private change(by: number) {
		this.gear += by;
		this.rest = 0.7;
	}
	// The drive eases briefly while the next gear engages.
	get engaged() {
		return this.rest > 0.48 ? 0.35 : 1;
	}
}
