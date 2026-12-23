import { keyFor } from "./actions.ts";
import { CoachCard } from "./coach-card.ts";
import { useHands } from "./control-words.ts";
import { icon } from "./icons.ts";
import { decimal, t } from "./language.ts";
import { testingLamps } from "./lights.ts";
import { drawMap } from "./map.ts";
import { attribute, el, label, picture, pressed, show } from "./page.ts";
import { clamp, rad } from "./rig.ts";
import { showLampTest } from "./rig-work.ts";
import { drawLane, drawRoadChart, drawWholeRoad } from "./road-chart.ts";
import { RoadDynamics } from "./road-dynamics.ts";
import type { Session } from "./session.ts";
import { limitSign } from "./signs.ts";
import type { Simulator } from "./simulator.ts";
import { buildStrip, updateStrip } from "./strip.ts";
import { updatePedals } from "./touch.ts";
import { closeBy } from "./words.ts";

const distance = (metres: number) =>
	metres > 950
		? `${decimal(metres / 1000, 1)} km`
		: `${Math.max(0, Math.round(metres / 10) * 10)} m`;

// Everything drawn over the driving view, updated a few times per second.
export class Hud {
	private sim: Simulator;
	private coach: CoachCard;
	private map = el<HTMLCanvasElement>("map");
	private lane = el<HTMLCanvasElement>("lane");
	private timeline = el<HTMLInputElement>("timeline");
	// Exercises finished so far. The key hints leave once they are not needed.
	drives = 0;

	constructor(sim: Simulator) {
		this.sim = sim;
		this.coach = new CoachCard(sim);
		buildStrip();
	}
	update(leaning: boolean, focus: number) {
		const { sim } = this;
		const { session: s, exam, inspection, place } = sim;
		const solo = s.assessed;
		const outside = place === "outside";
		const inSeat = !s.rigWork && !outside && !leaning;
		const working = !s.outcome && !s.rigWork && !s.inspecting && !outside;
		// In Solo the coach only speaks up for the tasks around the coupling.
		const guided = working && (!solo || s.brakeTest || s.nearHitch);
		const training = guided && !solo && !s.brakeTest;

		label("exercise", sim.title);
		pressed("guided", !solo);
		pressed("solo", solo);
		// The exam is always Solo. Its switch shows how far it has come.
		show("guided", !exam.run);
		const mode = exam.run ? exam.run.progress : "Solo";
		label("solo", mode);
		// A phone has no room for the switch, only for what it says.
		show("alone", solo);
		label("alone", mode);
		pressed("sound", sim.options.sound);
		picture("sound", String(sim.options.sound), () => sound(sim.options.sound));
		for (const [id, side] of [
			["leftMirror", -1],
			["rightMirror", 1],
		] as const) {
			show(id, inSeat);
			pressed(id, focus === side);
		}
		show("inspection", s.inspecting && !inspection.complete);
		show("tasks", s.rigWork && !s.outcome);
		if (testingLamps(s)) showLampTest();
		show("spotter", working && !s.spotterRequested && !s.watching);
		show("result", !!s.outcome);
		show("strip", !sim.watching && !s.rigWork && !s.inspecting);
		attribute("stage", "data-place", s.road ? "road" : "yard");
		updateStrip(sim, leaning, this.drives);

		// Fingers steer with the bar, so it stays when the coach is silent.
		const { hands } = sim.input;
		const touch = hands === "touch";
		// Whoever only watches has nothing to press.
		useHands(sim.watching ? "wheel" : hands);
		show("pedals", working && !sim.watching);
		const steering = touch && !sim.watching;
		const asked = solo && !s.road && sim.options.soloGauge && !exam.run;
		const gauge = working && (steering || asked);
		show("guide", guided || gauge);
		attribute("guide", "data-silent", String(!guided));
		show("gauge", gauge || (working && !s.road));
		attribute("gauge", "data-guided", String(training));
		if (touch) updatePedals(sim);
		if (guided) this.coach.update(training);
		else if (working) this.coach.steer(null);
		show("chart", training);
		if (training) this.chart(s);
		// The dials show the speed as well. It only counts where there is a limit,
		// other traffic or a brake to test.
		const quick = !!s.road || s.course === "drive" || s.brakeTest;
		show("projection", quick && inSeat && !s.inspecting && !s.outcome);
		this.project(s);
		this.demonstrate(s, outside);
		show("frameRate", sim.options.frameRate);
		if (sim.options.frameRate) this.rate();
	}

	private chart(s: Session) {
		const { map } = this;
		const enlarged = this.sim.mapOpen;
		attribute("chart", "aria-expanded", String(enlarged));
		// One picture dot per screen dot, at any size of the map.
		const width = Math.round(map.clientWidth * window.devicePixelRatio),
			height = Math.round(map.clientHeight * window.devicePixelRatio);
		if (width && (map.width !== width || map.height !== height)) {
			map.width = width;
			map.height = height;
		}
		const { road } = s;
		show("cup", !!road);
		if (road) {
			(enlarged ? drawWholeRoad : drawRoadChart)(map, s);
			label("cupLevel", t`${Math.round(100 * road.cup.level)}%`);
			attribute(
				"cup",
				"title",
				t("Coffee left in the cup. Smooth driving keeps it there."),
			);
			show("mapInfo", true);
			label(
				"mapInfo",
				road.target
					? t`${t(s.course === "motorway" ? "Exit and lay-by" : "Lay-by")} in ${distance(road.remaining)}`
					: t`${distance(road.travelled)} driven`,
			);
			return;
		}
		drawMap(map, s);
		const reading = this.reading(s);
		show("mapInfo", !!reading);
		label("mapInfo", reading);
	}
	// The one number that matters most in this exercise.
	private reading(s: Session) {
		if (s.challenge) return t`Axle to target ${decimal(s.result.gap, 1)} m`;
		if (s.course === "corner" && s.result.clear)
			return t`Kerb gap ${decimal(s.result.gap, 2)} m`;
		if (!s.attached) {
			const { back } = s.dock;
			const gap = back < 0.55 ? closeBy(back) : `${decimal(back, 1)} m`;
			return t`Hitch ${gap} behind you`;
		}
		// Driving forward through town, the trailer follows by itself.
		if (s.course === "drive") return "";
		const bend = Math.round(s.bend / rad);
		if (!bend) return t("Bend 0°");
		return t`Bend ${Math.abs(bend)}° ${bend > 0 ? "left" : "right"}`;
	}

	// Shown in the windscreen, like the head-up display of a modern car.
	private project(s: Session) {
		const kmh = Math.abs(s.speed * 3.6);
		label("speed", decimal(kmh, kmh < 9.95 && !s.road ? 1 : 0));
		const { road, dynamics } = s;
		show("limit", !!road && !s.assessed);
		// In the lay-by there is no lane to keep to.
		const inLane = !!road && Math.abs(road.laneOffset) < road.section.lane;
		show("lane", inLane && !s.assessed);
		const cruise =
			dynamics instanceof RoadDynamics && dynamics.cruise !== undefined;
		label("unit", cruise ? "km/h held" : `km/h · ${s.gear}`);
		attribute(
			"projection",
			"data-fast",
			String(!!road && !s.assessed && kmh > road.limit + 3),
		);
		if (!road) return;
		const { limit } = road;
		picture("limit", String(limit), () => limitSign(limit));
		attribute("limit", "aria-label", t`Limit ${limit} km/h`);
		if (inLane && !s.assessed) drawLane(this.lane, s);
	}

	private demonstrate(s: Session, outside: boolean) {
		const { pilot } = this.sim;
		const yard = s.canDemo && s.watching && !outside;
		show("demo", yard || (!!pilot && !s.outcome));
		for (const id of ["playback", "timeline"]) show(id, yard);
		show("moments", yard && s.course !== "couple"); // a single curve
		label("demoNote", pilot ? "The instructor is driving." : "Example");
		label("take", s.exampleDone ? "Now you drive" : "Take the wheel");
		show("demoKeys", yard);
		if (!yard) return;
		this.showKeys(s);
		this.timeline.max = String(s.end);
		this.timeline.value = String(Math.round(s.playhead));
		for (const button of el("moments").querySelectorAll("button")) {
			const moment = button.dataset.moment as "turnIn" | "follow" | "align";
			const at = s.route[moment];
			button.hidden = !at;
			button.setAttribute(
				"aria-pressed",
				String(Math.abs(at - Math.abs(s.distance)) < 0.021),
			);
		}
		picture(
			"playback",
			String(s.playing),
			() => `<i>${icon(s.playing ? "pause" : "play")}</i>`,
		);
	}
	// The keys that would drive this example, lit while they are needed.
	private showKeys(s: Session) {
		const { path } = s.route;
		const steer = (i: number) => path[clamp(i, 0, path.length - 1)].steer;
		const here = Math.round(s.playhead);
		const turning = s.playing ? steer(here + 4) - steer(here - 4) : 0;
		for (const [id, name, needed] of [
			["demoLeft", "steerLeft", turning < -steady],
			["demoRight", "steerRight", turning > steady],
			["demoGo", s.travelDirection < 0 ? "reverse" : "forward", s.playing],
		] as const) {
			label(id, keyFor(name));
			attribute(id, "data-lit", String(needed));
		}
	}
	private rate() {
		const { fps, scale, quality, calls, triangles } = this.sim.render.stats;
		label(
			"frameRate",
			t`${fps} FPS · ${quality} · ${decimal(scale, 2)}× · ${calls} calls · ${Math.round(triangles / 1000)}k triangles`,
		);
	}
}
const steady = 0.1 * rad; // no hand moves for less
const sound = (on: boolean) => `<i>${icon(on ? "volume" : "mute")}</i>`;
