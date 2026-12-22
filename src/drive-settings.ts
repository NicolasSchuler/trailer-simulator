import type { Hands } from "./control-words.ts";
import type { Transmission } from "./drivetrain.ts";
import { texts } from "./language.ts";

// Name, label, lowest and highest value, step, usual value and unit.
export const steeringSliders = texts([
	["resistance", "Steering weight", 30, 220, 10, 100, "%"],
	["centering", "Self-centring", 0, 250, 10, 100, "%"],
] as const);
export const roadSliders = texts([
	["grade", "Slope to the north", -8, 8, 1, 0, "%"],
	["texture", "Rough surface", 1, 4, 0.5, 1, "×"],
	["noseWeight", "Weight on the tow ball", 2, 10, 1, 5, "%"],
	["offset", "Load to the right", -12, 12, 1, 0, "cm"],
] as const);
export const sliders = [...steeringSliders, ...roadSliders];
type Name = (typeof sliders)[number][0];

type DriveSettings = { transmission: Transmission } & Record<Name, number>;

// How to drive with keys, fingers, a gamepad or a wheel, and what is true for
// everybody.
export const transmissions: Record<
	Transmission,
	{ title: string; by: Record<Hands, string>; always: string }
> = texts({
	assisted: {
		title: "Assisted",
		by: {
			keys: "W drives forwards, S brakes and drives back.",
			touch:
				"Forward and Back move the rig, and each of them brakes while it rolls the other way.",
			pad: "The right trigger drives forwards, the left one brakes and drives back.",
			wheel: "Shift down to drive backwards and up to drive forwards again.",
		},
		always: "The car picks its gear and holds itself on a hill.",
	},
	automatic: {
		title: "Automatic",
		by: {
			keys: "W is the throttle and S the brake. Hold the brake to choose P, R, N or D with the keys 1 to 4.",
			touch: "Hold the brake to choose P, R, N or D.",
			pad: "The right trigger is the throttle and the left one the brake. Hold the brake to choose P, R, N or D with the D-pad.",
			wheel:
				"Hold the brake to choose P, R, N or D with your paddles or lever.",
		},
		always: "The car creeps as soon as you let go of the brake.",
	},
	manual: {
		title: "Manual",
		by: {
			keys: "W is the throttle, S the brake and Shift the clutch. Hold the clutch to choose a gear with the keys 1 to 4, and 5 for the parking brake. On the open road the clutch works by itself, and the keys 1 to 6 are the gears.",
			touch:
				"Hold the clutch to choose a gear. On the open road the clutch works by itself.",
			pad: "The right trigger is the throttle, the left one the brake and X the clutch. Hold the clutch to change gear with the D-pad. On the open road the clutch works by itself.",
			wheel:
				"Press the clutch to change gear with your paddles or lever. Without a clutch pedal, Shift is the clutch in the yard, and on the open road it works by itself.",
		},
		always: "The engine can stall.",
	},
});

// The gearbox and the steering are a matter of taste and stay for the next
// visit. A slope or a load belongs to one experiment, so it does not.
export const keptSettings = ({
	transmission,
	resistance,
	centering,
}: DriveSettings) => ({ transmission, resistance, centering });

export function restoreDriveSettings(data: unknown): DriveSettings {
	const saved = (
		typeof data === "object" && data ? data : {}
	) as Partial<DriveSettings>;
	const settings = {
		transmission: "assisted",
		...Object.fromEntries(
			sliders.map(([name, , , , , usual]) => [name, usual]),
		),
	} as DriveSettings;
	for (const [name, , min, max] of steeringSliders) {
		const value = saved[name];
		if (typeof value === "number" && value >= min && value <= max)
			settings[name] = value;
	}
	const { transmission } = saved;
	if (
		typeof transmission === "string" &&
		Object.hasOwn(transmissions, transmission)
	)
		settings.transmission = transmission;
	return settings;
}
