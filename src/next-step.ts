import { type Course, courses } from "./course.ts";
import { lessons } from "./instructor-training.ts";
import { rehearsal } from "./learning-path.ts";
import { mastery } from "./progress.ts";
import type { Simulator } from "./simulator.ts";

// Where the learning path goes on: to an exercise, or first to the drill that
// belongs before it.
export function nextStep(sim: Simulator, course: Course) {
	const { stage, before } = rehearsal;
	const { total, misses } = sim.instructor.tries(stage);
	const drill = course === before && !mastery(course).stars && total === misses;
	return {
		drill,
		title: drill ? lessons[stage].title : courses[course].title,
		begin: () => (drill ? sim.instructor.begin(stage) : sim.begin(course)),
	};
}
