import type { Course, Route } from "./course.ts";
import { cornerRadius, endRoad, halfRoad } from "./course.ts";
import { straightMarkerHalfLength } from "./parking.ts";
import type { Dimensions, Point, Rig } from "./rig.ts";
import { angle, axle, body, carOf, carOutline, outline, rad } from "./rig.ts";

// The catalogue specifies "approximately parallel". These angular thresholds
// and the straight exercise's marker spacing are simulator tolerances.
const headingTolerance = 6 * rad;
const articulationTolerance = 5 * rad;
const epsilon = 1e-9;
// The map and the assessment use the same end of the rounded kerb and
// the same band for the wider vehicle's kerb-facing edge.
export const exitLaneStart = -halfRoad - cornerRadius;
export const maxKerbGap = 1;

export function evaluate(p: Rig, d: Dimensions, course: Course, route: Route) {
	const trailer = axle(p, d);
	const size = body(d);
	const carWidth = carOf(d).width;
	const carCorners = carOutline(p, d);
	const boxCorners = outline(trailer, d.width, size.boxFront, size.boxBack);
	const corners = [...carCorners, ...boxCorners];

	const straight = course === "straight";
	const forward = course === "forward";
	const heading = straight ? 0 : forward ? -Math.PI / 2 : Math.PI / 2;
	const parallel =
		Math.abs(angle(p.yaw - heading)) <= headingTolerance + epsilon &&
		Math.abs(angle(p.trailer - heading)) <= headingTolerance + epsilon &&
		Math.abs(angle(p.trailer - p.yaw)) <= articulationTolerance + epsilon;

	// Measure both ends of the wider vehicle's right edge. An axle-only check
	// could admit a skewed box with its rear corner outside the metre band.
	const right = (point: Point) =>
		straight ? point.x : forward ? -point.z : point.z;
	const edgeGap = (points: Point[]) =>
		halfRoad - Math.min(right(points[1]), right(points[2]));
	const gap =
		d.width > carWidth
			? edgeGap(boxCorners)
			: d.width < carWidth
				? edgeGap(carCorners)
				: Math.max(edgeGap(carCorners), edgeGap(boxCorners));

	// The straight part of the side street starts beyond the rounded return.
	// Both the nose and the trailer tail must be out of the junction.
	const clear = straight
		? Math.abs(trailer.z - route.target.z) <= straightMarkerHalfLength + epsilon
		: (course === "corner" || forward) &&
			corners.every((point) => point.x <= exitLaneStart + epsilon);
	const inLane = corners.every(
		(point) =>
			right(point) >= -epsilon &&
			right(point) <= halfRoad + epsilon &&
			(straight ? Math.abs(point.z) : -point.x) <= endRoad + epsilon,
	);
	// The right turn is lane practice. Only the two reverse exercises ask for
	// parking close to the kerb. Session checks the stop and attempt history.
	const done =
		clear && parallel && inLane && (forward || gap <= maxKerbGap + epsilon);
	return { gap, parallel, clear, done };
}

export class Corrections {
	count = 0;
	private reversing = false;

	// Feed actual signed travel, never gear selections, pedal presses or time.
	tick(travel: number): void {
		if (travel < 0) this.reversing = true;
		if (travel > 0 && this.reversing) {
			this.count++;
			this.reversing = false;
		}
	}

	copy() {
		const snapshot = new Corrections();
		snapshot.count = this.count;
		snapshot.reversing = this.reversing;
		return snapshot;
	}
}
