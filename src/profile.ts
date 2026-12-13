import { type Dimensions, standard, type TrailerType } from "./rig.ts";

export type { TrailerType };

// Example loaded rigs for practice. Mass and height are independent of
// the dimensions used to position the hitch and calculate the towing path.
function trailer(
	trailerType: TrailerType,
	label: string,
	drawbar: number,
	width: number,
	height: number,
	mass: number,
	braked: boolean,
) {
	const d: Required<Dimensions> = {
		...standard,
		trailerType,
		drawbar,
		width,
		height,
		mass,
		carMass: 1690,
		braked,
		extendedMirrors: false,
	};
	return { label, d };
}

export const trailerProfiles = {
	box: trailer(
		"box",
		"Driving-school box",
		standard.drawbar,
		standard.width,
		2.38,
		900,
		true,
	),
	utility: trailer("utility", "Open utility", 2.45, 1.86, 1.02, 440, false),
	covered: trailer(
		"covered",
		"Canvas-covered trailer",
		2.86,
		1.94,
		2.22,
		810,
		true,
	),
	caravan: trailer("caravan", "Touring caravan", 3.78, 2.14, 2.63, 1350, true),
	horse: trailer("horse", "Tandem horse trailer", 3.45, 2.1, 2.79, 1660, true),
} satisfies Record<TrailerType, { label: string; d: Required<Dimensions> }>;
