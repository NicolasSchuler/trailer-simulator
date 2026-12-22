import { icon } from "./icons.ts";
import { t } from "./language.ts";

// Markup for the fields that several windows share.
type Choices = readonly (readonly [value: string, text: string])[];

export const select = (
	name: string,
	title: string,
	choices: Choices,
	current: string,
) =>
	`<label class="field">${t(title)}<select name="${name}">${choices
		.map(
			([value, text]) =>
				`<option value="${value}" ${value === current ? "selected" : ""}>${t(text)}</option>`,
		)
		.join("")}</select></label>`;

// One of a few, all of them in sight.
export const radios = (
	name: string,
	title: string,
	choices: Choices,
	current: string,
	pictures?: Record<string, string>,
) =>
	`<fieldset class="choices"><legend>${t(title)}</legend><div class="segmented">${choices
		.map(([value, text]) => {
			const picture = pictures?.[value];
			return `<label><input type="radio" name="${name}" value="${value}" ${value === current ? "checked" : ""}>${picture ? `<i>${icon(picture)}</i>` : ""}<span>${t(text)}</span></label>`;
		})
		.join("")}</div></fieldset>`;

// A row in a list of which one is chosen. Beside the list stands a closer look
// at it, and the main button of the window starts it.
export const option = (
	name: string,
	value: string,
	chosen: boolean,
	body: string,
) =>
	`<label class="stop" data-${name}="${value}"><input type="radio" name="${name}" value="${value}" ${chosen ? "checked" : ""}>${body}</label>`;
// A row that leads on to another window.
export const onward = (
	id: string,
	picture: string,
	title: string,
	text: string,
) =>
	`<button type="button" class="stop" id="${id}"><i>${icon(picture)}</i><b>${t(title)}<small>${t(text)}</small></b><i class="onward">${icon("down")}</i></button>`;

export const starRow = (stars: number) =>
	`<span class="stars" role="img" aria-label="${t`${stars} of 3 stars`}">${[
		1, 2, 3,
	]
		.map((n) => `<i data-on="${n <= stars}">${icon("star")}</i>`)
		.join("")}</span>`;

export const check = (name: string, on: boolean, title: string, note = "") =>
	`<label class="line check"><input type="checkbox" name="${name}" ${on ? "checked" : ""}><span>${t(title)}${note && `<small>${t(note)}</small>`}</span></label>`;
