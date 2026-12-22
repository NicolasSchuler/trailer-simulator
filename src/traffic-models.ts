import * as T from "three";
import { bake } from "./bake.ts";
import { illuminate, lamps } from "./lights.ts";
import { carOf, clamp, standard } from "./rig.ts";
import { box, cylinder, group, mesh, rod, vec } from "./shapes.ts";
import { type Actor, carPath } from "./traffic.ts";
import { towCar } from "./vehicles.ts";

const tau = Math.PI * 2;
const black = "#2b303a",
	denim = "#303d56",
	alloy = "#c8d2d7",
	skin = "#ad7252",
	lime = "#ebf462";
const up = vec(0, 1, 0);
const sphere = new T.SphereGeometry(1, 16, 12);

function trafficCar(root: T.Group) {
	const lights = lamps();
	const paint = new T.MeshStandardMaterial({
		color: "#136969",
		metalness: 0.42,
		roughness: 0.23,
	});
	const wheels = towCar(root, standard, paint, lights);
	return (actor: Actor) => {
		// Differentiate the S-shaped lateral transition to steer the front wheels.
		const k = carPath(actor.z).curvature;
		for (const wheel of wheels) {
			wheel.rotation.order = "YXZ";
			wheel.rotation.x = -actor.travel / carOf(standard).tyreRadius;
			wheel.rotation.y =
				wheel.position.z < 0
					? -Math.atan((standard.wheelbase * k) / (1 - wheel.position.x * k))
					: 0;
		}
		illuminate(
			lights,
			{
				beam: true,
				reverse: false,
				brake: actor.z < -32.9,
				signal: 0,
				fog: false,
			},
			true,
			true,
		);
	};
}

function bicycle(root: T.Group) {
	const steel = "#7793a9",
		frame = group(root);
	const wheels = [-0.555, 0.555].map((z) => {
		const wheel = group(root, 0, 0.347, z);
		for (const [radius, thick, paint] of [
			[0.319, 0.026, black],
			[0.293, 0.011, alloy],
		] as const) {
			mesh(
				wheel,
				new T.TorusGeometry(radius, thick, 8, 42),
				paint,
				0,
				0,
				0,
			).rotation.y = Math.PI / 2;
		}
		cylinder(wheel, alloy, 0, 0, 0, 0.031, 0.122, 12).rotation.z = Math.PI / 2;
		for (let i = 0; i < 20; i++) {
			const phase = (tau * i) / 20;
			rod(
				wheel,
				steel,
				vec(i % 2 ? -0.036 : 0.036, 0, 0),
				vec(0, Math.cos(phase) * 0.293, Math.sin(phase) * 0.293),
				0.0026,
				5,
			);
		}
		for (const side of [-1, 1])
			box(wheel, "#ff9b0a", 0, side * 0.215, 0, 0.018, 0.03, 0.081);
		bake(wheel);
		return wheel;
	});
	const paint = "#f2872b";
	const top = vec(0, 0.806, 0.155),
		crank = vec(0, 0.307, 0),
		stem = vec(0, 0.86, -0.397);
	rod(frame, paint, top, crank, 0.025);
	rod(frame, paint, top, stem, 0.022);
	rod(frame, paint, crank, vec(0, 0.72, -0.432), 0.029);
	rod(frame, alloy, top, vec(0, 0.953, 0.19), 0.019);
	box(frame, black, 0, 0.934, 0.154, 0.177, 0.04, 0.255, 0.018);
	box(frame, "#d92919", 0, 0.877, 0.21, 0.07, 0.041, 0.024);
	box(frame, "#e3faff", 0, 0.887, -0.441, 0.092, 0.041, 0.052);
	rod(frame, black, vec(0, 0.711, -0.436), vec(0, 1.043, -0.373), 0.022);
	rod(
		frame,
		alloy,
		vec(-0.299, 1.043, -0.373),
		vec(0.299, 1.043, -0.373),
		0.014,
	);
	for (const s of [-1, 1]) {
		const rear = vec(s * 0.059, 0.347, 0.555),
			front = vec(s * 0.059, 0.347, -0.555);
		rod(frame, paint, rear, crank, 0.015);
		rod(frame, paint, rear, top, 0.012);
		rod(frame, black, front, vec(0, 0.72, -0.432), 0.019);
		rod(
			frame,
			black,
			vec(s * 0.19, 1.043, -0.373),
			vec(s * 0.3, 1.043, -0.373),
			0.021,
		);
		rod(
			frame,
			black,
			vec(0.061, 0.307 + s * 0.076, 0),
			vec(0.061, 0.347 + s * 0.03, 0.555),
			0.005,
		);
	}
	cylinder(frame, black, 0.056, 0.307, 0, 0.078, 0.013, 22).rotation.z =
		Math.PI / 2;
	bake(frame);
	return (travel: number) => {
		for (const wheel of wheels) wheel.rotation.x = -travel / 0.345;
	};
}

function face(body: T.Group, riding: boolean) {
	const head = group(body, 0, 0.719, 0);
	head.rotation.x = riding ? 0.435 : 0;
	cylinder(body, skin, 0, 0.575, 0, 0.072, 0.16);
	mesh(head, sphere, skin, 0, 0, 0).scale.set(0.102, 0.142, 0.116);
	mesh(head, sphere, "#322421", 0, 0.037, 0.026).scale.set(0.109, 0.126, 0.098);
	for (const s of [-1, 1]) {
		mesh(head, sphere, skin, s * 0.104, -0.018, 0.005).scale.set(
			0.014,
			0.03,
			0.02,
		);
		box(head, black, s * 0.046, 0.003, -0.101, 0.081, 0.039, 0.021, 0.009);
		rod(
			head,
			black,
			vec(s * 0.082, 0.008, -0.1),
			vec(s * 0.108, 0.006, 0.006),
			0.006,
		);
	}
	box(head, black, 0, 0.009, -0.117, 0.044, 0.01, 0.01);
	box(head, skin, 0, -0.027, -0.114, 0.029, 0.047, 0.028, 0.012);
	if (riding) {
		mesh(head, sphere, lime, 0, 0.082, 0).scale.set(0.144, 0.097, 0.17);
		for (const s of [-1, 1]) {
			rod(
				head,
				black,
				vec(s * 0.117, 0.054, -0.042),
				vec(s * 0.062, -0.122, -0.014),
				0.011,
			);
			box(head, black, s * 0.129, 0.102, 0.008, 0.015, 0.032, 0.149, 0.006);
		}
		box(head, black, 0, 0.063, -0.106, 0.238, 0.018, 0.175, 0.008);
	} else {
		mesh(head, sphere, "#303a59", 0, 0.085, 0).scale.set(0.126, 0.108, 0.131);
		cylinder(head, "#4f617b", 0, 0.062, 0, 0.126, 0.057);
		cylinder(body, "#f2b849", 0, 0.546, 0, 0.142, 0.111);
	}
}

// Whatever moves together is joined into one mesh. The hands of a cyclist stay
// on the handlebar, but the arms of somebody who walks swing.
function upperBody(parent: T.Group, riding: boolean) {
	const torso = group(parent),
		body = group(torso),
		jacket = riding ? "#187283" : "#c95036";
	box(body, denim, 0, 0, 0, 0.378, 0.208, 0.218, 0.074);
	box(body, jacket, 0, 0.254, 0, 0.404, 0.568, 0.263, 0.098);
	box(body, black, 0, 0.266, -0.132, 0.01, 0.452, 0.009);
	box(body, black, 0, 0.265, 0.181, 0.329, 0.492, 0.173, 0.065);
	box(body, "#47556b", 0, 0.185, 0.272, 0.281, 0.207, 0.05, 0.018);
	box(body, "#e4e6d5", 0, 0.201, 0.3, 0.237, 0.025, 0.011);
	for (const s of [-1, 1]) {
		box(
			body,
			black,
			s * 0.142,
			0.335,
			-0.103,
			0.048,
			0.426,
			0.043,
			0.018,
		).rotation.z = -s * 0.116;
	}
	face(body, riding);
	const arms = [-1, 1].map((s) => {
		const shoulder = group(riding ? body : torso, s * 0.193, 0.443, 0);
		const elbow = vec(
			s * 0.061,
			riding ? -0.195 : -0.286,
			riding ? -0.19 : 0.044,
		);
		const hand = vec(
			s * 0.054,
			riding ? -0.152 : -0.533,
			riding ? -0.44 : -0.054,
		);
		rod(shoulder, jacket, vec(0, 0, 0), elbow, 0.078);
		mesh(shoulder, sphere, jacket, 0, 0, 0).scale.setScalar(0.079);
		rod(shoulder, jacket, elbow, hand, 0.063);
		mesh(shoulder, sphere, jacket, elbow.x, elbow.y, elbow.z).scale.setScalar(
			0.078,
		);
		mesh(
			shoulder,
			sphere,
			riding ? black : skin,
			hand.x,
			hand.y,
			hand.z,
		).scale.set(0.05, 0.074, 0.055);
		if (riding)
			rod(
				shoulder,
				lime,
				elbow.clone().multiplyScalar(0.55),
				elbow.clone().multiplyScalar(0.74),
				0.081,
			);
		if (!riding) bake(shoulder);
		return shoulder;
	});
	bake(body);
	return (phase: number, weight: number, hip: number) => {
		torso.position.set(0, hip, riding ? 0.151 : 0);
		torso.rotation.x = riding ? -0.466 : -0.045;
		if (!riding) {
			torso.rotation.y = weight * Math.cos(phase) * 0.11;
			// The arm opposite the leading foot swings forward.
			arms[0].rotation.x = -weight * Math.cos(phase) * 0.52;
			arms[1].rotation.x = -arms[0].rotation.x;
		}
	};
}

// Two equal leg segments and a forward-facing knee. Feet follow the crank or
// a stride with a planted half-cycle, independent of rendering frame rate.
function leg(parent: T.Group, side: number, riding: boolean) {
	const x = 0.105 * side;
	const part = (draw: (part: T.Group) => void) => {
		const moving = group(parent);
		draw(moving);
		bake(moving);
		return moving;
	};
	const thigh = part((g) => cylinder(g, denim, 0, 0, 0, 0.093, 1));
	const knee = part((g) => {
		mesh(g, sphere, denim, 0, 0, 0).scale.setScalar(0.086);
	});
	const calf = part((g) => cylinder(g, denim, 0, 0, 0, 0.073, 1));
	const shoe = part((g) => {
		box(g, black, 0, -0.022, -0.042, 0.118, 0.104, 0.236, 0.041);
		box(g, alloy, 0, -0.071, -0.042, 0.121, 0.024, 0.24, 0.011);
	});
	const pedal = riding
		? part((g) => box(g, black, 0, 0, 0, 0.127, 0.026, 0.079))
		: null;
	const lever = riding
		? part((g) => cylinder(g, alloy, 0, 0, 0, 0.015, 0.162))
		: null;
	const delta = vec(0, 0, 0);
	function link(segment: T.Group, a: T.Vector3, b: T.Vector3) {
		delta.copy(b).sub(a);
		segment.position.copy(a).lerp(b, 0.5);
		segment.scale.y = delta.length();
		segment.quaternion.setFromUnitVectors(up, delta.normalize());
	}
	const pelvis = vec(x, 0, 0);
	return (phase: number, weight: number, hip: number) => {
		const t = phase + (side > 0 ? Math.PI : 0);
		if (pedal && lever) {
			const py = 0.307 + 0.162 * Math.cos(t),
				pz = -0.162 * Math.sin(t);
			pedal.position.set(x, py, pz);
			lever.position.set(side * 0.08, (py + 0.307) / 2, pz / 2);
			lever.rotation.x = -t;
			const footDown = side < 0 ? 1 - weight : 0;
			shoe.position.set(
				x + side * 0.113 * footDown,
				(py + 0.096) * (1 - footDown) + 0.089 * footDown,
				pz + 0.051,
			);
		} else {
			const stride = (t / tau) % 1;
			const heel =
				stride < 0.5 ? 4 * stride - 1 : Math.cos((stride - 0.5) * tau);
			shoe.position.set(
				x,
				0.09 + 0.117 * weight * Math.max(0, -Math.sin(t)),
				0.314 * weight * heel,
			);
		}
		pelvis.set(x, hip, riding ? 0.151 : 0);
		const ankle = shoe.position;
		const dy = hip - ankle.y,
			dz = pelvis.z - ankle.z;
		const length = Math.hypot(dy, dz);
		const ratio =
			Math.sqrt(Math.max(0, 0.435 ** 2 - length ** 2 / 4)) /
			Math.max(length, 0.001);
		knee.position.copy(ankle).lerp(pelvis, 0.5);
		knee.position.y += dz * ratio;
		knee.position.z -= dy * ratio;
		link(thigh, pelvis, knee.position);
		link(calf, knee.position, ankle);
	};
}

function traveller(parent: T.Group, riding: boolean) {
	const roll = riding ? bicycle(parent) : null;
	const torso = upperBody(parent, riding);
	const legs = [leg(parent, -1, riding), leg(parent, 1, riding)];
	return (actor: Actor) => {
		const phase = (tau * actor.travel) / (riding ? 3.77 : 1.256);
		const weight = clamp(actor.speed / (riding ? 0.82 : 1.4), 0, 1);
		const hip = riding
			? 0.949 + 0.052 * weight
			: 0.897 + 0.018 * Math.cos(phase * 2) * weight;
		roll?.(actor.travel);
		torso(phase, weight, hip);
		for (const update of legs) update(phase, weight, hip);
		parent.position.y =
			actor.y ??
			(riding ? 0 : 0.101 * clamp((Math.abs(actor.z) - 6.59) / 0.38, 0, 1));
	};
}

// Build each once on first use. Switching presets and scrubbing a replay
// only move or hide existing meshes. No animation clock runs under pause.
export function roadUserModels(world: T.Scene) {
	const models = new Map<
		Actor["kind"],
		{ root: T.Group; move: (actor: Actor) => void }
	>();
	return (actors: readonly Actor[]) => {
		for (const model of models.values()) model.root.visible = false;
		for (const actor of actors) {
			let model = models.get(actor.kind);
			if (!model) {
				const root = group(world);
				root.name = actor.kind;
				const move =
					actor.kind === "car"
						? trafficCar(root)
						: traveller(root, actor.kind === "cyclist");
				model = { root, move };
				models.set(actor.kind, model);
			}
			model.root.visible = true;
			model.root.position.set(actor.x, 0, actor.z);
			model.root.rotation.y = -actor.yaw;
			model.move(actor);
		}
	};
}
