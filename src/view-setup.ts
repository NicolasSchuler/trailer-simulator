import * as T from "three";
import { type CarSpec, cars } from "./cars.ts";
import { mirrorExtension } from "./parking.ts";
import { rad } from "./rig.ts";
import { box, group, rod, vec } from "./shapes.ts";

// Seat offsets are metres. Aim is in degrees of the reflected field,
// measured outwards from each door and up from the stock setting.
export const defaultViewSetup = {
	fov: 65,
	seatHeight: 0,
	seatForward: 0,
	leftYaw: 0,
	leftPitch: 0,
	rightYaw: 0,
	rightPitch: 0,
	curvature: 0,
	extended: false,
};
export type ViewSetup = typeof defaultViewSetup;

// The glass sits just inside the tip of the housing.
const glassX = (car: CarSpec, extended: boolean) =>
	extended
		? car.mirror.reach + mirrorExtension - 0.113
		: car.mirror.reach - 0.0255;
const nominal = cars.estate.mirror;

// Clip-on towing glass and clamps. The same arm carries the virtual camera
// outside the existing mirror so a wide trailer obscures less of the road.
// The clamps grip the housing, so the whole set moves with it.
export function towingMirrors() {
	const root = new T.Group();
	const sides = [-1, 1].map((side) => {
		const mount = group(root);
		mount.name = side < 0 ? "Left extension" : "Right extension";
		return mount;
	});
	const glass = new T.MeshStandardMaterial({
		color: 0xc3d0dc,
		metalness: 0.9,
		roughness: 0.12,
	});
	for (const [i, side] of [-1, 1].entries()) {
		const mount = sides[i];
		const housing = group(
			mount,
			side * glassX(cars.estate, true),
			nominal.y,
			nominal.z - 0.106,
		);
		housing.rotation.y = -side * 0.28;
		box(housing, "#151b21", 0, 0, 0, 0.229, 0.155, 0.085, 0.039);
		box(housing, "#090c0e", 0, 0, 0.03, 0.219, 0.151, 0.045, 0.019);
		box(housing, glass, 0, 0, 0.054, 0.202, 0.129, 0.009, 0.004);
		for (const height of [1.01, 1.125]) {
			rod(
				mount,
				"#272e36",
				vec(side * 1.034, height, 0.598),
				vec(side * 1.355, height, 0.588),
				0.011,
			);
			box(
				mount,
				"#0b1115",
				side * 1.086,
				height,
				0.594,
				0.051,
				0.038,
				0.129,
				0.011,
			);
		}
	}
	root.visible = false;
	return {
		root,
		fit(car: CarSpec) {
			for (const [i, side] of [-1, 1].entries())
				sides[i].position.set(
					side * (car.mirror.reach - nominal.reach),
					car.mirror.y - nominal.y,
					car.mirror.z - nominal.z,
				);
		},
	};
}

// Eye point in body coordinates. The Sport seat is mounted lower.
export const eyePoint = ({ eye }: CarSpec, sport: boolean) => ({
	...eye,
	y: eye.y - (sport ? 0.065 : 0),
});

// The mirror is fixed to the door. Changing the eye point changes the
// incident ray. Reflect that ray about the plane set by the stock eye and
// the independently aimed outgoing direction, then apply body motion.
const incident = new T.Vector3();
const outgoing = new T.Vector3();
const normal = new T.Vector3();
export function aimMirror(
	camera: T.PerspectiveCamera,
	side: number,
	setup: ViewSetup,
	body: T.Object3D,
	car: CarSpec,
	wheelbase: number,
	sport: boolean,
) {
	const x = side * glassX(car, setup.extended);
	const { y, z } = car.mirror;
	camera.position.set(x, y, z - wheelbase);
	const yaw =
		side * (0.188 + (side < 0 ? setup.leftYaw : setup.rightYaw) * rad);
	const pitch = -0.128 + (side < 0 ? setup.leftPitch : setup.rightPitch) * rad;
	camera.rotation.set(pitch, Math.PI + yaw, 0, "YXZ");
	if (setup.seatHeight || setup.seatForward) {
		const eye = eyePoint(car, sport);
		const dx = x - eye.x;
		const dy = y - (eye.y + 0.022);
		const dz = z - (eye.z + 0.106);
		outgoing.set(0, 0, -1).applyQuaternion(camera.quaternion);
		normal.set(dx, dy, dz).normalize().sub(outgoing).normalize();
		incident
			.set(dx, dy - setup.seatHeight, dz + setup.seatForward)
			.normalize()
			.reflect(normal);
		camera.rotation.set(
			Math.asin(incident.y),
			Math.PI + Math.atan2(incident.x, incident.z),
			0,
			"YXZ",
		);
	}
	camera.position.applyQuaternion(body.quaternion).add(body.position);
	camera.quaternion.premultiply(body.quaternion);
	// Match the maximum ray slope used by the radial projection in the
	// fragment shader. At zero curvature the original projection is exact.
	const zoom = 1 / (1 + 0.38 * setup.curvature);
	if (camera.zoom !== zoom) {
		camera.zoom = zoom;
		camera.updateProjectionMatrix();
	}
}
