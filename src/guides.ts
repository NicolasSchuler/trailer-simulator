import * as T from "three";
import {
	advance,
	axle,
	ball,
	carOf,
	clamp,
	offset,
	trailerHalfTrack,
} from "./rig.ts";
import type { Session } from "./session.ts";

// Roll the same hitch model forward in time, drawing two wheel paths at the
// current lock. The lines stop before contact. They exert no steering input.
export class Guides {
	group = new T.Group();
	bands = [-1, 1].map((side) => {
		const coords = new T.BufferAttribute(new Float32Array(2 * 82 * 3), 3);
		const geo = new T.BufferGeometry();
		geo.setAttribute("position", coords);
		const index: number[] = [];
		for (let i = 0; i < 80; i++) {
			const n = i * 2;
			if (i % 5 !== 4) index.push(n, n + 1, n + 2, n + 1, n + 2, n + 3);
		}
		geo.setIndex(index);
		const mat = new T.MeshBasicMaterial({
			color: "#69edc1",
			side: T.DoubleSide,
			transparent: true,
			opacity: 0.81,
			depthWrite: false,
		});
		const strip = new T.Mesh(geo, mat);
		strip.frustumCulled = false;
		this.group.add(strip);
		return { side, coords, geo, mat };
	});
	update(s: Session) {
		const { d, steer, travelDirection: direction, attached } = s;
		let current = s.pose;
		let i = 0;
		for (; i <= 80; i++) {
			if (s.contactAt(current)) break;
			const reference =
				direction > 0
					? { ...offset(current, 0, -d.wheelbase), yaw: current.yaw }
					: attached
						? axle(current, d)
						: { ...ball(current, d), yaw: current.yaw };
			const half =
				direction > 0
					? carOf(d).halfTrack
					: attached
						? trailerHalfTrack(d)
						: 0.1;
			for (const band of this.bands) {
				for (const [j, lateral] of [-0.046, 0.046].entries()) {
					const point = offset(reference, half * band.side + lateral, 0);
					band.coords.setXYZ(i * 2 + j, point.x, 0.036, point.z);
				}
			}
			current = advance(current, steer, direction * 0.133, d);
		}
		for (const band of this.bands) {
			band.coords.needsUpdate = true;
			band.geo.setDrawRange(
				0,
				clamp(i - 1 - Math.floor((i - 1) / 5), 0, 64) * 6,
			);
			band.mat.color.set(i < 26 ? "#ff7854" : "#63ecc5");
		}
	}
}
