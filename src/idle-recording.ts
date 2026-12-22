import { t } from "./language.ts";
import { el, on } from "./page.ts";
import type { Simulator } from "./simulator.ts";

// Drive with the sound of your own engine. The file never leaves the device.
export const idleRecording = `<details><summary>${t("Use the sound of my own engine")}</summary>
	<div class="stack">
	<p class="footnote">${t("Record 1 to 8 seconds of steady idling, up to 12 MiB. The file stays on this device and is used until you close the page.")}</p>
	<input id="idleFile" aria-label="${t("Recording of the idling engine")}" type="file" accept="audio/*">
	<label class="line">${t("Engine speed in the recording")}<input id="idleRpm" type="number" min="500" max="1500" value="820" required> ${t("rpm")}</label>
	<div class="row"><button type="button" id="loadIdle">${t("Use recording")}</button><button type="button" id="clearIdle">${t("Back to the original")}</button></div>
	<p class="footnote" role="status" id="idleStatus"></p>
	</div></details>`;

export function listenToRecording({ audio }: Simulator, form: HTMLFormElement) {
	const file = el<HTMLInputElement>("idleFile");
	const rpm = el<HTMLInputElement>("idleRpm");
	const load = el<HTMLButtonElement>("loadIdle");
	const status = el("idleStatus");
	const describe = () => {
		status.textContent = audio.recordingName
			? t`In use: ${audio.recordingName}`
			: t("The original engine sound is in use.");
	};
	describe();
	load.onclick = async () => {
		const chosen = file.files?.[0];
		if (!chosen) {
			status.textContent = t("Choose an audio file first.");
			return;
		}
		if (!rpm.reportValidity()) return;
		load.disabled = true;
		status.textContent = t("Preparing the recording…");
		try {
			await audio.useRecording(chosen, rpm.valueAsNumber);
			describe();
			const sound = form.elements.namedItem("sound") as HTMLInputElement;
			if (audio.recordingName && !sound.checked) sound.click();
		} catch (error) {
			status.textContent =
				error instanceof Error
					? error.message
					: t("The file could not be opened.");
		} finally {
			load.disabled = false;
		}
	};
	on("clearIdle", () => {
		void audio.useRecording(null, 0);
		file.value = "";
		describe();
	});
}
