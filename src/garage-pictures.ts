import { type CarType, type PaintName, paints } from "./cars.ts";
import { portrait } from "./portraits.ts";
import type { TrailerType } from "./profile.ts";
import { parkedTrailer, parkingModel } from "./vehicles.ts";

// The vehicles on the tiles of the garage, drawn from the same models as on
// the road.
const views = {
	car: { width: 552, height: 264, metres: 6 },
	trailer: { width: 552, height: 318, metres: 6.6 },
};
export const vehicleCanvas = (kind: keyof typeof views, type: string) =>
	`<canvas width="${views[kind].width}" height="${views[kind].height}" data-${kind}="${type}"></canvas>`;

function painted(car: CarType, color: string) {
	const { parked, paint } = parkingModel(car);
	paint.color.set(color);
	return parked;
}
function draw({ car, trailer }: DOMStringMap, color: string) {
	const { width, height, metres } = views[car ? "car" : "trailer"];
	const model = car
		? painted(car as CarType, color)
		: parkedTrailer(trailer as TrailerType);
	return new ImageData(portrait(model, width, height, metres), width, height);
}

// The latest picture of every vehicle waits here for the next visit.
const finished = new Map<string, { color: string; image: ImageData }>();

// Shows every car in the chosen paint, one new picture per frame, so that the
// window opens at once.
export function vehiclePictures(root: HTMLElement) {
	const canvases = [...root.querySelectorAll("canvas")];
	let waiting = 0;
	return function show(name: PaintName) {
		cancelAnimationFrame(waiting);
		for (const canvas of canvases) {
			const { car, trailer, shown } = canvas.dataset;
			const color = car ? paints[name].color : "own";
			if (shown === color) continue;
			const vehicle = `${car ?? trailer}`;
			const picture = finished.get(vehicle);
			if (picture?.color === color) {
				canvas.getContext("2d")?.putImageData(picture.image, 0, 0);
				canvas.dataset.shown = color;
				continue;
			}
			waiting = requestAnimationFrame(() => {
				if (!canvas.isConnected) return;
				finished.set(vehicle, { color, image: draw(canvas.dataset, color) });
				show(name);
			});
			return;
		}
	};
}
