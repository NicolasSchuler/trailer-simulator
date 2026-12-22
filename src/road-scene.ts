import * as T from "three";
import { Masonry, Reach } from "./masonry.ts";
import { asphalt } from "./materials.ts";
import { glass, lampCover } from "./panes.ts";
import { pictureStack, stonework } from "./picture-stack.ts";
import { drawBridges, drawSupports } from "./road-bridges.ts";
import { RoadCars } from "./road-cars.ts";
import type { RoadDrive } from "./road-drive.ts";
import { drawLand } from "./road-fields.ts";
import {
	drawBarrier,
	drawPosts,
	drawRails,
	Windsocks,
} from "./road-furniture.ts";
import { drawHouse } from "./road-houses.ts";
import { roadsNear } from "./road-land.ts";
import { drawBales, drawPowerLine, Turbines } from "./road-landmarks.ts";
import { planRoad } from "./road-layout.ts";
import { Plants } from "./road-plants.ts";
import { drawSigns, Signs } from "./road-signs.ts";
import { drawRoads } from "./road-surface.ts";
import { buildTerrain } from "./road-terrain.ts";
import {
	drawFence,
	drawLamps,
	drawShelter,
	drawStreets,
} from "./road-village.ts";
import { retireModel } from "./shapes.ts";

// Everything one sees on the open road. It is built when the first drive there
// begins.
const square = 480; // metres of the map that share one mesh

// Distance at which the haze leaves a twentieth of the contrast.
function sightIn(world: T.Object3D | null) {
	const fog = world instanceof T.Scene && world.fog;
	return fog instanceof T.FogExp2 ? 2.08 / fog.density : Infinity;
}

export function createRoadScene() {
	const group = new T.Group();
	group.name = "Open road";
	const terrain = buildTerrain();
	const { height } = terrain;
	const layout = planRoad(height);
	const { village } = layout;
	const pictures = pictureStack();
	const paint = drawRoads(group);
	const fields = drawLand(group, terrain, pictures);

	const solid = stonework(pictures);
	const stone = new Masonry(solid, square),
		tall = new Masonry(solid, 1440), // stands out against the clouds
		small = new Masonry(solid, 160), // things as slim as a post or a fence
		trim = new Masonry(solid, 120),
		panes = new Masonry(glass(), square),
		light = new Masonry(lampCover(), square),
		lanes = new Masonry(asphalt({ worn: 0.75 }), square),
		zinc = new Masonry(
			new T.MeshStandardMaterial({
				name: "Guard rails",
				vertexColors: true,
				metalness: 0.5,
				roughness: 0.48,
				color: "#b3babc",
				side: T.DoubleSide,
			}),
			240,
		);
	const signs = new Signs(layout.signs.flatMap(({ faces }) => faces));
	drawSigns(signs, small, layout);
	drawPosts(small, layout);
	drawRails(zinc, layout);
	drawBarrier(stone, layout);
	const socks = new Windsocks(group, stone, layout);
	const tools = { stone, trim, panes, signs };
	for (const house of village.houses)
		drawHouse(tools, house, roadsNear(house.x, house.z).length > 0);
	drawStreets(stone, lanes, village, height);
	for (const fence of village.fences) drawFence(small, fence);
	drawLamps(stone, light, group, village.lamps);
	drawShelter(stone, village.shelter);
	drawBridges(stone, height);
	drawSupports(stone, layout.supports);
	const turbines = new Turbines(group, tall, layout.turbines);
	const wires = drawPowerLine(group, tall, layout.pylons);
	tall.draw(group, { shadows: true });
	drawBales(small, layout);
	const plants = new Plants(group, layout);
	const reach = new Reach([
		...paint,
		...fields,
		...plants.distant,
		...signs.draw(group),
		...stone.draw(group, { shadows: true }),
		...small.draw(group, { shadows: true, reach: 420 }),
		...trim.draw(group, { reach: 240 }),
		...zinc.draw(group, { shadows: true, reach: 620 }),
		...panes.draw(group, { reach: 900 }),
		...light.draw(group),
		...lanes.draw(group),
	]);
	const cars = new RoadCars(group, village.parked);
	let time = 0;
	return {
		group,
		update(road: RoadDrive, eye: T.Vector3, seconds: number) {
			time += seconds;
			socks.blow(time);
			turbines.turn(time);
			const sight = sightIn(group.parent);
			reach.update(eye, sight);
			plants.update(eye);
			cars.update(road, eye, sight, time);
		},
		dispose() {
			group.removeFromParent();
			retireModel(new T.Scene(), [group]);
			wires.geometry.dispose();
			wires.material.dispose();
			pictures.dispose();
			cars.dispose();
		},
	};
}
