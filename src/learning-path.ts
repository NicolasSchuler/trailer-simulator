import type { Course } from "./course.ts";
import { texts } from "./language.ts";

// The way from the first metre to the motorway. Every chapter needs what the
// one before it has taught.
interface Chapter {
	title: string;
	courses: readonly Course[];
}
export const chapters: readonly Chapter[] = texts([
	{ title: "Get a feel for it", courses: ["point", "recover", "straight"] },
	{ title: "Round the corner", courses: ["forward", "corner"] },
	{ title: "Know your rig", courses: ["prepare", "couple", "uncouple"] },
	{
		title: "Out on the road",
		courses: ["drive", "country", "motorway", "tour"],
	},
]);
// Following the trailer in time decides about Reverse left. So ten short tries
// of that one moment come before the whole manoeuvre.
export const rehearsal = { stage: "follow", before: "corner" } as const;
export const learningPath = chapters.flatMap((chapter) => chapter.courses);
