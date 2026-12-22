import { t } from "./language.ts";
import { el } from "./page.ts";

// Tabs inside a window. Buttons carry data-tab, panels data-panel with the same
// name. Arrow keys move between the tabs, as everywhere else.
export const tabList = (label: string, tabs: Record<string, string>) =>
	`<div class="segmented" role="tablist" aria-label="${t(label)}">${Object.entries(
		tabs,
	)
		.map(
			([name, title]) =>
				`<button type="button" role="tab" id="tab-${name}" data-tab="${name}" aria-controls="panel-${name}">${t(title)}</button>`,
		)
		.join("")}</div>`;
export const tabPanel = (name: string, body: string) =>
	`<section role="tabpanel" id="panel-${name}" data-panel="${name}" aria-labelledby="tab-${name}">${body}</section>`;

export function tabs(root: HTMLElement, first: string) {
	const buttons = [...root.querySelectorAll<HTMLButtonElement>("[data-tab]")];
	const panels = root.querySelectorAll<HTMLElement>("[data-panel]");
	const open = (name?: string) => {
		for (const button of buttons) {
			const chosen = button.dataset.tab === name;
			button.setAttribute("aria-selected", String(chosen));
			button.tabIndex = chosen ? 0 : -1;
		}
		for (const panel of panels) panel.hidden = panel.dataset.panel !== name;
		// Another tab is read from its beginning.
		el("content").scrollTop = 0;
	};
	buttons.forEach((button, i) => {
		button.onclick = () => open(button.dataset.tab);
		button.onkeydown = (e) => {
			const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
			if (!step) return;
			e.preventDefault();
			const next = buttons[(i + step + buttons.length) % buttons.length];
			open(next.dataset.tab);
			next.focus();
		};
	});
	open(first);
}
