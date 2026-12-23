import { texts } from "./language.ts";
import type { Traffic } from "./parking.ts";
import type { Quality } from "./quality.ts";
import type { RoadUsers } from "./traffic.ts";
import type { Weather } from "./weather.ts";

type Hints = "auto" | "always" | "off";

// Everything the settings window offers besides the vehicle and the controls.
export interface Options {
	weather: Weather;
	traffic: Traffic;
	roadUsers: RoadUsers;
	paths: boolean; // draw where the wheels will go
	laneHelp: boolean;
	soloGauge: boolean; // show in Solo how far the wheel is turned
	hints: Hints; // key caps along the lower edge
	sound: boolean;
	volume: number;
	quality: Quality;
	frameRate: boolean;
}

export const optionDefaults: Options = {
	weather: "clear",
	traffic: "clear",
	roadUsers: "mixed",
	paths: false,
	laneHelp: true,
	soloGauge: false,
	hints: "auto",
	sound: true,
	volume: 0.7,
	quality: "auto",
	frameRate: false,
};

// The choices of each list with the words shown for them.
export const optionChoices = texts({
	weather: {
		clear: "Clear",
		overcast: "Overcast",
		rain: "Rain",
		fog: "Fog",
		night: "Night",
	},
	traffic: {
		clear: "Open streets",
		parked: "Parked cars",
		tight: "Tight gaps and blocked lanes",
	},
	roadUsers: {
		mixed: "Car, cyclist and pedestrian",
		traffic: "Cars only",
		crossing: "Cyclist and pedestrian",
		off: "Nobody",
	},
	hints: { auto: "Until you know them", always: "Always", off: "Never" },
	quality: {
		auto: "Automatic",
		low: "Low",
		medium: "Medium",
		high: "High",
	},
} as const satisfies {
	[Name in "weather" | "traffic" | "roadUsers" | "hints" | "quality"]: Record<
		Options[Name],
		string
	>;
});

// Stored values may come from another version, so each one is checked.
export function restoreOptions(data: unknown): Options {
	const saved = (
		typeof data === "object" && data ? data : {}
	) as Partial<Options>;
	const options = { ...optionDefaults };
	const keep = <Name extends keyof Options>(name: Name, valid: boolean) => {
		if (valid) options[name] = saved[name] as Options[Name];
	};
	for (const name of Object.keys(
		optionChoices,
	) as (keyof typeof optionChoices)[]) {
		const value = saved[name];
		keep(
			name,
			typeof value === "string" && Object.hasOwn(optionChoices[name], value),
		);
	}
	for (const name of [
		"paths",
		"laneHelp",
		"soloGauge",
		"sound",
		"frameRate",
	] as const)
		keep(name, typeof saved[name] === "boolean");
	const { volume } = saved;
	keep("volume", typeof volume === "number" && volume >= 0 && volume <= 1);
	return options;
}
