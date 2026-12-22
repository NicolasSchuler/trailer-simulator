import type { Entries } from "../language.ts";
import { coach } from "./coach.ts";
import { display } from "./display.ts";
import { garage } from "./garage.ts";
import { lessons } from "./lessons.ts";
import { pictures } from "./pictures.ts";
import { replay } from "./replay.ts";
import { results } from "./results.ts";
import { road } from "./road.ts";
import { wheel } from "./wheel.ts";
import { windows } from "./windows.ts";
import { work } from "./work.ts";

// English text on the left, German text on the right. src/language.ts explains
// the braces, and scripts/checks/german.ts watches over every entry.
export const german: Entries = {
	...coach,
	...road,
	...work,
	...lessons,
	...pictures,
	...display,
	...windows,
	...results,
	...garage,
	...wheel,
	...replay,
};
