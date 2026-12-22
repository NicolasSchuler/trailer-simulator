import { type Action, actionNames, actions } from "./actions.ts";
import { readLocal, writeLocal } from "./preferences.ts";
import {
	type Binding,
	type Feel,
	leverGears,
	type Mapping,
	type Press,
	roles,
} from "./wheel.ts";

// Wheel and button assignments, saved per device so that a wheel works again
// after a reload, on whichever port it turns up. Everything read back is
// checked: a damaged entry must never drive the car.
export const buttonActions = actionNames.filter((name) => actions[name].button);

export const feelLimits: Record<
	Exclude<keyof Feel, "vibration">,
	readonly [number, number]
> = {
	rotation: [180, 2520],
	deadZone: [0, 0.1],
	linearity: [0, 1],
	brakeResponse: [0.5, 2],
	throttleResponse: [0.5, 2],
};
const feelNames = Object.keys(feelLimits) as (keyof typeof feelLimits)[];
const mostDevices = 12;

type Fields = Record<string, unknown>;
const fields = (data: unknown): Fields | undefined =>
	data && typeof data === "object" && !Array.isArray(data)
		? (data as Fields)
		: undefined;
const within = (n: unknown, min: number, max: number): n is number =>
	typeof n === "number" && n >= min && n <= max;
const index = (n: unknown, max: number): n is number =>
	within(n, 0, max) && Number.isInteger(n);
const text = (value: unknown, max: number): value is string =>
	typeof value === "string" && value.length > 0 && value.length <= max;

// Undefined for anything unusable, otherwise a copy without unknown fields.
function source(data: Fields) {
	if (data.device === undefined) return {};
	return text(data.device, 80) ? { device: data.device } : undefined;
}
function parseBinding(value: unknown): Binding | undefined {
	const data = fields(value);
	const from = data && source(data);
	if (!data || !from) return undefined;
	const { axis, rest, end } = data;
	return index(axis, 163) &&
		within(rest, -1.1, 1.1) &&
		within(end, -1.1, 1.1) &&
		Math.abs(end - rest) >= 0.2
		? { axis, rest, end, ...from }
		: undefined;
}
function parsePress(value: unknown): Press | undefined {
	const data = fields(value);
	const from = data && source(data);
	if (!data || !from) return undefined;
	const { button, hat, step } = data;
	if (index(button, 63)) return { button, ...from };
	if (index(hat, 15) && index(step, 7)) return { hat, step, ...from };
	return parseBinding(value);
}
function parsePresses<Name extends string>(
	value: unknown,
	names: readonly Name[],
) {
	const data = fields(value);
	if (!data) return undefined;
	const presses: Partial<Record<Name, Press>> = {};
	for (const name of names) {
		const press = Object.hasOwn(data, name) && parsePress(data[name]);
		if (press) presses[name] = press;
	}
	return presses;
}
export function parseMapping(value: unknown): Mapping | undefined {
	const data = fields(value);
	if (!data) return undefined;
	const mapping: Mapping = {};
	for (const role of roles) {
		if (data[role] === undefined) continue;
		const binding = parseBinding(data[role]);
		// A pedal in the wrong place is worse than setting the wheel up again.
		if (!binding) return undefined;
		mapping[role] = binding;
	}
	for (const name of feelNames) {
		const n = data[name];
		if (within(n, ...feelLimits[name])) mapping[name] = n;
	}
	if (data.vibration === true) mapping.vibration = true;
	const buttons = parsePresses<Action>(data.buttons, buttonActions);
	if (buttons) mapping.buttons = buttons;
	const gears = parsePresses(data.gears, leverGears);
	if (gears && Object.keys(gears).length) mapping.gears = gears;
	return mapping;
}
export function parseMappings(value: unknown) {
	const devices = fields(fields(value)?.devices) ?? {};
	const mappings = new Map<string, Mapping>();
	for (const [key, data] of Object.entries(devices).slice(-mostDevices)) {
		const mapping = parseMapping(data);
		if (mapping && text(key, 80)) mappings.set(key, mapping);
	}
	return mappings;
}

export const loadMappings = () => parseMappings(readLocal("wheels"));
// The most recent device goes last, so the oldest one makes room.
export const saveMappings = (mappings: ReadonlyMap<string, Mapping>) =>
	writeLocal("wheels", {
		devices: Object.fromEntries([...mappings].slice(-mostDevices)),
	});
