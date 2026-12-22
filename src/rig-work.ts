import { checks, type Inspection } from "./checks.ts";
import { walkingWords } from "./control-words.ts";
import { faults } from "./faults.ts";
import { t } from "./language.ts";
import { testedLamp, testingLamps } from "./lights.ts";
import { attribute, el, label, show } from "./page.ts";
import type { Task } from "./procedure.ts";
import type { Session } from "./session.ts";
import type { Simulator } from "./simulator.ts";
import { fiveLs, lessons, reasonFor } from "./teaching.ts";
import { say } from "./toast.ts";
import {
	covers,
	createMarks,
	goToWork,
	openPanel,
	workplace,
} from "./work-picture.ts";

// The panels for everything done outside the car: the walk around before a
// drive, and the tasks at the coupling. work-picture.ts shows the rig to it.

// A picture does not look as if one could walk through it. So say it once in
// each round, as soon as nothing else is being said. A new start has not said
// its own message yet, and that one goes first.
let told: Session | undefined;
function sayHowToWalk(sim: Simulator) {
	const { session } = sim;
	queueMicrotask(() => {
		if (sim.session !== session || told === session) return;
		if (!el("toast").hidden) return;
		told = session;
		say(walkingWords(sim.input.hands));
	});
}
// Whoever has walked too far is back where the panel wants them.
export function goBack(sim: Simulator) {
	goToWork(sim);
	if (sim.place === "outside") say(walkingWords(sim.input.hands));
}

// ------------------------------------------------------ The walk around ---

const promise = "At least one thing on this rig is wrong.";
const goOnLooking = "There may be more, so keep looking.";

// What the panel says at a stop. Solo gives no hints, but it does explain what
// has been found.
export function wordsFor(
	{ step, current, verdict, about }: Inspection,
	solo: boolean,
) {
	if (!current) return "";
	const fault = about && faults[about];
	if (fault && verdict === "found") return `${t(fault.found)} ${t(fault.why)}`;
	if (fault && verdict === "mended")
		return step === checks.length - 1
			? t(fault.mended)
			: `${t(fault.mended)} ${t(goOnLooking)}`;
	if (fault && verdict === "missed")
		return t(solo ? "Look again. Something is wrong here." : fault.again);
	if (verdict === "alarm")
		return solo
			? t("Nothing is wrong here.")
			: `${t("Nothing is wrong here.")} ${t(current.good)}`;
	if (step) return t(solo ? "Is anything wrong here?" : current.detail);
	return `${t(promise)} ${t(solo ? "Is it here?" : current.detail)}`;
}

// Walk to the next stop and say what to look at.
export function showCheck(sim: Simulator) {
	const { current } = sim.inspection;
	if (!current) return;
	goToWork(sim);
	describeCheck(sim);
	if (current.from) sayHowToWalk(sim);
}
function describeCheck({ inspection, session }: Simulator) {
	const { current, step, verdict, about, active, waiting } = inspection;
	if (!current) return;
	show("inspection", true);
	attribute("inspection", "data-seat", String(!current.from));
	label("inspectionTitle", current.title);
	label("inspectionStep", t`${step + 1} of ${checks.length}`);
	label("inspectionAction", wordsFor(inspection, session.assessed));
	const settled = verdict === "found" || verdict === "mended";
	// The amber button is the next step, and never one of the two answers.
	show("testLamp", !!current.lamp);
	el("testLamp").classList.toggle("action", !active && !settled);
	label("testLamp", active ? "Switch off" : "Switch on");
	show("answers", !settled);
	for (const answer of ["report", "confirm"])
		el<HTMLButtonElement>(answer).disabled = !waiting;
	show("goOn", settled);
	label(
		"goOn",
		verdict === "found" && about
			? faults[about].repair
			: step === checks.length - 1
				? "Finish"
				: "Next check",
	);
}

function switchLamp(sim: Simulator) {
	sim.inspection.active = !sim.inspection.active;
	describeCheck(sim);
}
function judge(sim: Simulator, good: boolean) {
	const { inspection } = sim;
	const { step } = inspection;
	const right = inspection.judge(good);
	if (right === undefined) return;
	if (!right) sim.session.procedureErrors++;
	if (inspection.step !== step) return moveOn(sim);
	// In Solo a new view would tell what was overlooked.
	if (right || !sim.session.assessed) goToWork(sim);
	describeCheck(sim);
}
function repairOrGoOn(sim: Simulator) {
	const { inspection } = sim;
	if (inspection.verdict === "found") {
		inspection.repair();
		goToWork(sim);
		describeCheck(sim);
	} else {
		inspection.goOn();
		moveOn(sim);
	}
}
function moveOn(sim: Simulator) {
	if (sim.inspection.complete) sim.session.outcome = "Checks reviewed";
	else showCheck(sim);
}
// The second click of a double click would answer the next question already.
function onPress(id: string, action: () => void) {
	el(id).onclick = ({ detail }) => {
		if (detail < 2) action();
	};
}
// The pressed button may be gone or switched off now. Then the focus goes to
// the next step, or else to the title. An answer that nobody has chosen must
// not light up.
function keepFocus(...ids: string[]) {
	const usable = ids
		.map((id) => el<HTMLButtonElement>(id))
		.find(({ disabled, offsetParent }) => !disabled && offsetParent);
	usable?.focus();
}

// ------------------------------------------------ Tasks at the coupling ---

// A list that does not give the order away: the first task is never at the top.
export function mixed<T>(items: readonly T[], random = Math.random) {
	const rest = [...items];
	const mix: T[] = [];
	while (rest.length) {
		const from = mix.length ? 0 : 1;
		const i = from + Math.floor(random() * (rest.length - from));
		mix.push(...rest.splice(i, 1));
	}
	return mix;
}
// Guided mixes the list anew for each attempt, so that nobody learns places
// instead of tasks. Solo has it in the order of the alphabet, as it is shown.
let list: { of?: Session["procedure"]; tasks: Task[] } = { tasks: [] };
function tasksOf({ procedure, assessed }: Session) {
	if (list.of !== procedure) {
		const tasks = procedure.stages.flat();
		const byName = (a: Task, b: Task) => t(a).localeCompare(t(b));
		list = {
			of: procedure,
			tasks: assessed ? tasks.sort(byName) : mixed(tasks),
		};
	}
	return list.tasks;
}

// The line to remember. Each part of it turns green when its tasks are done.
function memoryLine({ course, procedure }: Session) {
	const { stages, done } = procedure;
	const parts: readonly { word: string; tasks: readonly string[] }[] =
		course === "couple"
			? fiveLs
			: lessons.uncouple.remember.split(/(?<=\.) /).map((word, i) => ({
					word,
					tasks: (i ? stages.slice(3) : stages.slice(0, 3)).flat(),
				}));
	return parts.map(({ word, tasks }) => ({
		word,
		done: tasks.every((task) => done.has(task)),
	}));
}
// Its word stands beside each task that is done.
function wordOf(task: Task) {
	const part = fiveLs.find(({ tasks }) =>
		tasks.some((name: string) => name === task),
	);
	return part ? ` <b>${t(part.word)}</b>` : "";
}
// A right choice brings its line to remember, so that each word gets a meaning.
// It may also be right without being the one that the ring marks.
export function tipFor(
	{ course, assessed, procedure }: Session,
	chosen?: Task,
	ringed = chosen,
) {
	const [next] = procedure.available;
	const { feedback } = procedure;
	if (assessed) return feedback || "Choose the tasks in the right order.";
	if (feedback)
		return t`Not yet. First: ${t(next)}. ${reasonFor(course, next)?.why ?? ""}`;
	if (!chosen) return "Look at the ring. Choose its task.";
	const hook = reasonFor(course, chosen)?.hook;
	if (chosen !== ringed)
		return hook
			? t`Also right. ${hook} The ring still waits.`
			: "Also right. The ring still waits.";
	return hook ? t`Right. ${hook}` : "Right. Now look at the next ring.";
}

export function showTasks(sim: Simulator, chosen?: Task, ringed?: Task) {
	const { session: s } = sim;
	if (!s.rigWork || s.outcome) return;
	const { procedure } = s;
	const [next] = procedure.available;
	// The ring belongs to the usual view. In Solo the learner keeps their own.
	const there = sim.place === "outside" && sim.subject === workplace(sim);
	if (!s.assessed || !there) goToWork(sim);
	sim.input.release();
	show("tasks", true);
	label(
		"procedureHeading",
		s.course === "couple" ? "Connect the trailer" : "Disconnect the trailer",
	);
	show("memoryLine", !s.assessed);
	el("memoryLine").innerHTML = memoryLine(s)
		.map(({ word, done }) => `<span data-done="${done}">${t(word)}</span>`)
		.join(" ");
	label("taskTip", tipFor(s, chosen, ringed));
	show("lampTest", testingLamps(s));
	const tasks = tasksOf(s);
	const rows = tasks.map((task, i) => {
		const done = procedure.done.has(task);
		// Only a wrong choice shows which task was meant.
		const shown = !s.assessed && procedure.feedback && task === next;
		const state = done ? "done" : shown ? "next" : "open";
		const word = done && !s.assessed ? wordOf(task) : "";
		return `<li data-state="${state}"><button type="button" id="task${i}" ${done ? "disabled" : ""}>${t(task)}${word}</button></li>`;
	});
	// The parts fill the picture here, and a message would lie on top of them.
	// Until the first choice, the list says how to walk round them.
	if (!chosen) rows.push(`<li>${walkingWords(sim.input.hands)}</li>`);
	el("checklist").innerHTML = rows.join("");
	tasks.forEach((task, i) => {
		onPress(`task${i}`, () => {
			s.handleProcedure(task);
			sim.changed = true;
			if (!s.rigWork) {
				// Drive for the brake test, or stay outside and see how far the
				// coupling is above the ball.
				if (s.outcome) goToWork(sim);
				else sim.sit();
				return;
			}
			showTasks(sim, task, next);
			// On a phone, only the right task is left after a wrong choice.
			const known = procedure.feedback
				? [`task${i}`, `task${tasks.indexOf(next)}`]
				: [];
			keepFocus(...known, "procedureHeading");
		});
	});
}

// The car runs through the lamps. The learner compares what should be lit with
// what the trailer shows.
export const showLampTest = () =>
	label(
		"lampTest",
		t`Light test, seen from behind. Now on: ${t(testedLamp(performance.now()).name)}.`,
	);

// ----------------------------------------------- Buttons and the result ---

// Every wrong step and what to learn from it. The same one twice is counted,
// and everything that came too early for one task shares its reason.
export function slipsOf({
	session: s,
	inspection,
}: Pick<Simulator, "session" | "inspection">) {
	const rows = new Map<string, { slips: string[]; text: string }>();
	const note = (row: string, slip: string, text: string) => {
		const { slips = [] } = rows.get(row) ?? {};
		rows.set(row, { slips: [...slips, slip], text });
	};
	if (s.inspecting)
		for (const { title, text } of inspection.slips)
			note(title, t(title), t(text));
	else
		for (const { item, first } of s.procedure.slips) {
			const why = reasonFor(s.course, first)?.why ?? "";
			note(first, t(item), t`First: ${t(first)}. ${why}`);
		}
	return [...rows.values()].map(({ slips, text }) => {
		const each = [...new Set(slips)];
		const times = slips.length;
		const again = each.length === 1 && times > 1 ? t`, ${times} times` : "";
		const names = each.join(", ");
		const title = s.inspecting ? names : t`Too early: ${names}`;
		return { title: title + again, text, times };
	});
}

export function stepOut(sim: Simulator) {
	if (!sim.session.stepOut()) return;
	showTasks(sim);
	keepFocus("procedureHeading");
}
export function listenToRigWork(sim: Simulator) {
	const { render, windows } = sim;
	render.panel = openPanel;
	render.showMarks = createMarks();
	// The picture makes room for a panel that grows, shrinks or goes away, and
	// the names for a message.
	const size = new ResizeObserver(() => {
		sim.changed = true;
	});
	for (const id of covers) size.observe(el(id));

	for (const [pressed, action] of [
		["testLamp", switchLamp],
		["report", () => judge(sim, false)],
		["confirm", () => judge(sim, true)],
		["goOn", repairOrGoOn],
	] as const)
		onPress(pressed, () => {
			if (windows.open) return;
			action(sim);
			keepFocus(pressed, "goOn", "testLamp", "inspectionTitle");
		});
}
