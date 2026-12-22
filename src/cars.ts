import { texts } from "./language.ts";
// One table describes every tow car. Bodywork, collision footprints, physics,
// mirrors and the driver's eye point all read the same numbers. Lengths are in
// metres, masses in kg. Positions along the car are measured back from the
// front axle, so a longer wheelbase never moves the driver.
export type CarType = "estate" | "hatch" | "suv" | "van" | "pickup";

export interface CarSpec {
	label: string;
	// What a driver notices when towing with it.
	character: string;
	wheelbase: number;
	overhang: number; // rear axle to tow ball
	mass: number; // loaded
	width: number; // bodywork without mirrors
	height: number; // roof above the road
	halfTrack: number;
	tyreRadius: number;
	nose: number; // front axle to front bumper
	tail: number; // rear bumper to the centre of the tow ball
	eye: { x: number; y: number; z: number };
	mirror: { reach: number; y: number; z: number }; // reach from the centre line
	centreHeight: number; // centre of mass
	rollStiffness: number; // N·m per radian of body roll
	torque: number; // engine peak, N·m
	power: number; // engine peak, kW
	dragArea: number; // drag coefficient times frontal area, m²
	towLimit: number; // braked trailer
}

export const paints = texts({
	graphite: { label: "Graphite blue", color: "#354c60" },
	red: { label: "Crimson", color: "#96221e" },
	white: { label: "Pearl white", color: "#e4e6e3" },
	silver: { label: "Silver", color: "#9aa4a9" },
	black: { label: "Deep black", color: "#15191d" },
	green: { label: "Forest green", color: "#27493a" },
	blue: { label: "Ocean blue", color: "#1f5a94" },
	amber: { label: "Signal amber", color: "#d08a1f" },
} as const);
export type PaintName = keyof typeof paints;

export const cars: Record<CarType, CarSpec> = texts({
	estate: {
		label: "Estate",
		character: "The driving-school all-rounder. Low, stable and easy to place.",
		wheelbase: 2.73,
		overhang: 1.07,
		mass: 1690,
		width: 1.84,
		height: 1.49,
		halfTrack: 0.796,
		tyreRadius: 0.329,
		nose: 0.87,
		tail: 0.18,
		eye: { x: -0.39, y: 1.255, z: 1.39 },
		mirror: { reach: 1.1655, y: 1.077, z: 0.71 },
		centreHeight: 0.54,
		rollStiffness: 105000,
		torque: 340,
		power: 110,
		dragArea: 0.66,
		towLimit: 1900,
	},
	hatch: {
		label: "Compact",
		character:
			"Short and light. It turns tightly, and a heavy trailer pushes it around sooner.",
		wheelbase: 2.62,
		overhang: 0.98,
		mass: 1430,
		width: 1.79,
		height: 1.46,
		halfTrack: 0.77,
		tyreRadius: 0.317,
		nose: 0.85,
		tail: 0.18,
		eye: { x: -0.37, y: 1.235, z: 1.37 },
		mirror: { reach: 1.12, y: 1.06, z: 0.7 },
		centreHeight: 0.53,
		rollStiffness: 90000,
		torque: 250,
		power: 96,
		dragArea: 0.64,
		towLimit: 1400,
	},
	suv: {
		label: "SUV",
		character:
			"Heavy with a high seat. You see over hedges, and the body leans more.",
		wheelbase: 2.78,
		overhang: 1.09,
		mass: 1930,
		width: 1.88,
		height: 1.69,
		halfTrack: 0.8,
		tyreRadius: 0.358,
		nose: 0.9,
		tail: 0.18,
		eye: { x: -0.39, y: 1.44, z: 1.42 },
		mirror: { reach: 1.19, y: 1.23, z: 0.72 },
		centreHeight: 0.64,
		rollStiffness: 118000,
		torque: 400,
		power: 140,
		dragArea: 0.83,
		towLimit: 2300,
	},
	van: {
		label: "Van",
		character:
			"You sit high and far forward. The long body needs early steering and wide turns.",
		wheelbase: 3,
		overhang: 1.17,
		mass: 2280,
		width: 1.9,
		height: 1.99,
		halfTrack: 0.815,
		tyreRadius: 0.346,
		nose: 0.91,
		tail: 0.18,
		eye: { x: -0.44, y: 1.68, z: 1.02 },
		mirror: { reach: 1.23, y: 1.4, z: 0.3 },
		centreHeight: 0.72,
		rollStiffness: 135000,
		torque: 400,
		power: 110,
		dragArea: 1.07,
		towLimit: 2500,
	},
	pickup: {
		label: "Pickup",
		character:
			"The strongest puller. Its long tail moves the tow ball a lot for every bit of steering.",
		wheelbase: 3.12,
		overhang: 1.3,
		mass: 2210,
		width: 1.87,
		height: 1.82,
		halfTrack: 0.785,
		tyreRadius: 0.385,
		nose: 0.91,
		tail: 0.18,
		eye: { x: -0.4, y: 1.56, z: 1.42 },
		mirror: { reach: 1.22, y: 1.35, z: 0.71 },
		centreHeight: 0.71,
		rollStiffness: 120000,
		torque: 450,
		power: 125,
		dragArea: 1.03,
		towLimit: 3000,
	},
});
