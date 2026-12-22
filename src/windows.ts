import { shown } from "./language.ts";
import { el, on } from "./page.ts";

type WindowSize = "small" | "medium" | "large";
export type Popup = (title: string, body: string, size?: WindowSize) => void;
const settling = 600; // ms

// The one window of the app. Its title and buttons stay in place while the
// body scrolls. Escape or a click beside it dismisses it.
export class Windows {
	// Runs once, when this window closes or another one takes its place.
	leaving?: () => void;
	// The windows that led here. Dismissing this one goes back one step.
	private trail: { title: string; back: () => void }[] = [];
	private shown = false;
	private clicked = false; // the button that opened it, not chosen by key
	private dialog = el<HTMLDialogElement>("dialog");
	private opened: () => void;
	private closed: () => void;
	private pressedBeside = false;
	private since = 0; // when it opened over the drive
	private meant = false; // Space was pressed for this window
	private sudden = false; // nobody asked for it, and the focus has not moved

	constructor(opened: () => void, closed: () => void) {
		this.opened = opened;
		this.closed = closed;
		const { dialog } = this;
		for (const type of ["keydown", "keyup"] as const)
			dialog.addEventListener(type, (e) => this.sift(e), true);
		dialog.addEventListener("keydown", (e) => {
			if (e.key !== "Escape") return;
			e.preventDefault();
			e.stopPropagation();
			if (!e.repeat) this.dismiss();
		});
		// The back gesture of a phone. A browser may insist on closing.
		dialog.addEventListener("cancel", (e) => {
			if (!e.cancelable) return;
			e.preventDefault();
			this.dismiss();
		});
		dialog.addEventListener("close", () => {
			if (!dialog.open) this.tidy();
		});
		// Selecting text may end outside the window. Only a press that also
		// began there means that the window should go.
		dialog.addEventListener("pointerdown", (e) => {
			this.pressedBeside = this.isBeside(e);
			if (!this.pressedBeside) this.sudden = false;
		});
		dialog.addEventListener("click", (e) => {
			if (this.pressedBeside && this.isBeside(e)) this.dismiss();
			this.pressedBeside = false;
		});
		el("close").onclick = () => this.dismiss();
	}
	get open() {
		return this.dialog.open;
	}
	popup: Popup = (name, body, size = "medium") => {
		const title = shown(name);
		this.leave();
		this.sudden = false;
		// Whichever way one came back to an earlier window, the rest is history.
		const visited = this.trail.findIndex((step) => step.title === title);
		if (visited >= 0) this.trail.length = visited;
		this.opened();
		const content = el("content");
		const heading = el("modalHeading");
		this.dialog.dataset.size = size;
		heading.textContent = title;
		content.innerHTML = body;
		if (!this.dialog.open) {
			this.clicked = !document.activeElement?.matches(":focus-visible");
			this.dialog.showModal();
			this.shown = true;
			this.since = performance.now();
			this.meant = false;
		}
		content.scrollTop = 0;
		// Start at the main action where a window names one, else at the title.
		(content.querySelector<HTMLElement>("[autofocus]") ?? heading).focus();
	};
	// A window that nobody has asked for. It opens while the driver has both
	// hands full, so Space stays the brake until somebody moves the focus.
	interrupt(open: () => void) {
		open();
		this.sudden = true;
	}
	// A button of this window that opens the next one. Whoever dismisses that
	// one comes back to this button.
	lead(id: string, open: () => void, back: () => void) {
		on(id, () => {
			const title = el("modalHeading").textContent ?? "";
			const again = () => {
				back();
				document.getElementById(id)?.focus();
			};
			this.trail.push({ title, back: again });
			open();
		});
	}
	// One step back: to the window that led here, or else to the drive.
	dismiss() {
		const last = this.trail.pop();
		if (!last) return this.close();
		this.leave();
		last.back();
	}
	// Straight back to the drive.
	close = () => {
		if (!this.dialog.open) return;
		this.leave();
		this.dialog.close();
		this.tidy();
	};
	// Its pictures stop once they are gone. After a click, Space belongs to the
	// brake again and not to the button that was clicked.
	private tidy() {
		if (!this.shown) return;
		this.shown = false;
		this.trail = [];
		this.leave();
		el("content").replaceChildren();
		if (this.clicked) (document.activeElement as HTMLElement | null)?.blur();
		this.closed();
	}
	// Space is the brake. Whoever has just stopped still holds it, or presses it
	// once more to be sure. That must not answer the window that opens now.
	private sift(e: KeyboardEvent) {
		if (e.code === "Tab") this.sudden = false;
		if (e.code !== "Space") return;
		if (e.type === "keydown" && !e.repeat)
			this.meant = !this.sudden && e.timeStamp - this.since > settling;
		if (!this.meant) e.preventDefault();
		if (e.type === "keyup") this.meant = false;
	}
	private leave() {
		const { leaving } = this;
		this.leaving = undefined;
		leaving?.();
	}
	private isBeside(e: MouseEvent) {
		if (e.target !== this.dialog) return false;
		const box = this.dialog.getBoundingClientRect();
		return (
			e.clientX < box.left ||
			e.clientX > box.right ||
			e.clientY < box.top ||
			e.clientY > box.bottom
		);
	}
}
