// Every check ends the same way: the problems, then one line that verify.mjs
// shows in its table.
export function report(problems: string[], summary: string) {
	for (const problem of problems) console.error(problem);
	console.log(summary);
	process.exitCode = problems.length ? 1 : 0;
}
