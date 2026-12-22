import type { Input } from "./input.ts";
import { t, texts } from "./language.ts";
import type { say } from "./toast.ts";

const reasons = texts({
	wheel: "Turn your wheel to the centre to take over.",
	throttle: "Let go of the throttle once, then drive.",
});

// Tells the driver about a wheel or gamepad once: that it is there, what it
// still needs, or why it does not drive yet.
export class DeviceNews {
	private input: Input;
	private message: typeof say;
	private setUp: () => void;
	private last = "";
	private blocked?: keyof typeof reasons;

	constructor(input: Input, message: typeof say, setUp: () => void) {
		this.input = input;
		this.message = message;
		this.setUp = setUp;
	}
	private get connection() {
		const { idle, name, ports } = this.input.hardware;
		if (idle)
			return idle.wheel
				? t`The pedals of ${idle.name} are not connected.`
				: t`${idle.name} is not set up yet.`;
		if (name) return t`${name} is connected.`;
		// Without the focus a device is still there, but not in use.
		return ports.length ? this.last : "";
	}
	update() {
		const { connection } = this;
		const { blockedBy } = this.input;
		const news = [
			connection !== this.last && connection,
			blockedBy && blockedBy !== this.blocked && reasons[blockedBy],
		].filter(Boolean);
		const { idle } = this.input.hardware;
		const offer =
			idle && !idle.wheel ? { label: "Set it up", act: this.setUp } : undefined;
		if (news.length) this.message(news.join(" "), undefined, offer);
		this.last = connection;
		this.blocked = blockedBy;
	}
}
