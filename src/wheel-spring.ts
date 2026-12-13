import type { Input } from "./input.ts";
import type { Session } from "./session.ts";

interface SpringPort {
	postMessage(gain: number): void;
}
type NativeWindow = Window & {
	webkit?: { messageHandlers?: { wheelSpring?: SpringPort } };
};

// A stock browser never receives wheel commands. The optional macOS host
// supplies a single bounded spring effect with a separate native enable switch.
export class WheelSpring {
	private port?: SpringPort;
	private active = false;
	private next = 0;
	constructor(port?: SpringPort) {
		this.port = port;
	}
	static local() {
		return new WheelSpring(
			(window as NativeWindow).webkit?.messageHandlers?.wheelSpring,
		);
	}
	private send(gain: number) {
		try {
			this.port?.postMessage(gain);
			this.active = gain > 0;
		} catch {
			this.port = undefined;
			this.active = false;
		}
	}
	stop() {
		if (this.active) this.send(0);
		this.next = 0;
	}
	update(now: number, input: Input, s: Session, driving: boolean) {
		if (!this.port) return;
		const speed = Math.abs(s.speed);
		const binding = input.wheel?.steer;
		if (
			!driving ||
			!input.device?.connected ||
			input.device.index !== input.wheel?.index ||
			!binding ||
			!Number.isFinite(input.device.axes[binding.axis]) ||
			s.watching ||
			s.outcome ||
			s.inspecting ||
			s.rigWork ||
			!Number.isFinite(speed) ||
			!Number.isFinite(s.steering.centering) ||
			speed < 0.03 ||
			!(s.steering.centering > 0)
		) {
			this.stop();
			return;
		}
		if (now < this.next) return;
		this.next = now + 50;
		// Fade in smoothly at rolling speed, with a gentler return in reverse.
		const gain =
			(speed / (speed + 0.9)) * s.steering.centering * (s.speed < 0 ? 0.65 : 1);
		this.send(Math.min(1, gain));
	}
}
