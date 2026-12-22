import { type Course, courses } from "./course.ts";
import { icon } from "./icons.ts";
import { decimal, inGerman, t, texts } from "./language.ts";
import type { Traffic } from "./parking.ts";
import { readLocal, writeLocal } from "./preferences.ts";
import { type TrailerType, trailerProfiles } from "./profile.ts";
import type { Summary } from "./recording.ts";
import type { Dimensions } from "./rig.ts";
import type { Session } from "./session.ts";
import { sign } from "./signs.ts";
import type { Weather } from "./weather.ts";
import { minutes, safe } from "./words.ts";

// The last drives with their readings, kept in this browser.
const kept = 30;

interface Drive {
	course: Course;
	challenge?: string;
	title?: string;
	ended: number;
	mode: string;
	passed: boolean;
	rig: string;
	vehicle: Dimensions;
	conditions: string;
	reason: string;
	summary: Summary;
}
const counters = ["contacts", "corrections", "overshoots", "duration"] as const;
const valid = (drive: Drive | null) =>
	!!drive &&
	typeof drive.course === "string" &&
	Object.hasOwn(courses, drive.course) &&
	Number.isFinite(drive.ended) &&
	Math.abs(drive.ended) <= 8.64e15 &&
	typeof drive.mode === "string" &&
	typeof drive.rig === "string" &&
	typeof drive.reason === "string" &&
	typeof drive.summary === "object" &&
	!!drive.summary &&
	typeof drive.summary.input === "string" &&
	counters.every((name) => Number.isFinite(drive.summary[name]));
function drives(): Drive[] {
	const stored = readLocal("history");
	return Array.isArray(stored) ? stored.filter(valid).slice(0, kept) : [];
}
export const drivesDone = () => drives().length;

// Everything that makes two drives comparable besides the exercise itself.
const conditionsOf = (s: Session, weather: Weather, layout: Traffic) =>
	[
		weather,
		layout,
		s.encounter.mode,
		s.dynamics.transmission,
		s.dynamics.grade,
		s.dynamics.texture,
		s.dynamics.noseWeight,
		s.dynamics.offset,
		s.steering.resistance,
		s.steering.centering,
		s.steering.setup.tap,
		s.steering.setup.sweep,
		s.steering.setup.returnRate,
	].join("/");
function before(drive: Drive, earlier: Drive[]) {
	if (!drive.vehicle || drive.summary.input === "none") return;
	return earlier.find(
		(other) =>
			other.course === drive.course &&
			other.challenge === drive.challenge &&
			other.mode === drive.mode &&
			other.summary.input === drive.summary.input &&
			other.conditions === drive.conditions &&
			JSON.stringify(other.vehicle) === JSON.stringify(drive.vehicle),
	)?.summary;
}

// Keep a drive from start to finish. The answer is the last one that compares
// with it.
export function archive(
	s: Session,
	summary: Summary,
	weather: Weather,
	layout: Traffic,
) {
	if (s.driven !== "whole") return;
	const drive: Drive = {
		course: s.course,
		challenge: s.challenge?.id,
		title: s.challenge?.title,
		ended: Date.now(),
		mode: s.assessed ? "Solo" : "Guided",
		passed: !s.failed && !s.strikes,
		rig: s.d.trailerType ?? "box",
		vehicle: s.d,
		conditions: conditionsOf(s, weather, layout),
		reason: s.outcome,
		summary,
	};
	const earlier = drives();
	writeLocal("history", [drive, ...earlier].slice(0, kept));
	return before(drive, earlier);
}

interface Reading {
	name: string;
	good: string; // a number alone tells nobody what to change
	of(summary: Summary): number | null;
	text(n: number): string;
	always?: boolean; // zero is news as well
}
const list: readonly Reading[] = texts([
	{
		name: "Closest gap",
		good: "half a metre is plenty",
		of: (summary) => summary.minClearance,
		text: (n) => `${decimal(Math.max(n, 0), 2)} m`,
		always: true,
	},
	{
		name: "Contacts",
		good: "none is the goal",
		of: ({ contacts }) => contacts,
		text: String,
		always: true,
	},
	{
		name: "Forward corrections",
		good: "one is fine, three are allowed",
		of: (summary) => summary.corrections,
		text: String,
	},
	{
		name: "Steered too far",
		good: "30° or more past the amber mark",
		of: ({ overshoots }) => overshoots,
		text: (n) => `${n}×`,
	},
]);

// The figures of a drive, beside those of the last one like it. Whatever did
// not happen is left out.
export function readings(summary: Summary, earlier?: Summary) {
	const rows = list.map(({ name, good, of, text, always }) => {
		const value = of(summary);
		if (value === null || !Number.isFinite(value)) return "";
		const now = text(value);
		const past = earlier ? of(earlier) : null;
		const then = past !== null && Number.isFinite(past) ? text(past) : "";
		if (!always && now === text(0) && (!then || then === now)) return "";
		return `<div><dt>${name}<small>${good}</small></dt><dd>${now}${then && `<small>${t`before: ${then}`}</small>`}</dd></div>`;
	});
	return `<dl class="facts">${rows.join("")}</dl>${earlier ? `<p class="footnote">${t("Before: your last drive with the same rig, controls and conditions.")}</p>` : ""}`;
}

const day = new Intl.DateTimeFormat(inGerman() ? "de-DE" : "en-GB", {
	day: "numeric",
	month: "short",
	hour: "2-digit",
	minute: "2-digit",
});
const rigName = (rig: string) =>
	Object.hasOwn(trailerProfiles, rig)
		? trailerProfiles[rig as TrailerType].label
		: safe(rig);

export function recentDrives() {
	const all = drives();
	if (!all.length) return "";
	const entry = (drive: Drive, i: number) => {
		const title =
			typeof drive.title === "string"
				? safe(t(drive.title))
				: courses[drive.course].title;
		return `<li><details><summary><i class="sign">${sign(drive.passed ? "done" : "caution")}</i>
		<span>${title}<small>${safe(t(drive.mode))}, ${rigName(drive.rig)}</small></span>
		<small>${day.format(drive.ended)}</small><i>${icon("down")}</i></summary>
		<p>${safe(t(drive.reason))}, ${minutes(drive.summary.duration)} min</p>
		${readings(drive.summary, before(drive, all.slice(i + 1)))}</details></li>`;
	};
	return `<ul class="drives">${all.map(entry).join("")}</ul>
	<p class="footnote">${t`This browser keeps your last ${kept} drives.`}</p>`;
}
