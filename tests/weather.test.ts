import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { dark } from "../src/lights.ts";
import { standard } from "../src/rig.ts";
import { Conditions, wiperProgress } from "../src/weather.ts";

function fixture() {
	const scene = new T.Scene();
	const day = new T.FogExp2(0xd5e5ee, 0.0105);
	scene.fog = day;
	const road = new T.Mesh(new T.ShapeGeometry(), new T.MeshStandardMaterial());
	road.name = "asphalt";
	const sky = new T.Mesh(new T.SphereGeometry(), new T.ShaderMaterial());
	const sun = new T.DirectionalLight(0xffeed3, 2.38);
	const ambient = new T.HemisphereLight(0xe1f0ff, 0xd1bb93, 1.68);
	scene.add(sun, ambient, road, sky);
	return {
		scene,
		road,
		sky,
		sun,
		ambient,
		day,
		conditions: new Conditions(scene),
	};
}

test("Switching through rain and fog restores dry surfaces, sky and daylight", () => {
	const { scene, road, sky, sun, ambient, day, conditions } = fixture();
	const oldSky = sky.material;
	const dry = road.material;
	conditions.set("overcast");
	assert.notEqual(sky.material, oldSky);
	assert.ok(sun.intensity < 2.38);
	assert.equal(road.material, dry);
	conditions.set("rain");
	assert.ok(road.material.roughnessMap);
	const rain = scene.fog;
	assert.ok(rain instanceof T.FogExp2);
	conditions.set("fog");
	assert.equal(road.material, dry);
	assert.ok(scene.fog instanceof T.FogExp2 && scene.fog.density > rain.density);
	conditions.set("clear");
	assert.equal(scene.fog, day);
	assert.equal(sky.material, oldSky);
	assert.equal(sun.intensity, 2.38);
	assert.equal(ambient.intensity, 1.68);
	assert.equal(sun.color.getHex(), 0xffeed3);
	assert.equal(ambient.groundColor.getHex(), 0xd1bb93);
});

test("night beams follow the car, and changing roads resets grade, sky and shadow camera", () => {
	const { scene, sky, sun, conditions } = fixture();
	const streets = new T.Group(),
		pole = new T.Group();
	pole.name = "Street lamp";
	pole.position.set(1, 7, 0);
	streets.add(pole);
	scene.add(streets);
	conditions.set("night");
	conditions.location(170, 5, streets);
	assert.equal(sky.position.x, 170);
	assert.equal(sun.target.position.x, 170);
	assert.ok(Math.abs(pole.getWorldPosition(new T.Vector3()).z + 0.35) < 1e-8);
	const beam = scene.getObjectByName("Left dipped beam");
	assert.ok(beam instanceof T.SpotLight);
	const car = new T.Group(),
		trailer = new T.Group();
	car.position.set(170, 0, 0);
	car.rotation.y = Math.PI / 2;
	const lamps = dark();
	conditions.lighting.update(lamps, car, trailer, standard, true);
	assert.equal(beam.intensity, 0);
	lamps.beam = true;
	conditions.lighting.update(lamps, car, trailer, standard, true);
	assert.ok(beam.intensity > 0 && beam.map);
	assert.ok(
		beam.target.position.x < beam.position.x - 20 &&
			beam.target.position.y < beam.position.y,
	);
	conditions.set("clear");
	conditions.location(0, 0, streets);
	assert.equal(sky.position.x, 0);
	assert.equal(sun.target.position.x, 0);
	assert.equal(conditions.lighting.active, false);
	assert.equal(pole.getWorldPosition(new T.Vector3()).z, 0);
});

test("rain on the two side windows is visible to the driver, without contaminating reflected views", () => {
	const { conditions } = fixture();
	const bonnet = new T.Group(),
		driver = new T.PerspectiveCamera(),
		mirror = new T.PerspectiveCamera();
	conditions.mountWindshield(bonnet, 2.73);
	const sides = bonnet.getObjectByName("Side window rain");
	assert.ok(sides);
	conditions.set("rain");
	conditions.tick(driver, 31, true, 0.2, 0.27);
	assert.ok(sides.visible && sides.children.length === 2);
	for (const pane of sides.children) {
		assert.ok(
			pane instanceof T.Mesh && pane.material instanceof T.ShaderMaterial,
		);
		assert.equal(pane.material.uniforms.time.value, 31);
		assert.ok(
			driver.layers.test(pane.layers) && !mirror.layers.test(pane.layers),
		);
	}
	conditions.tick(driver, 32, false);
	assert.equal(sides.visible, false);
});

test("Only the driver sees the wipers and the window stays fixed during a head turn", () => {
	const { scene, conditions } = fixture();
	const driver = new T.PerspectiveCamera();
	const mirror = new T.PerspectiveCamera();
	const bonnet = new T.Group();
	scene.add(bonnet);
	conditions.mountWindshield(bonnet, 2.73);
	const windshield = bonnet.children.find(
		(o) => o instanceof T.Mesh && o.geometry instanceof T.PlaneGeometry,
	);
	assert.ok(windshield);
	conditions.set("rain");
	conditions.tick(driver, 0.3, true);
	const position = windshield.getWorldPosition(new T.Vector3());
	assert.ok(windshield.visible && driver.layers.test(windshield.layers));
	assert.ok(!mirror.layers.test(windshield.layers));
	const yaw = 0.74;
	driver.rotation.set(-0.1, -yaw, 0, "YXZ");
	driver.position.set(0.103 * Math.sin(yaw), 0, 0.076 * (1 - Math.cos(yaw)));
	conditions.tick(driver, 0.6, true);
	assert.ok(
		position.distanceTo(windshield.getWorldPosition(new T.Vector3())) < 1e-8,
	);
	bonnet.position.set(1, 0.01, 3);
	bonnet.rotation.set(-0.02, -0.5, 0.01);
	conditions.tick(driver, 0.8, true);
	assert.ok(
		bonnet
			.localToWorld(position)
			.distanceTo(windshield.getWorldPosition(new T.Vector3())) < 1e-8,
	);
	conditions.tick(driver, 1, false);
	assert.equal(windshield.visible, false);
	conditions.tick(driver, 1.1, true);
	conditions.set("clear");
	assert.equal(driver.layers.mask, mirror.layers.mask);
	assert.equal(windshield.visible, false);
});

test("the wiper sweep for audio turns, parks and restarts with the glass", () => {
	assert.equal(wiperProgress(0), 0);
	assert.equal(wiperProgress(0.675), 0.5);
	assert.equal(wiperProgress(1.35), 1);
	assert.equal(wiperProgress(2.85), 1);
	assert.equal(wiperProgress(2.86), 0);
});

test("manual switch finishes a moving stroke, parks and accumulates water until a fresh wipe", () => {
	const { conditions } = fixture();
	const bonnet = new T.Group();
	conditions.mountWindshield(bonnet, 2.73);
	const pane = bonnet.children[0];
	assert.ok(
		pane instanceof T.Mesh && pane.material instanceof T.ShaderMaterial,
	);
	const glass = pane.material.uniforms;
	const camera = new T.PerspectiveCamera();
	conditions.set("rain");
	conditions.wipers = "off";
	conditions.tick(camera, 0, true);
	assert.equal(conditions.wiperPhase, 1);
	const first = glass.elapsed.value;
	conditions.tick(camera, 8, true);
	assert.ok(glass.elapsed.value > first && glass.elapsed.value >= 8);
	conditions.wipers = "intermittent";
	conditions.tick(camera, 8.1, true);
	assert.equal(conditions.wiperPhase, 0);
	assert.equal(glass.elapsed.value, 0);
	assert.ok(glass.previous.value >= 8);
	conditions.tick(camera, 8.775, true);
	assert.ok(Math.abs(conditions.wiperPhase - 0.5) < 1e-10);
	conditions.wipers = "off";
	conditions.tick(camera, 9.1, true);
	assert.ok(conditions.wiperPhase > 0.5 && conditions.wiperPhase < 1);
	conditions.tick(camera, 9.5, true);
	assert.equal(conditions.wiperPhase, 1);
	conditions.tick(camera, 12, true);
	assert.equal(conditions.wiperPhase, 1);
	assert.ok(glass.elapsed.value > 3);
	conditions.set("clear");
	assert.equal(conditions.wiperPhase, 1);
});

test("continuous wiping shortens the parked interval and replay restores glass and blade timing", () => {
	for (const mode of ["intermittent", "continuous"] as const) {
		const { conditions } = fixture();
		const bonnet = new T.Group();
		conditions.mountWindshield(bonnet, 2.73);
		const pane = bonnet.children[0];
		assert.ok(
			pane instanceof T.Mesh && pane.material instanceof T.ShaderMaterial,
		);
		const glass = pane.material.uniforms;
		const camera = new T.PerspectiveCamera();
		conditions.wipers = mode;
		conditions.set("rain");
		conditions.tick(camera, 0, true);
		conditions.tick(camera, 1.4, true);
		assert.equal(conditions.wiperPhase, 1);
		conditions.tick(camera, 1.8, false);
		assert.equal(conditions.wiperPhase === 1, mode === "intermittent");
		conditions.tick(camera, 6, true, 0.3);
		assert.equal(conditions.wiperPhase, 0.3);
		assert.equal(glass.elapsed.value, 1.35 * 0.3);
		conditions.tick(camera, 12, true, 1, 7.23);
		assert.equal(conditions.wiperPhase, 1);
		assert.equal(glass.elapsed.value, 7.23);
		// Seek to the same part of a swipe twice after a different stroke.
		for (const t of [0.35, 18, 0.35]) {
			const previous = t === 18 ? 2.86 : 7.23;
			conditions.tick(camera, t, true, 0.2, 0.27, previous);
			assert.equal(glass.time.value, t);
			assert.equal(glass.previous.value, previous);
		}
		conditions.tick(camera, 1.81, true);
		assert.ok(
			Math.abs(glass.elapsed.value - (mode === "continuous" ? 0.35 : 1.81)) <
				1e-8,
		);
	}
});
