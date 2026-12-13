import * as T from "three";
import { rad } from "./rig.ts";
import { box, group, rod, vec } from "./shapes.ts";

// Seat offsets are metres. Aim is in degrees of the reflected field,
// measured outwards from each door and up from the stock setting.
export const defaultViewSetup = {
	fov: 65,
	handOverHand: true,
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

const extensionX = 1.367;
const stockX = 1.14;

// Clip-on towing glass and clamps. The same arm carries the virtual camera
// outside the existing mirror so a wide trailer obscures less of the road.
export function towingMirrors() {
	const root = new T.Group();
	const glass = new T.MeshStandardMaterial({
		color: 0xc3d0dc,
		metalness: 0.9,
		roughness: 0.12,
	});
	for (const side of [-1, 1]) {
		const housing = group(root, side * extensionX, 1.077, 0.604);
		housing.rotation.y = -side * 0.28;
		box(housing, "#151b21", 0, 0, 0, 0.229, 0.155, 0.085, 0.039);
		box(housing, "#090c0e", 0, 0, 0.03, 0.219, 0.151, 0.045, 0.019);
		box(housing, glass, 0, 0, 0.054, 0.202, 0.129, 0.009, 0.004);
		for (const height of [1.01, 1.125]) {
			rod(
				root,
				"#272e36",
				vec(side * 1.034, height, 0.598),
				vec(side * 1.355, height, 0.588),
				0.011,
			);
			box(
				root,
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
	return root;
}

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
	wheelbase: number,
	sport: boolean,
) {
	const x = side * (setup.extended ? extensionX : stockX);
	camera.position.set(x, 1.077, 0.71 - wheelbase);
	const yaw =
		side * (0.188 + (side < 0 ? setup.leftYaw : setup.rightYaw) * rad);
	const pitch = -0.128 + (side < 0 ? setup.leftPitch : setup.rightPitch) * rad;
	camera.rotation.set(pitch, Math.PI + yaw, 0, "YXZ");
	if (setup.seatHeight || setup.seatForward) {
		const eyeHeight = (sport ? 1.19 : 1.255) + 0.022;
		const dy = camera.position.y - eyeHeight;
		const dz = 0.71 - (1.39 + 0.106);
		outgoing.set(0, 0, -1).applyQuaternion(camera.quaternion);
		normal
			.set(x + 0.39, dy, dz)
			.normalize()
			.sub(outgoing)
			.normalize();
		incident
			.set(x + 0.39, dy - setup.seatHeight, dz + setup.seatForward)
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
