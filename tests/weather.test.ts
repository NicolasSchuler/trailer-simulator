import assert from "node:assert/strict";
import test from "node:test";
import * as T from "three";
import { cars } from "../src/cars.ts";
import { dark } from "../src/lights.ts";
import { wetness } from "../src/materials.ts";
import { standard } from "../src/rig.ts";
import { eyePoint } from "../src/view-setup.ts";
import { Conditions, wiperProgress } from "../src/weather.ts";

const eye = eyePoint(cars.estate, false);
function fixture() {
	const scene = new T.Scene();
	return { scene, conditions: new Conditions(scene) };
}
const haze = (scene: T.Scene) => {
	assert.ok(scene.fog instanceof T.FogExp2);
	return scene.fog.density;
};

test("Switching through rain and fog restores dry surfaces, sky and daylight", () => {
	const { scene, conditions } = fixture();
	const { sun, ambient, dome } = conditions.sky;
	const state = () => ({
		sun: [sun.intensity, sun.color.getHex()],
		ambient: [ambient.intensity, ambient.groundColor.getHex()],
		clouds: dome.material.uniforms.cover.value,
		horizon: dome.material.uniforms.horizon.value.getHex(),
		haze: haze(scene),
		wet: wetness.value,
	});
	const clear = state();
	assert.equal(clear.wet, 0);
	conditions.set("overcast");
	const overcast = state();
	assert.ok(overcast.sun[0] < clear.sun[0] / 2);
	assert.ok(overcast.ambient[0] > clear.ambient[0]);
	assert.ok(overcast.clouds > clear.clouds);
	assert.equal(overcast.wet, 0);
	conditions.set("rain");
	const rain = state();
	assert.equal(rain.wet, 1);
	assert.ok(rain.haze > overcast.haze);
	conditions.set("fog");
	const fog = state();
	assert.equal(fog.wet, 0);
	assert.ok(fog.haze > 3 * rain.haze);
	conditions.set("clear");
	assert.deepEqual(state(), clear);
});

test("land fades into the colour of the horizon, and open country has clearer air", () => {
	const { scene, conditions } = fixture();
	for (const weather of [
		"clear",
		"overcast",
		"rain",
		"fog",
		"night",
	] as const) {
		conditions.set(weather);
		assert.ok(scene.fog);
		assert.equal(
			scene.fog.color.getHex(),
			conditions.sky.dome.material.uniforms.horizon.value.getHex(),
		);
	}
	conditions.set("clear");
	const street = haze(scene);
	conditions.enter(undefined, 0, 2);
	assert.equal(haze(scene), street / 2);
	conditions.set("rain");
	conditions.set("clear");
	assert.equal(haze(scene), street / 2);
});

test("night beams follow the car, and changing roads resets grade, sky and shadow camera", () => {
	const { scene, conditions } = fixture();
	const { sky } = conditions;
	const streets = new T.Group(),
		pole = new T.Group();
	pole.name = "Street lamp";
	pole.position.set(1, 7, 0);
	streets.add(pole);
	scene.add(streets);
	conditions.set("night");
	conditions.enter(streets, 5);
	sky.follow(new T.Vector3(170, 0, 0));
	assert.ok(sky.dome.rotation.x < 0);
	assert.ok(sky.sun.target.position.distanceTo(new T.Vector3(170, 0, 0)) < 0.1);
	assert.ok(Math.abs(pole.getWorldPosition(new T.Vector3()).z + 0.35) < 1e-8);
	const beam = scene.getObjectByName("Left dipped beam");
	assert.ok(beam instanceof T.SpotLight);
	const car = new T.Group(),
		trailer = new T.Group();
	car.position.set(170, 0, 0);
	car.rotation.y = Math.PI / 2;
	const rig = {
		bonnet: car,
		boxTrailer: trailer,
		beams: [new T.Vector3(-0.8, 0.7, -3.3), new T.Vector3(0.8, 0.7, -3.3)],
	};
	const lamps = dark();
	conditions.lighting.update(lamps, rig, standard, true);
	assert.equal(beam.intensity, 0);
	lamps.beam = true;
	conditions.lighting.update(lamps, rig, standard, true);
	assert.ok(beam.intensity > 0 && beam.map);
	assert.ok(beam.target.position.x < beam.position.x - 20);
	conditions.set("clear");
	conditions.enter(streets, 0);
	sky.follow(new T.Vector3());
	assert.ok(sky.dome.rotation.x === 0);
	assert.equal(sky.sun.target.position.length(), 0);
	assert.equal(conditions.lighting.active, false);
	assert.equal(pole.getWorldPosition(new T.Vector3()).z, 0);
});

test("shadows follow the car in whole texels, also far away from the origin", () => {
	const { sky } = fixture().conditions;
	const { sun } = sky;
	const texel = (2 * sun.shadow.camera.right) / sun.shadow.mapSize.x;
	const offset = (focus: T.Vector3) => {
		sky.follow(focus);
		const ray = sun.position.clone().sub(sun.target.position);
		// The car never leaves the middle of the box.
		assert.ok(sun.target.position.distanceTo(focus) < 2 * texel);
		return { ray, centre: sun.target.position.clone() };
	};
	for (const focus of [
		new T.Vector3(3, 0, -7),
		new T.Vector3(1400, 38, -400),
		new T.Vector3(2100, 12, 1800),
	]) {
		const a = offset(focus);
		const b = offset(focus.clone().add(new T.Vector3(0.7, 0.02, -1.3)));
		assert.ok(a.ray.distanceTo(b.ray) < 1e-6);
		// Any two centres differ by a whole number of texels across the map.
		const across = new T.Vector3(0, 1, 0).cross(a.ray).normalize();
		const steps = b.centre.clone().sub(a.centre).dot(across) / texel;
		assert.ok(Math.abs(steps - Math.round(steps)) < 1e-4, String(steps));
	}
});

test("rain on the two side windows is visible to the driver, without contaminating reflected views", () => {
	const { conditions } = fixture();
	const bonnet = new T.Group(),
		driver = new T.PerspectiveCamera(),
		mirror = new T.PerspectiveCamera();
	conditions.mountWindshield(bonnet, eye, 2.73);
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
	conditions.mountWindshield(bonnet, eye, 2.73);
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
	conditions.mountWindshield(bonnet, eye, 2.73);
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
		conditions.mountWindshield(bonnet, eye, 2.73);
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
