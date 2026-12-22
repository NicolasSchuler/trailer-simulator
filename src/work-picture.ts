import { stopFor } from "./checks.ts";
import { t } from "./language.ts";
import { testedLamp, testingLamps } from "./lights.ts";
import { el } from "./page.ts";
import { names, placeNames } from "./part-names.ts";
import { type Procedure, partOf } from "./procedure.ts";
import type { View } from "./render.ts";
import type { Simulator } from "./simulator.ts";
import {
	type Area,
	type Mark,
	type Ring,
	type Subject,
	subjectOf,
} from "./work-view.ts";

// The picture while the learner works outside the car: where they stand, and
// the rings and names that belong to the panel beside it.

// The stop that a fault belongs to, or else the present one.
const stopOf = ({ about, current }: Simulator["inspection"]) =>
	about ? stopFor(about) : current;
// Where to stand for what the panel says now. Nothing means the driver's seat.
export function workplace(sim: Simulator): Subject | undefined {
	const { session: s, inspection } = sim;
	if (!s.inspecting) {
		const [next] = s.procedure.available;
		// In Solo a new view would tell which part comes next.
		const secret = s.assessed && !testingLamps(s);
		return !next || secret ? "hitch" : subjectOf(partOf[next]);
	}
	// And here it would tell what has been overlooked.
	if (s.assessed && inspection.verdict === "missed")
		return inspection.current?.from;
	const stop = stopOf(inspection);
	return (inspection.about && stop?.near) || stop?.from;
}
export function goToWork(sim: Simulator) {
	const subject = workplace(sim);
	sim.sit();
	if (subject) sim.lookAt(subject);
}

// Everything at the hitch that belongs to a task, each part once.
const hitchParts = ({ stages }: Procedure): Mark[] => {
	const parts = new Set(stages.flat().map((task) => partOf[task]));
	return [...parts].flatMap((part) =>
		part !== "lamps" && subjectOf(part) === "hitch" ? [part] : [],
	);
};
// The part of the next task, or the lamps that are lit at this moment.
function nextMarks({ procedure }: Simulator["session"]): readonly Mark[] {
	const [next] = procedure.available;
	const part = next && partOf[next];
	if (part === "lamps") return testedLamp(performance.now()).marks;
	return part ? [part] : [];
}
// What the picture has to show of all this. Rings and names are for Guided.
export function workView(sim: Simulator): Partial<View> {
	const { session: s, inspection, place } = sim;
	const subject = place === "outside" ? sim.subject : undefined;
	const view: Partial<View> = {
		subject,
		faults: s.inspecting ? inspection.open : undefined,
	};
	if (!subject || s.assessed) return view;
	if (s.rigWork) {
		view.marks = nextMarks(s);
		view.names = subject === "hitch" ? hitchParts(s.procedure) : view.marks;
	} else if (s.inspecting) {
		const { about } = inspection;
		const stop = stopOf(inspection);
		view.marks = about ? [about] : [];
		// Everybody knows a tyre and a door. From far away names only distract.
		view.names = subject === "rig" ? [] : (stop?.parts ?? stop?.wrong);
	}
	return view;
}

// What lies over the picture now, measured from the corner of the view.
const panels = ["tasks", "inspection"];
export const covers = [...panels, "toast"];
function covering(ids: readonly string[]): Area[] {
	const stage = el("world").getBoundingClientRect();
	const open = ids.map((id) => el(id)).filter((panel) => panel.offsetParent);
	return open.map((panel) => {
		const { left, top, width, height } = panel.getBoundingClientRect();
		return { x: left - stage.left, y: top - stage.top, width, height };
	});
}
// The rig moves out of the way of a panel, but not for a short message.
export const openPanel = (): Area | undefined => covering(panels)[0];

// Rings and names lie over the picture and below the panels. Each one arrives
// once and then stands still.
export function createMarks() {
	const layer = document.createElement("div");
	layer.id = "marks";
	layer.ariaHidden = "true";
	el("world").after(layer);
	const make = (name: string, text = "") => {
		const element = document.createElement("span");
		element.className = name;
		element.textContent = text;
		layer.append(element);
		return element;
	};
	const rings = new Map<Mark, HTMLElement>();
	const labels = new Map<Mark, { line: HTMLElement; name: HTMLElement }>();
	let spots = new Map<Mark, number>();
	const px = (value: number) => `${value.toFixed(1)}px`;

	return (ringed: readonly Ring[], named: readonly Ring[]) => {
		for (const [mark, ring] of rings)
			if (!ringed.some((part) => part.mark === mark)) {
				ring.remove();
				rings.delete(mark);
			}
		for (const { mark, x, y, radius } of ringed) {
			const ring = rings.get(mark) ?? make("ring");
			rings.set(mark, ring);
			ring.style.left = px(x);
			ring.style.top = px(y);
			ring.style.width = px(2 * radius);
		}
		for (const [mark, { line, name }] of labels)
			if (!named.some((part) => part.mark === mark)) {
				line.remove();
				name.remove();
				labels.delete(mark);
			}
		const parts = named.flatMap((part) => {
			const text = names[part.mark];
			if (!text) return [];
			const label = labels.get(part.mark) ?? {
				line: make("pointer"),
				name: make("name", t(text)),
			};
			labels.set(part.mark, label);
			const { offsetWidth: width, offsetHeight: height } = label.name;
			return { ...part, width, height, ringed: rings.has(part.mark) };
		});
		if (!parts.length) return;
		const placed = placeNames(
			parts,
			{ width: layer.clientWidth, height: layer.clientHeight },
			covering(covers),
			spots,
		);
		spots = new Map(placed.map(({ mark, spot }) => [mark, spot]));
		for (const [mark, { line, name }] of labels) {
			const label = placed.find((one) => one.mark === mark);
			// Nothing else than "hidden", or it would shine through behind a window.
			line.style.visibility = name.style.visibility = label ? "" : "hidden";
			name.dataset.ringed = line.dataset.ringed = String(rings.has(mark));
			if (!label) continue;
			name.style.left = px(label.x);
			name.style.top = px(label.y);
			line.style.left = px(label.line.x);
			line.style.top = px(label.line.y);
			line.style.width = px(label.line.length);
			line.style.rotate = `${label.line.angle.toFixed(3)}rad`;
		}
	};
}
