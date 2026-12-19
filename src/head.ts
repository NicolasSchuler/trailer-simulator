import * as T from "three";
import { clamp, rad } from "./rig.ts";

// The cabin is modelled relative to a nominal eye point. Moving the seat a
// little rearward fits both hands and the 6 o'clock grip in the forward view.
export function forwardFieldOfView(aspect: number, requested = 65) {
	// A portrait screen needs extra vertical room to retain both wheel grips.
	const portrait = Math.min(80, (2 * Math.atan(0.86 / aspect)) / rad);
	return Math.max(portrait, clamp(requested, 50, 82));
}

export const wheelRadius = (sport: boolean) => (sport ? 0.181 : 0.186);

// Local eye position and YXZ head rotation after the seat and inertia
// adjustments. Seeking should never integrate movement from the last seek.
export type EyePose = [number, number, number, number, number, number];
export function eyePose(camera: T.PerspectiveCamera): EyePose {
	const p = camera.position,
		r = camera.rotation;
	return [p.x, p.y, p.z, r.x, r.y, r.z];
}
export function restoreEyePose(camera: T.PerspectiveCamera, pose: EyePose) {
	const [x, y, z, pitch, yaw, roll] = pose;
	camera.position.set(x, y, z);
	camera.rotation.set(pitch, yaw, roll, "YXZ");
}

export function steeringColumn() {
	const shaft = new T.Group();
	shaft.position.set(0, -0.373, -0.582);
	shaft.rotation.x = -0.325;
	return shaft;
}

const shaftPlane = new T.Plane(new T.Vector3(0, 0, 1), 0);

// Undo both perspective and the tilt of the steering column, but not the
// wheel's current spin. A pointer can cross the rim without losing the grip.
export function projectGrip(
	camera: T.PerspectiveCamera,
	shaft: T.Object3D,
	sport: boolean,
	ndc: T.Vector2,
) {
	const cursor = new T.Raycaster();
	camera.updateWorldMatrix(true, false);
	shaft.updateWorldMatrix(true, false);
	cursor.setFromCamera(ndc, camera);
	const ray = cursor.ray.applyMatrix4(shaft.matrixWorld.clone().invert());
	const hit = ray.intersectPlane(shaftPlane, new T.Vector3());
	if (!hit) return null;
	const r = wheelRadius(sport);
	return { x: hit.x / r, y: hit.y / r };
}

// Exact critically damped response over a rendering interval with fixed
// target. A brief brake input first pitches the shell and then the driver.
class Deflection {
	value = 0;
	private rate = 0;
	reset() {
		this.value = this.rate = 0;
	}
	step(target: number, seconds: number, frequency: number) {
		const decay = Math.exp(-frequency * seconds);
		const error = this.value - target;
		const slope = this.rate + frequency * error;
		this.value = target + (error + seconds * slope) * decay;
		this.rate = (this.rate - frequency * seconds * slope) * decay;
		return this.value;
	}
}

export class DriverHead {
	private side = new Deflection();
	private fore = new Deflection();
	private gaze = new Deflection();
	private lastTime = 0;
	private lastMotion = -Infinity;
	settling = false;
	reset() {
		this.fore.reset();
		this.side.reset();
		this.gaze.reset();
		this.settling = false;
		this.lastTime = 0;
		this.lastMotion = -Infinity;
	}
	// The eyes move relative to the cabin. The exterior camera inherits the
	// same offset plus sprung-body motion, so braking never rotates the dashboard
	// with respect to the windscreen. No periodic camera shake is added.
	place(
		head: T.PerspectiveCamera,
		now: number,
		yaw: number,
		pitch: number,
		speed: number,
		turnRate: number,
		longitudinal: number,
		lateral: number,
		enabled: boolean,
		seatHeight = 0,
		seatForward = 0,
	) {
		const dt = clamp(now - this.lastTime, 0, 0.08);
		this.lastTime = now;
		if ((speed !== 0 || Math.abs(lateral) > 0.01) && enabled)
			this.lastMotion = now;
		this.settling = enabled && now - this.lastMotion < 0.85;
		if (!this.settling) {
			this.side.reset();
			this.fore.reset();
			this.gaze.reset();
		}
		const active = this.settling;
		const side = this.side.step(active ? clamp(lateral, -2, 2) : 0, dt, 16);
		const fore = this.fore.step(
			active ? clamp(longitudinal, -5, 5) : 0,
			dt,
			20,
		);
		const gaze = this.gaze.step(
			active ? clamp(turnRate * 0.09, -0.024, 0.024) : 0,
			dt,
			15,
		);
		// Inertia takes the torso a few millimetres out of a turn and
		// forward under braking. Suppress anticipation during a side check.
		const ahead = Math.max(0, 1 - Math.abs(yaw) * 2);
		const look = yaw + gaze * ahead;
		// In portrait, trade the strip of roof above the windscreen for
		// clearance between the steering wheel and the training overlays.
		const portrait = ahead * clamp((0.93 - head.aspect) * 0.3, 0, 0.12);
		// Lower the forward gaze slightly as the seat rises or approaches
		// the column. This keeps the lower rim in reach of a pointer.
		const framing = ahead * 0.8 * (seatHeight + seatForward);
		head.position.set(
			0.103 * Math.sin(look) - 0.012 * side,
			0.022 + seatHeight - 0.0012 * Math.abs(fore),
			0.106 - seatForward + 0.076 * (1 - Math.cos(look)) + 0.0052 * fore,
		);
		head.rotation.set(
			-0.225 + pitch + 0.0028 * fore - portrait - framing,
			-look,
			0.0045 * side,
			"YXZ",
		);
	}
}

export const towBallHeight = 0.439;

// Apply body pitch and roll above the grounded axles. Use the tow-ball
// elevation as the pivot plane so angular motion doesn't pull the socket
// off the ball. Both sides preserve the same plan position at the joint.
export function suspend(
	body: T.Object3D,
	pin: number,
	heave: number,
	pitch: number,
	roll: number,
) {
	body.rotation.set(pitch, 0, roll, "XYZ");
	body.position.set(0, -towBallHeight, -pin).applyQuaternion(body.quaternion);
	body.position.y += towBallHeight + heave - pin * Math.sin(pitch);
	body.position.z += pin;
}
