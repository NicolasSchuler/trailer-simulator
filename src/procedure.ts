// The numbered groups follow the ball-hitch exercise in section 2.2.1.2
// of the German practical test guide. Items within a group are interchangeable.
const connect = [
	["Release trailer parking brake"],
	["Engage coupling"],
	[
		"Attach breakaway cable",
		"Check coupling lock",
		"Raise and secure jockey wheel",
		"Stow wheel chocks",
		"Connect electrics",
	],
	["Check trailer lights"],
	["Inspect trailer brakes"],
];
const separate = [
	["Secure tow car"],
	["Apply trailer brake and chocks"],
	["Lower jockey wheel"],
	[
		"Disconnect electrics",
		"Detach breakaway cable",
		"Open coupling",
		"Raise drawbar",
	],
];
export class Procedure {
	stages: string[][];
	done = new Set<string>();
	feedback = "";
	constructor(join: boolean) {
		this.stages = join ? connect : separate;
	}
	get available() {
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
		this.feedback = "";
		if (this.available.includes(item)) {
			this.done.add(item);
			return true;
		}
		this.feedback =
			"Check the sequence. Next, " +
			this.available.join(" or ").toLowerCase() +
			".";
		return false;
	}
}
