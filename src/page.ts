import { shown } from "./language.ts";
// Access to the fixed elements of index.html. Text and attributes are written
// only when they change, so a still picture costs the browser no new layout.
export const el = <E extends HTMLElement = HTMLElement>(id: string) =>
	document.getElementById(id) as E;

// Windows come and go, so a button may be missing.
export const on = (id: string, action: () => void) => {
	const target = document.getElementById(id);
	if (target) target.onclick = action;
};
export const show = (id: string, visible: boolean) => {
	const target = el(id);
	if (target.hidden === visible) target.hidden = !visible;
};
export const label = (id: string, words: string) => {
	const target = el(id);
	const text = shown(words);
	if (target.textContent !== text) target.textContent = text;
};
export const attribute = (id: string, name: string, value: string) => {
	const target = el(id);
	if (target.getAttribute(name) !== value) target.setAttribute(name, value);
};
export const pressed = (id: string, active: boolean) =>
	attribute(id, "aria-pressed", String(active));

// Replace the picture of an element, for example a road sign.
export const picture = (id: string, name: string, draw: () => string) => {
	const target = el(id);
	if (target.dataset.picture === name) return;
	target.dataset.picture = name;
	target.innerHTML = draw();
};
