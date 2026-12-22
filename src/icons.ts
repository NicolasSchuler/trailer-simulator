const paths: Record<string, string> = {
	car: "M3 13l2-6q.6-2 3-2h8q2.400 0 3 2l2 6v6h-3v-2H6v2H3zM3 13h18M6.500 15h.2M17.300 15h.2",
	sliders:
		"M4 7h9m5 0h2M4 17h2m5 0h9M13 4.500v5M18 4.500v5M6 14.500v5M11 14.500v5M13 4.500h5v5h-5zM6 14.500h5v5H6z",
	help: "M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20M9 9.300a3 3 0 1 1 4.500 2.600q-1.500.9-1.500 2.300M12 17.500h.01",
	cup: "M4 8h12v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4zM16 10h2a2.500 2.500 0 0 1 0 5h-2M8 2.500q-1 1.300 0 2.500M12 2.500q-1 1.300 0 2.500",
	ahead: "M12 21V4m-6.500 6.500L12 4l6.500 6.500",
	back: "M12 3v17m-6.500-6.500L12 20l6.500-6.500",
	brake:
		"M12 19a7 7 0 1 0 0-14 7 7 0 0 0 0 14M12 8.500v4M12 15.500h.01M3.500 6a10.500 10.500 0 0 0 0 12M20.500 6a10.500 10.500 0 0 1 0 12",
	star: "m12 2.800 2.900 5.900 6.500.900-4.700 4.600 1.100 6.500L12 17.600l-5.800 3.100 1.100-6.500L2.600 9.600l6.500-.900z",
	lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3",
	book: "M12 6q-3-2-8-2v14q5 0 8 2 3-2 8-2V4q-5 0-8 2v14",
	flag: "M6 21V4q4-2 7 0t6 0v9q-3 2-6 0t-7 0",
	night:
		"M20.5 14.5A9 9 0 0 1 9.5 3.4a9 9 0 1 0 11 11.1ZM16 2v6m-3-3h6m2 3v4m-2-2h4",
	exam: "M7 5H4v16h16V5h-3M8 3h8v4H8zM8 14l3 3 6-7",
	practice: "M3 19h18M5 18l5-14h4l5 14M8 10h8m-9 4h10",
	instructor:
		"M3 11v-1a9 9 0 0 1 18 0v5a5 5 0 0 1-5 5h-4M3 11h4v6H5a2 2 0 0 1-2-2zM21 11h-4v6h3M10 19h4v2h-4z",
	replay: "M3 11a9 9 0 1 1 2.6 7M3 5v6h6m1-3v8l6-4z",
	wiper: "M3 7Q12 1 21 7l-4 12Q12 16 7 19zM12 18l6-10M9 10l10 4",
	rain: "M6 14a4 4 0 1 1 0-8A6 6 0 0 1 17 7a4 4 0 1 1 1 7M7 17l-1 3m6-4-1 3m6-2-1 3",
	overcast: "M6 18a5 5 0 1 1 0-10 6 6 0 0 1 11 1 4.5 4.5 0 1 1 1 9z",
	sun: "M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1",
	left: "M21 9h-9V4l-9 8 9 8v-5h9z",
	right: "M3 9h9V4l9 8-9 8v-5H3z",
	warning: "m12 3 10 17H2zM12 10v4m0 3h.01",
	beam: "M12 5Q22 5 22 12T12 19Q9 12 12 5M3 10l5-3m-5 8 5-3m-5 8 5-3",
	fog: "M12 5Q2 5 2 12T12 19Q15 12 12 5M16 7h6m-6 5h6m-6 5h6M19 4q-3 5 0 8t0 8",
	path: "M3 21 9 3m12 18L15 3M12 5V3m0 7V8m0 7v-2m0 8v-3",
	corner: "M18 20v-7a7 7 0 0 0-7-7H4m5 5L4 6l5-5",
	down: "m6 9 6 6 6-6",
	wheel:
		"M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0M3 10h18M5 11l5 3 2 7 2-7 5-3M11 12h2",
	keys: "M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2M6 9h.2M10 9h.2M14 9h.2M18 9h.2M6 12h.2M10 12h.2M14 12h.2M18 12h.2M8 15h8",
	mute: "M3 9h4l5-5v16l-5-5H3zM16 10l5 5m0-5-5 5",
	volume: "M3 9h4l5-5v16l-5-5H3zM16 9q3 3 0 6M19 5q6 7 0 14",
	reset: "M3 11a9 9 0 1 1 2 7M3 4v7h7",
	pause: "M7 5h3v14H7zM14 5h3v14h-3z",
	previous: "M19 5v14L8 12zM5 5v14",
	next: "M5 5v14l11-7zM19 5v14",
	play: "M6 4v16l13-8z",
	window: "M3 17V8q0-3 3-3h8l7 8v5H3zM3 14h18M8 14V5",
	seat: "M6 4h3q2 0 2 2v3H6q-2 0-2-2V6q0-2 2-2M5 12l2 7h12l1-3H10l-1-4z",
	orbit: "M7 7a6 6 0 1 1 10 0M8 18c-9-1-8-7-1-8m10 0c8 2 6 8-4 8H8m3-3-3 3 3 3",
	mouse: "M5 9a7 7 0 1 1 14 0v6a7 7 0 0 1-14 0zM12 6v4",
	undo: "M3 6v6h6M3 12l6-6a7 7 0 1 1 1 12",
	close: "M5 5l14 14M19 5 5 19",
	zoom: "M10.500 17a6.500 6.500 0 1 0 0-13 6.500 6.500 0 0 0 0 13M15.300 15.300 21 21M10.500 7.800v5.400M7.800 10.500h5.400",
	map: "M3 6.500 9 4l6 2.500L21 4v13.500L15 20l-6-2.500L3 20zM9 4v13.500M15 6.500V20",
};
export const icon = (name: string) =>
	`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
export function icons() {
	document.querySelectorAll<HTMLElement>("[data-icon]").forEach((i) => {
		i.innerHTML = icon(i.dataset.icon ?? "");
	});
}
