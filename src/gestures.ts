import { angle, clamp, lock, rad, steeringRatio } from "./rig.ts";

type Range = readonly [least: number, most: number];
// How far somebody outside can walk round, look down and come closer.
export interface Reach {
	azimuth: Range;
	elevation: Range;
	zoom: Range;
}
export const anywhere: Reach = {
	azimuth: [-Infinity, Infinity],
	elevation: [-0.05, 1.48],
	zoom: [2.4, 16],
};
// How far a driver turns and tilts the head.
export const headTurn: Range = [-2.16, 2.16];
export const headTilt: Range = [-0.41, 0.4];

// What a mouse, pen or finger on the driving view can change.
export interface PointerView {
	orbit: boolean;
	azimuth: number;
	elevation: number;
	zoom: number; // how far away the learner wants to stand
	readonly distance: number; // and how far away they do
	yaw: number;
	pitch: number;
	focus: number;
	pointerTarget?: number;
	wheelPoint(x: number, y: number): { x: number; y: number } | null;
	getSteering(): number;
	pointerCanSteer(): boolean;
	steerTo(target: number): void;
	centreView(): void;
	walkTo(azimuth: number, elevation: number, zoom: number): void;
}
interface Drag {
	pointerId: number;
	x: number;
	y: number;
	start: number;
	pitch: number;
	wheel: boolean;
	grip?: number;
	target: number;
	orbit: boolean;
}

// Drag the rim to steer, anything else to look around, and scroll to steer or
// zoom. Two fingers zoom as well. Returns a function that lets go of all this.
export function followPointer(
	scene: HTMLCanvasElement,
	view: PointerView,
	changed: () => void,
) {
	let drag: Drag | undefined;
	const fingers = new Map<number, { x: number; y: number }>();
	let pinch: { gap: number; zoom: number } | undefined;
	const gap = () => {
		const [a, b] = fingers.values();
		return Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
	};
	scene.addEventListener("pointerdown", (e) => {
		if (e.pointerType !== "touch" && e.button !== 0) return;
		fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (view.orbit && fingers.size === 2) {
			pinch = { gap: gap(), zoom: view.distance };
			drag = undefined;
			scene.setPointerCapture(e.pointerId);
			return;
		}
		if (drag || e.button !== 0) return;
		const hit = view.pointerCanSteer()
			? view.wheelPoint(e.clientX, e.clientY)
			: null;
		const radius = hit ? Math.hypot(hit.x, hit.y) : 0;
		const wheel = radius >= 0.72 && radius <= 1.24;
		drag = {
			pointerId: e.pointerId,
			orbit: view.orbit,
			x: e.clientX,
			y: e.clientY,
			grip: wheel && hit ? Math.atan2(hit.x, hit.y) : undefined,
			target: view.getSteering(),
			start: view.yaw,
			pitch: view.pitch,
			wheel,
		};
		if (!wheel) view.focus = 0;
		scene.setPointerCapture(e.pointerId);
		changed();
	});
	scene.addEventListener("pointermove", (e) => {
		if (fingers.has(e.pointerId))
			fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
		if (pinch && view.orbit) {
			const { azimuth, elevation } = view;
			view.walkTo(azimuth, elevation, (pinch.zoom * pinch.gap) / gap());
			changed();
			return;
		}
		if (!drag || e.pointerId !== drag.pointerId) return;
		if (drag.orbit !== view.orbit || (drag.wheel && !view.pointerCanSteer())) {
			if (drag.wheel) view.pointerTarget = undefined;
			drag = undefined;
			return;
		}
		const dx = e.clientX - drag.x,
			dy = e.clientY - drag.y;
		if (view.orbit) {
			// On from where it is, so that the way back begins at once at the end
			// of the reach.
			const { azimuth, elevation, zoom } = view;
			view.walkTo(azimuth - dx * 0.006, elevation + dy * 0.004, zoom);
			drag.x = e.clientX;
			drag.y = e.clientY;
		} else if (drag.wheel) {
			// The projected rim may be an ellipse. Work in the unrotated wheel
			// plane and unwrap the angle so one complete circle means one turn.
			const point = view.wheelPoint(e.clientX, e.clientY);
			if (!point || Math.hypot(point.x, point.y) < 0.36) {
				drag.grip = undefined;
				return;
			}
			const grip = Math.atan2(point.x, point.y);
			if (drag.grip !== undefined) {
				drag.target = clamp(
					drag.target + angle(grip - drag.grip) / steeringRatio,
					-lock,
					lock,
				);
				view.steerTo(drag.target);
			}
			drag.grip = grip;
		} else {
			view.yaw = clamp(drag.start + dx * 0.0046, ...headTurn);
			view.pitch = clamp(drag.pitch - dy * 0.0026, ...headTilt);
		}
		changed();
	});
	const endDrag = (e: PointerEvent) => {
		fingers.delete(e.pointerId);
		if (fingers.size < 2) pinch = undefined;
		if (drag?.pointerId !== e.pointerId) return;
		const wasWheel = drag.wheel;
		drag = undefined;
		if (wasWheel && view.pointerTarget !== undefined) {
			view.pointerTarget = undefined;
			changed();
		}
	};
	scene.addEventListener("pointerup", endDrag);
	scene.addEventListener("pointercancel", endDrag);
	scene.addEventListener("lostpointercapture", endDrag);
	scene.addEventListener("dblclick", () => {
		view.centreView();
		changed();
	});
	scene.addEventListener(
		"wheel",
		(e) => {
			if (e.ctrlKey) return;
			e.preventDefault();
			const units =
				e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? scene.clientHeight : 1;
			const motion =
				units * (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY);
			if (view.orbit) {
				const { azimuth, elevation, distance } = view;
				view.walkTo(azimuth, elevation, distance + motion * 0.012);
				changed();
				return;
			}
			if (!view.pointerCanSteer() || !motion) return;
			view.steerTo(
				(view.pointerTarget ?? view.getSteering()) + motion * rad * 0.038,
			);
			changed();
		},
		{ passive: false },
	);
	return () => {
		drag = pinch = undefined;
		fingers.clear();
	};
}
