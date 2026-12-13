import { type ChallengePlan, reroll, sites } from "./challenge.ts";
export function openChallenges(
	popup: (title: string, html: string) => void,
	close: () => void,
	start: (plan: ChallengePlan) => void,
	current?: ChallengePlan,
) {
	const initial = current ?? {
		site: "driveway",
		width: 8.5,
		radius: 8.5,
		crossing: "none",
		seed: 0,
	};
	popup(
		"Reversing challenges",
		`<form id="siteSetup">
 <div class="siteCards">${Object.entries(sites)
		.map(
			([id, item]) =>
				`<button type="button" class="siteCard" data-site="${id}" aria-pressed="${initial.site === id}"><b>${item.title}</b><span>${item.width.toFixed(2)} m · ${id === "blind" ? "Right" : "Left"}</span></button>`,
		)
		.join("")}</div>
 <p id="siteDescription" aria-live="polite"></p>
 <div class="siteControls">
 <label>Street width<select name="width">${[7.7, 8.5, 9.6].map((w) => `<option value="${w}">${w.toFixed(1)} m</option>`).join("")}</select></label>
 <label>Corner radius<select name="radius">${[7.6, 8.5, 9.6].map((r) => `<option value="${r}">${(r - 5.75).toFixed(2)} m</option>`).join("")}</select></label>
 <label>Crossing behind you<select name="crossing"><option value="none">Clear</option><option value="pedestrian">Pedestrian</option><option value="cyclist">Cyclist</option></select></label>
 </div>
 <label class="check"><input type="checkbox" name="vary" ${initial.seed ? "checked" : ""}>Vary starting position and angle</label>
 <p class="footnote">Stop with the trailer axle at the green mark and both vehicles parallel. These drills have their own obstacles. Restart repeats the same approach.</p>
 <div class="row"><button id="leaveChallenge" type="button">Cancel</button><button type="submit" class="action">Start challenge</button></div></form>`,
	);
	const form = document.getElementById("siteSetup") as HTMLFormElement;
	const select = (name: string) =>
		form.elements.namedItem(name) as HTMLSelectElement;
	for (const id of ["width", "radius", "crossing"] as const)
		select(id).value = String(initial[id]);
	let site = initial.site;
	const note = document.getElementById("siteDescription") as HTMLElement;
	const cards = form.querySelectorAll<HTMLButtonElement>("[data-site]");
	note.textContent = sites[site].description;
	for (const button of cards)
		button.onclick = () => {
			site = button.dataset.site as ChallengePlan["site"];
			for (const card of cards)
				card.setAttribute("aria-pressed", String(card === button));
			note.textContent = sites[site].description;
		};
	(document.getElementById("leaveChallenge") as HTMLButtonElement).onclick =
		close;
	form.onsubmit = (e) => {
		e.preventDefault();
		const values = new FormData(form);
		const plan: ChallengePlan = {
			site,
			width: Number(values.get("width")),
			radius: Number(values.get("radius")),
			crossing: values.get("crossing") as ChallengePlan["crossing"],
			seed: 0,
		};
		close();
		start(values.has("vary") ? reroll(plan) : plan);
	};
}
