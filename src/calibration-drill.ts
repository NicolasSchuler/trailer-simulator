import { dt, handwheelDegrees, rad, steeringRatio } from "./rig.ts";
import { Steering, type SteeringSetup, steeringLimits } from "./steering.ts";

export const tapTarget = 15;
export const turnTarget = 180;

// Model one held key and its run-out using the same fixed steps as driving.
// Each tap starts at centre. Only the unwind starts at the end of the turn.
export function movement(
	setup: SteeringSetup,
	ms: number,
	unwindFrom?: number,
	released = true,
) {
	const wheel = new Steering();
	wheel.setup = setup;
	wheel.reset(unwindFrom);
	const input = {
		pedal: 0,
		brake: false,
		slow: false,
		turn: unwindFrom === undefined ? 1 : -1,
	};
	const steps = Math.round(Math.min(ms, 2000) / (dt * 1000));
	for (let i = 0; i < steps; i++) wheel.step(input, 0, 0);
	if (released) {
		input.turn = 0;
		for (let i = 0; i < 0.3 / dt; i++) wheel.step(input, 0, 0);
	}
	return wheel.angle;
}

export function measure(setup: SteeringSetup, times: number[]) {
	const taps = times
		.slice(0, 3)
		.map((ms) => handwheelDegrees(movement(setup, ms)));
	const sweep = movement(setup, times[3]);
	const turn = handwheelDegrees(sweep);
	const finish = handwheelDegrees(movement(setup, times[4], sweep));
	// Positive means the wheel passed the target in that gesture's direction.
	const errors = [
		...taps.map((n) => n - tapTarget),
		turn - turnTarget,
		-finish,
	];
	return {
		error: errors.reduce((sum, n) => sum + Math.abs(n), 0) / errors.length,
		overshoot: errors.reduce((sum, n) => sum + Math.max(0, n), 0),
		finish,
	};
}

// The typical tap receives the same weight as the two long holds together.
// The median prevents one mistimed tap dominating the fit. Compare the
// actual turn and return against the two targets, including wheel inertia.
export function recommend(current: SteeringSetup, times: number[]) {
	const tapMs = times.slice(0, 3).sort((a, b) => a - b)[1];
	const tapAim = (tapTarget * rad) / steeringRatio;
	const turnAim = (turnTarget * rad) / steeringRatio;
	const score = (choice: SteeringSetup) => {
		const tap = movement(choice, tapMs);
		const turn = movement(choice, times[3]);
		const finish = movement(choice, times[4], turn);
		return (
			2 * ((tap - tapAim) / tapAim) ** 2 +
			((turn - turnAim) / turnAim) ** 2 +
			(finish / turnAim) ** 2
		);
	};
	let best = { ...current };
	let loss = score(current);
	const initialError = measure(current, times).error;
	const { tap, sweep } = steeringLimits;
	for (let t = tap[0] * 100; t <= tap[1] * 100; t += 5) {
		for (let s = sweep[0] * 100; s <= sweep[1] * 100; s += 5) {
			const next = { ...current, tap: t / 100, sweep: s / 100 };
			const error = score(next);
			// A better relative tap fit should never increase the overall
			// error shown to the driver for the same five inputs.
			if (error < loss && measure(next, times).error <= initialError) {
				loss = error;
				best = next;
			}
		}
	}
	return best;
}
