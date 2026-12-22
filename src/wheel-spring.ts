import type { Input } from "./input.ts";
import { clamp } from "./rig.ts";
import { RoadDynamics } from "./road-dynamics.ts";
import type { Session } from "./session.ts";

interface SpringPort {
	postMessage(gain: number): void;
}
type NativeWindow = Window & {
	webkit?: { messageHandlers?: { wheelSpring?: SpringPort } };
};

// How strongly the tyres pull the wheel straight. 1 is the most the native
// host allows, which is a light effect.
export function springGain(s: Session) {
	const speed = Math.abs(s.speed);
	// Fade in smoothly at rolling speed, with a gentler return in reverse.
	const gain =
		(speed / (speed + 0.9)) * s.steering.centering * (s.speed < 0 ? 0.65 : 1);
	if (!(s.dynamics instanceof RoadDynamics)) return gain;
	// On the road the pull grows with speed and cornering force. It goes light
	// when the tyres are about to slide.
	const { lateral, effort } = s.dynamics.handling;
	const pull =
		0.7 +
		0.15 * Math.min(1, speed / 25) +
		0.15 * Math.min(1, Math.abs(lateral) / 5);
	return gain * pull * (1 - 0.7 * clamp((effort - 0.7) / 0.3, 0, 1));
}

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
		const gain = springGain(s);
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
			!Number.isFinite(gain) ||
			gain <= 0 ||
			Math.abs(s.speed) < 0.03
		) {
			this.stop();
			return;
		}
		if (now < this.next) return;
		this.next = now + 50;
		this.send(Math.min(1, gain));
	}
}
