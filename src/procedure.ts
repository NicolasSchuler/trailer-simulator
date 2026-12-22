import type { Part } from "./work-view.ts";

// The numbered groups follow the ball-hitch exercise in section 2.2.1.2
// of the German practical test guide. Items within a group are interchangeable.
// They stand in the order of the five L's from teaching.ts.
const connect = [
	["Release trailer parking brake"],
	["Engage coupling"],
	[
		"Check coupling lock",
		"Attach breakaway cable",
		"Raise and secure jockey wheel",
		"Stow wheel chocks",
		"Connect electrics",
	],
	["Check trailer lights"],
	["Inspect trailer brakes"],
] as const;
const separate = [
	["Secure tow car"],
	["Apply trailer brake and chocks"],
	["Lower jockey wheel"],
	["Disconnect electrics", "Detach breakaway cable", "Open coupling"],
	["Raise drawbar"],
] as const;
export type Task = (typeof connect | typeof separate)[number][number];
// The part of the rig that belongs to each task.
export const partOf: Record<Task, Part> = {
	"Release trailer parking brake": "lever",
	"Engage coupling": "coupling",
	"Check coupling lock": "lock",
	"Attach breakaway cable": "cable",
	"Raise and secure jockey wheel": "jockey",
	"Stow wheel chocks": "chocks",
	"Connect electrics": "plug",
	"Check trailer lights": "lamps",
	"Inspect trailer brakes": "brakes",
	"Secure tow car": "car",
	"Apply trailer brake and chocks": "lever",
	"Lower jockey wheel": "jockey",
	"Disconnect electrics": "plug",
	"Detach breakaway cable": "cable",
	"Open coupling": "lock",
	"Raise drawbar": "coupling",
};

export class Procedure {
	readonly stages: readonly (readonly Task[])[];
	done = new Set<string>();
	feedback = ""; // after a choice that came too early
	// Every choice that came too early, and what should have come first.
	readonly slips: { item: string; first: Task }[] = [];
	constructor(join: boolean) {
		this.stages = join ? connect : separate;
	}
	get available(): Task[] {
		return (
			this.stages
				.find((stage) => stage.some((item) => !this.done.has(item)))
				?.filter((item) => !this.done.has(item)) ?? []
		);
	}
	get complete() {
		return this.available.length === 0;
	}
	choose(item: string) {
		const right = this.available.some((task) => task === item);
		if (right) this.done.add(item);
		else this.slips.push({ item, first: this.available[0] });
		this.feedback = right ? "" : "Check the sequence and try again.";
		return right;
	}
}
