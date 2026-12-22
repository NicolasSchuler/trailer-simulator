import { type Dimensions, offset, type Point, type Pose } from "./rig.ts";
import { locate, placeAt } from "./road-map.ts";

// How the car and the trailer stand on the open road. All streets and yards
// in town are level. Out there the road climbs, falls and leans into bends.
interface Ground {
	y: number; // height of the road below the axle that carries the pose
	pitch: number; // nose up, radians
	roll: number; // right side up, radians
}
export const level: Ground = { y: 0, pitch: 0, roll: 0 };

const sideways = 0.8; // metres from the middle of a vehicle to its wheels

// Each vehicle rests on its own wheels. The drawbar follows the tow ball, so
// that the coupling stays closed on every crest.
export function groundUnder(
	car: Pose,
	trailer: Pose,
	d: Dimensions,
	// Distance of the car along the loop, if it is known.
	hint = locate(car).s,
): { car: Ground; trailer: Ground } {
	const height = (p: Point) => {
		const { s, q } = locate(p, hint);
		return placeAt(s, q).y;
	};
	const roll = (p: Pose) =>
		Math.atan(
			(height(offset(p, sideways, 0)) - height(offset(p, -sideways, 0))) /
				(2 * sideways),
		);
	const rear = height(car);
	const slope = (height(offset(car, 0, -d.wheelbase)) - rear) / d.wheelbase;
	const hitch = rear - slope * d.overhang;
	const axle = height(trailer);
	return {
		car: { y: rear, pitch: Math.atan(slope), roll: roll(car) },
		trailer: {
			y: axle,
			pitch: Math.atan((hitch - axle) / d.drawbar),
			roll: roll(trailer),
		},
	};
}
