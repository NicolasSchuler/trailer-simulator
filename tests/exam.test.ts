import assert from "node:assert/strict";
import test from "node:test";
import { MockExam, report, stages } from "../src/exam.ts";
import { standard } from "../src/rig.ts";
import { Session } from "../src/session.ts";

test("the mock exam cannot advance through unfinished, out-of-order or guided stages", () => {
	const exam = new MockExam();
	const wrong = new Session("prepare", standard, "clear", true);
	wrong.outcome = "Checks reviewed";
	assert.equal(exam.advance(wrong), false);
	const guided = new Session("couple", standard);
	guided.outcome = "Brake check complete";
	assert.equal(exam.advance(guided), false);
	const join = new Session("couple", standard, "clear", true);
	assert.equal(exam.advance(join), false);
	assert.equal(exam.advance(join, true), true);
	assert.equal(exam.rows[0].status, "skipped");
	assert.equal(exam.advance(join, true), false);
	assert.equal(exam.course, "prepare");
});
test("the report distinguishes completing five stages from completing each on the first attempt", () => {
	const exam = new MockExam();
	for (const course of stages) {
		assert.equal(exam.course, course);
		const state = new Session(course, standard, "clear", true);
		if (course === "corner") {
			const old = new Session(course, standard, "clear", true);
			old.strikes = 1;
			old.elapsed = 3.2;
			old.fail("Hitch angle limit");
			exam.restart(old);
			state.counter.tick(-0.2);
			state.counter.tick(0.5);
		}
		if (course === "uncouple") {
			state.handleProcedure("Open coupling");
			assert.equal(state.procedureErrors, 1);
			while (state.procedure.available.length)
				state.handleProcedure(state.procedure.available[0]);
			assert.ok(state.outcome);
		} else state.outcome = "Completed";
		state.elapsed = 5;
		assert.ok(exam.advance(state));
		assert.equal(exam.advance(state), false);
	}
	assert.equal(exam.course, undefined);
	const html = report(exam.rows);
	assert.match(html, /Completed<b>5 \/ 5/);
	assert.match(html, /First try<b>3 \/ 5/);
	assert.match(html, /1 restart · 1 contact stop · 1 forward correction/);
	assert.match(html, /1 sequence error/);
	assert.match(html, /0:28/);
	assert.match(html, /data-part="corner"/);
});
test("recorded failures and skips remain visible and cannot become completions", () => {
	const exam = new MockExam();
	for (const course of stages) {
		const s = new Session(course, standard, "clear", true);
		if (course === "drive") s.fail("Stop <missed>");
		exam.advance(s, true);
	}
	const html = report(exam.rows);
	assert.match(html, /Completed<b>0 \/ 5/);
	assert.match(html, /Stop &lt;missed&gt;/);
	assert.equal(exam.rows[3].status, "retry");
	assert.equal(exam.rows[2].status, "skipped");
});
