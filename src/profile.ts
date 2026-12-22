import { type CarType, cars } from "./cars.ts";
import { t } from "./language.ts";
import {
	axleOffset,
	type Dimensions,
	standard,
	type TrailerType,
} from "./rig.ts";

export type { TrailerType };

// The adjustable part of a tow car. Everything else follows from its type.
export function carDimensions(car: CarType) {
	const { wheelbase, overhang, mass } = cars[car];
	return { car, wheelbase, overhang, carMass: mass };
}

// Example loaded rigs for practice. Mass and height are independent of
// the dimensions used to position the hitch and calculate the towing path.
function trailer(
	trailerType: TrailerType,
	label: string,
	character: string,
	drawbar: number,
	width: number,
	height: number,
	mass: number,
	braked: boolean,
) {
	const d: Required<Dimensions> = {
		...standard,
		...carDimensions("estate"),
		trailerType,
		drawbar,
		width,
		height,
		mass,
		braked,
		extendedMirrors: false,
	};
	return {
		label: t(label),
		character: t(character),
		tandem: axleOffset(d) > 0,
		d,
	};
}

export const trailerProfiles = {
	box: trailer(
		"box",
		"Driving-school box",
		"The usual BE test trailer. Its tall corners are easy to see in both mirrors.",
		standard.drawbar,
		standard.width,
		2.38,
		900,
		true,
	),
	utility: trailer(
		"utility",
		"Open utility",
		"Short, light and unbraked. It reacts fast, and you can hardly see it.",
		2.45,
		1.86,
		1.02,
		440,
		false,
	),
	covered: trailer(
		"covered",
		"Canvas-covered trailer",
		"A little shorter than the box, so it answers the steering slightly sooner.",
		2.86,
		1.94,
		2.22,
		810,
		true,
	),
	caravan: trailer(
		"caravan",
		"Touring caravan",
		"Long and slow to react, with a big tail swing and a large side for the wind.",
		3.78,
		2.14,
		2.63,
		1350,
		true,
	),
	horse: trailer(
		"horse",
		"Tandem horse trailer",
		"Heavy and tall on two axles. A living load asks for very smooth driving.",
		3.45,
		2.1,
		2.79,
		1660,
		true,
	),
	boat: trailer(
		"boat",
		"Boat trailer",
		"The longest drawbar here. It bends slowly and needs room and patience.",
		4.15,
		2.08,
		1.92,
		1050,
		true,
	),
	flatbed: trailer(
		"flatbed",
		"Flatbed with mini excavator",
		"Low, dense and heavy. You can see over it, and you feel it push when you brake.",
		3.35,
		2.06,
		2.32,
		1850,
		true,
	),
	transporter: trailer(
		"transporter",
		"Car transporter",
		"Wide and very heavy. Check that your car may tow it before you hitch up.",
		3.7,
		2.18,
		1.98,
		2250,
		true,
	),
} satisfies Record<
	TrailerType,
	{
		label: string;
		character: string;
		tandem: boolean;
		d: Required<Dimensions>;
	}
>;
