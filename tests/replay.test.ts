import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import { dark } from "../src/lights.ts";
import { Recording } from "../src/recording.ts";
import { Replay } from "../src/replay.ts";
import { dt, standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";

function substitute(t: TestContext, key: string, value: unknown) {
	const descriptor = Object.getOwnPropertyDescriptor(globalThis, key);
	Object.defineProperty(globalThis, key, { configurable: true, value });
	t.after(() => {
		if (descriptor) Object.defineProperty(globalThis, key, descriptor);
		else Reflect.deleteProperty(globalThis, key);
	});
}
test("pausing sends a silent frame, seeking and overhead use the same cursor and leave live controls untouched", (t) => {
	const nodes = new Map();
	function element(id: string) {
		if (!nodes.has(id))
			nodes.set(id, {
				focus() {},
				getAttribute: () => null,
				setAttribute() {},
				querySelectorAll: () => [],
				querySelector: () => null,
				replaceChildren() {},
			});
		return nodes.get(id);
	}
	substitute(t, "document", {
		getElementById: element,
		body: { classList: { add() {}, remove() {} } },
	});
	const run = new Recording(),
		live = new Session("straight", standard);
	for (let i = 0; i < 240; i++) {
		live.tick({ pedal: -1, turn: 0, brake: false, slow: false });
		run.capture(
			live,
			{
				yaw: 0,
				pitch: 0,
				zoom: 8.1,
				lean: false,
				walk: false,
				focus: 0,
			},
			dark(),
			dt,
			"keyboard",
		);
	}
	const pose = { ...live.pose },
		stats = run.summary;
	let exits = 0;
	const replay = new Replay(run, {
		title: "Straight",
		measured: true,
		ended: () => exits++,
	});
	const frames: { z: number; above: boolean; playing: boolean }[] = [];
	const update = () =>
		replay.update(0.125, ({ session }, above, playing) =>
			frames.push({ z: session.pose.z, above, playing }),
		);
	update();
	replay.pause();
	update();
	update();
	assert.equal(frames.length, 2);
	assert.equal(frames[0].playing, true);
	assert.deepEqual(frames[1], { ...frames[0], playing: false });
	element("seekRun").value = "1.25";
	element("seekRun").oninput();
	update();
	element("aboveView").onclick();
	update();
	assert.deepEqual(frames[3], { ...frames[2], above: true });
	assert.notEqual(frames[2].z, frames[1].z);
	assert.equal(element("runTime").textContent, "0:01.2");
	element("runPlay").onclick();
	update();
	assert.equal(frames[4].playing, true);
	assert.ok(frames[4].z > frames[3].z);
	replay.close();
	assert.equal(exits, 1);
	assert.deepEqual(live.pose, pose);
	assert.deepEqual(run.summary, stats);
	assert.match(element("replay").innerHTML, /Bend.*Closest gap/s);
	const hidden = new Replay(run, {
		title: "Straight",
		measured: false,
		ended: () => {},
	});
	hidden.update(0.125, () => {});
	assert.doesNotMatch(
		element("replay").innerHTML,
		/Closest|Bend|From above|example|Drive from here/,
	);
	hidden.close();
});
test("Compare pauses, projects both paths through the camera and keeps the selected frame when branching", async (t) => {
	const { PerspectiveCamera } = await import("three");
	const camera = new PerspectiveCamera(65, 1.8, 0.1, 150);
	camera.position.set(1, 16, -3);
	camera.rotation.x = -Math.PI / 2;
	camera.updateMatrixWorld();
	const nodes = new Map();
	let points = 0;
	const stroke = {
		setTransform() {},
		clearRect() {},
		beginPath() {},
		setLineDash() {},
		stroke() {},
		closePath() {},
		fill() {},
		lineTo(x: number, y: number) {
			assert.ok(Number.isFinite(x) && Number.isFinite(y));
			points++;
		},
	};
	function element(id: string) {
		if (!nodes.has(id))
			nodes.set(id, {
				focus() {},
				getAttribute: () => null,
				setAttribute() {},
				querySelectorAll: () => [],
				querySelector: () => null,
				replaceChildren() {},
				clientWidth: 900,
				clientHeight: 500,
				getContext: () => stroke,
				open: true,
				value: "0",
			});
		return nodes.get(id);
	}
	substitute(t, "document", {
		getElementById: element,
		body: { classList: { add() {}, remove() {} } },
	});
	substitute(t, "window", { devicePixelRatio: 1.75 });
	const run = new Recording(),
		live = new Session("corner", standard);
	live.pauseAt("follow");
	live.takeOver();
	const view = {
		yaw: 0,
		pitch: 0,
		zoom: 8.1,
		lean: false,
		walk: false,
		focus: 0,
	};
	run.capture(live, view, dark(), 0);
	for (let i = 0; i < 240; i++) {
		live.tick({ pedal: -1, turn: 0, brake: false, slow: false });
		run.capture(live, view, dark(), dt, "keyboard");
	}
	const marker = run.events.find((e) => e.kind === "divergence");
	assert.ok(marker);
	let fork: ReturnType<Recording["branch"]> | undefined;
	const replay = new Replay(run, {
		title: "Reverse left",
		measured: true,
		ended: () => assert.fail("Exited instead of branching"),
		resume: (branch) => {
			fork = branch;
		},
		camera,
	});
	element("compareView").onclick();
	const update = () =>
		replay.update(0.125, (_frame, above, playing) => {
			assert.equal(above, true);
			assert.equal(playing, false);
		});
	update();
	assert.ok(points > 100);
	assert.equal(element("actualBend").textContent, "26°");
	assert.equal(element("idealBend").textContent, "26°");
	assert.equal(element("turnResult").textContent, "47°");
	element("trialWheel").value = "-275";
	element("trialWheel").oninput();
	update();
	assert.notEqual(
		element("holdResult").textContent,
		element("turnResult").textContent,
	);
	element("firstDeparture").onclick();
	update();
	assert.equal(Number(element("seekRun").value), marker.time);
	element("driveHere").onclick();
	assert.ok(fork);
	assert.equal(fork.time, marker.time);
	assert.equal(fork.session.assessed, false);
	assert.equal(fork.session.steer, run.seek(marker.time).session.steer);
	assert.deepEqual(fork.session.pose, run.seek(marker.time).session.pose);
});
