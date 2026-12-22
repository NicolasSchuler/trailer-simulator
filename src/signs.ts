// Road signs as pictures for instructions. A student already knows their
// language: blue tells you what to do, a red triangle warns, red means stop.
const white = "#fff",
	blue = "#1f6bd0",
	red = "#d6342b",
	black = "#14181c";

const disc = (inside: string, fill = blue) =>
	`<circle cx="24" cy="24" r="22.5" fill="${fill}" stroke="${white}" stroke-width="2"/>${inside}`;
const ring = (inside: string) =>
	`<circle cx="24" cy="24" r="20.5" fill="${white}" stroke="${red}" stroke-width="6"/>${inside}`;
const triangle = (inside: string) =>
	`<path d="M24 5.5 44.5 41h-41z" fill="${white}" stroke="${red}" stroke-width="5.5" stroke-linejoin="round"/><g transform="translate(4.6 6.2) scale(.81)">${inside}</g>`;
const plate = (inside: string, fill = blue, edge = white) =>
	`<rect x="2.5" y="2.5" width="43" height="43" rx="5" fill="${fill}" stroke="${edge}" stroke-width="2"/>${inside}`;
const shape = (d: string, fill = white) => `<path d="${d}" fill="${fill}"/>`;
const line = (d: string, width = 3, colour = black) =>
	`<path d="${d}" fill="none" stroke="${colour}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const turned = (inside: string, degrees: number) =>
	`<g transform="rotate(${degrees} 24 24)">${inside}</g>`;
const mirrored = (inside: string) =>
	`<g transform="matrix(-1 0 0 1 48 0)">${inside}</g>`;
const text = (value: string, y: number, size: number, fill: string) =>
	`<text x="24" y="${y}" fill="${fill}" font-size="${size}" font-weight="750" text-anchor="middle" letter-spacing="-.3">${value}</text>`;

const arrow = shape("M24 8.5 34.5 20h-7v19h-7V20h-7z");
const curved = shape(
	"M14 38V26.5C14 20 18.500 16 24.500 16H27V9.500L38 19.500 27 29.500V23h-2.500C22.300 23 21 24.300 21 26.500V38z",
);
// The wheel seen by the driver, with the mark at the top of its rim, and which
// way that mark has to go.
const amber = "#ffbf48";
const rim = (inside: string) =>
	`<g transform="rotate(42 24 27.5)"><circle cx="24" cy="27.5" r="9.8" fill="none" stroke="${white}" stroke-width="3.4"/>${line("M15 27.500h18M24 28v8", 3, white)}<circle cx="24" cy="27.5" r="3.2" fill="${white}"/>${line("M22.300 17.800h3.400", 3.6, amber)}</g>${inside}`;
const turning = rim(
	`${line("M11.200 17.200A16.300 16.300 0 0 1 32.500 13.700", 3.2, white)}${shape("M40.200 19.800 31.400 18.600 35.900 10.400z")}`,
);
// The coupling over the tow ball, seen from the side.
const ball = `<circle cx="20" cy="29.5" r="4.8" fill="${white}"/>${line("M20 34v4.500M14.500 39h11", 3, white)}`;
const cup = (lift: number) =>
	`<g transform="translate(0 ${-lift})">${line("M12.300 30v-2.500a7.700 7.700 0 0 1 15.400 0V30M28 24.500h10.500", 3.6, white)}</g>`;
const bend = `${line("M20.500 38V32q0-3.500 3.200-5.300t3.200-4.700", 3.4)}${shape("M26.900 15 31 22.500H22.800z", black)}`;
const rear = (x: number, y: number, size = 1) =>
	`<g transform="translate(${x} ${y}) scale(${size})">${shape("M-5.500-1-4-6h8l1.500 5 1 1.200V5h-2.600V3.500h-7.800V5h-2.600V.2z", black)}</g>`;

const signs = {
	ahead: disc(arrow),
	back: disc(turned(arrow, 180)),
	steerRight: disc(turning),
	steerLeft: disc(mirrored(turning)),
	turnRight: disc(curved),
	backLeft: disc(turned(curved, 180)),
	couple: disc(`${ball}${cup(0)}`),
	uncouple: disc(`${ball}${cup(8.5)}`),
	look: disc(
		`${line("M8.500 24.500Q24 9.500 39.500 24.500 24 39.500 8.500 24.500z", 3.2, white)}<circle cx="24" cy="24.500" r="5.200" fill="${white}"/>`,
	),
	centre: disc(
		`<circle cx="24" cy="24" r="12.500" fill="none" stroke="${white}" stroke-width="3.500"/>${line("M12 24h8m8 0h8M24 28v8", 3.5, white)}<circle cx="24" cy="24" r="3.800" fill="${white}"/>${shape("M24 5.500 27.800 11h-7.600z")}`,
	),
	mirrors: disc(
		`${shape("M10 17.500q0-3 3-3h20q5 0 5 5v8q0 5-5 5H16q-6 0-6-6z")}${shape("M14 28.500l6-10h4l-4 10zM27 28.500l-1-10h4l4 10z", blue)}`,
	),
	go: disc(arrow, "#23834f"),
	done: disc(line("M14 25l7 7 13-15", 4.5, white), "#23834f"),
	stop: `<path d="M15 2.500h18L45.500 15v18L33 45.500H15L2.500 33V15z" fill="${red}" stroke="${white}" stroke-width="2"/>${text("STOP", 28.6, 13.4, white)}`,
	caution: triangle(
		`${shape("M21.700 16h4.600l-.8 12.500h-3z", black)}<circle cx="24" cy="33" r="2.500" fill="${black}"/>`,
	),
	bendRight: triangle(bend),
	bendLeft: triangle(mirrored(bend)),
	hill: triangle(
		`${shape("M10 38h29V22.500z", black)}${line("M14 28.500 26 21", 2.6)}${shape("M30 18.500l-3.600 6-3.300-5.300z", black)}`,
	),
	wind: triangle(
		`${line("M17 37V18", 2.6)}${shape("M18 17.500l15 3.500v5l-15 3z", black)}${shape("M22.300 18.500l3.500.8v8.500l-3.500.7z")}`,
	),
	skid: triangle(
		`${rear(24, 22, 1)}${line("M20 30q-4 2 0 4t0 3M29 30q-4 2 0 4t0 3", 2.2)}`,
	),
	merge: triangle(
		`${line("M21.500 38V21M29.500 38q0-7-7-10.500", 3.4)}${shape("M21.500 14.500l4 7h-8z", black)}`,
	),
	lorry: triangle(
		`${shape("M14 21h13v12H14zM28.500 25h4l2.500 4v4h-6.500z", black)}<circle cx="18" cy="35" r="2.300" fill="${black}"/><circle cx="31" cy="35" r="2.300" fill="${black}"/>`,
	),
	distance: ring(
		`${rear(15, 25, 0.82)}${rear(33, 25, 0.82)}${line("M12 34h24M15 31.500 12 34l3 2.500M33 31.500l3 2.500-3 2.500", 1.8)}`,
	),
	parking: plate(
		shape(
			"M16 10h10.500q8.500 0 8.500 8t-8.500 8H22.500v12H16zM22.500 15.500v5H26q3 0 3-2.500t-3-2.500z",
		),
	),
	motorway: plate(
		`${shape("M20.500 9h2l-1 30H11zM25.500 9h2L37 39H26.500z")}${shape("M8 19.500h32v3.500H8z", blue)}${shape("M8 20.300h32v2H8z")}`,
	),
	village: `<rect x="2.500" y="9" width="43" height="30" rx="4" fill="#ffcf2f" stroke="${black}" stroke-width="2"/>${shape("M8 34V25l5-4 5 4v-9l3-6 3 6v7h4l5-4 7 5v10z", black)}`,
} as const;
export type SignName = keyof typeof signs;

const frame = (inside: string) =>
	`<svg viewBox="0 0 48 48" aria-hidden="true">${inside}</svg>`;
export const sign = (name: SignName) => frame(signs[name]);
export const limitSign = (speed: number) =>
	frame(ring(text(String(speed), 31.2, speed > 99 ? 16 : 21, black)));
