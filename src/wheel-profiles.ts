import type { Action } from "./actions.ts";
import { t } from "./language.ts";
import type { LeverGear, Mapping, Press } from "./wheel.ts";

// Steering wheels by USB vendor and product id, with the rotation from stop to
// stop where the maker or its Linux driver fixes one. Wheel bases that let the
// owner choose have none, so the driver matches the picture instead.
// Sources: SDL (SDL_joystick.c), Linux (hid-ids.h, hid-lg4ff), new-lg4ff,
// hid-tmff2, hid-fanatecff, universal-pidff, Oversteer, Logitech product pages.
const models: Record<string, readonly [name: string, rotation?: number]> = {
	"046d:c24f": ["Logitech G29", 900],
	"046d:c260": ["Logitech G29", 900],
	"046d:c261": ["Logitech G920", 900],
	"046d:c262": ["Logitech G920", 900],
	"046d:c266": ["Logitech G923", 900],
	"046d:c267": ["Logitech G923", 900],
	"046d:c26d": ["Logitech G923", 900],
	"046d:c26e": ["Logitech G923", 900],
	"046d:c268": ["Logitech PRO wheel", 1080],
	"046d:c269": ["Logitech PRO wheel", 1080],
	"046d:c272": ["Logitech PRO wheel", 1080],
	"046d:c294": ["Logitech wheel"],
	"046d:c295": ["Logitech MOMO Force", 270],
	"046d:c298": ["Logitech Driving Force Pro", 900],
	"046d:c299": ["Logitech G25", 900],
	"046d:c29a": ["Logitech Driving Force GT", 900],
	"046d:c29b": ["Logitech G27", 900],
	"046d:c29c": ["Logitech Speed Force Wireless", 270],
	"046d:ca03": ["Logitech MOMO Racing", 270],
	"044f:b65d": ["Thrustmaster wheel"],
	"044f:b65e": ["Thrustmaster T500 RS", 1080],
	"044f:b664": ["Thrustmaster TX", 900],
	"044f:b669": ["Thrustmaster TX", 900],
	"044f:b668": ["Thrustmaster T80", 240],
	"044f:b66a": ["Thrustmaster T80", 240],
	// The T-GT II reports the same id as the T300.
	"044f:b66d": ["Thrustmaster T300 RS", 1080],
	"044f:b66e": ["Thrustmaster T300 RS", 1080],
	"044f:b66f": ["Thrustmaster T300 RS", 1080],
	"044f:b677": ["Thrustmaster T150", 1080],
	"044f:b67f": ["Thrustmaster TMX", 900],
	"044f:b689": ["Thrustmaster TS-PC Racer", 1080],
	"044f:b691": ["Thrustmaster TS-XW", 1080],
	"044f:b692": ["Thrustmaster TS-XW", 1080],
	"044f:b696": ["Thrustmaster T248", 900],
	"0eb7:0001": ["Fanatec ClubSport V2", 900],
	"0eb7:0004": ["Fanatec ClubSport V2.5", 900],
	"0eb7:0005": ["Fanatec CSL Elite", 1080],
	"0eb7:0006": ["Fanatec Podium DD1"],
	"0eb7:0007": ["Fanatec Podium DD2"],
	"0eb7:0011": ["Fanatec CSR Elite", 900],
	"0eb7:0020": ["Fanatec CSL DD"],
	"0eb7:0197": ["Fanatec Porsche wheel", 900],
	"0eb7:038e": ["Fanatec ClubSport"],
	"0eb7:0e03": ["Fanatec CSL Elite", 1080],
	"346e:0000": ["Moza R16 or R21"],
	"346e:0010": ["Moza R16 or R21"],
	"346e:0002": ["Moza R9"],
	"346e:0012": ["Moza R9"],
	"346e:0004": ["Moza R5"],
	"346e:0014": ["Moza R5"],
	"346e:0005": ["Moza R3"],
	"346e:0015": ["Moza R3"],
	"346e:0006": ["Moza R12"],
	"346e:0016": ["Moza R12"],
	"0483:0522": ["Simagic Alpha"],
	"3670:0500": ["Simagic Alpha EVO Sport"],
	"3670:0501": ["Simagic Alpha EVO"],
	"3670:0502": ["Simagic Alpha EVO Pro"],
	"0f0d:00a4": ["Hori Racing Wheel Apex", 270],
	"3416:0301": ["Cammus C5", 1080],
	"3416:0302": ["Cammus C12"],
	"2433:f300": ["Asetek Invicta"],
	"2433:f301": ["Asetek Forte"],
	"2433:f303": ["Asetek La Prima"],
	"2433:f306": ["Asetek Tony Kanaan"],
	"16d0:0d5a": ["Simucube 1"],
	"16d0:0d5f": ["Simucube 2 Ultimate"],
	"16d0:0d60": ["Simucube 2 Pro"],
	"16d0:0d61": ["Simucube 2 Sport"],
	"0483:a355": ["VRS DirectForce Pro"],
	"1209:ffb0": ["OpenFFBoard"],
	"045b:59d7": ["FFBeast wheel"],
	"1fc9:804c": ["SimXperience AccuForce"],
	"10f5:7077": ["Turtle Beach VelocityOne Race"],
	"11ff:3245": ["PXN V10"],
	"11ff:1212": ["PXN V12"],
	"11ff:1112": ["PXN V12 Lite"],
	"11ff:1211": ["PXN V12 Lite"],
	"11ff:2141": ["Lite Star GT987"],
	"36e6:400f": ["PXN VD6"],
	"0079:1864": ["PXN V900"],
};
// Until the maker's software has switched them over, these report a reduced
// wheel shared by many models.
const startUp = ["046d:c294", "044f:b65d"];

// Vendor and product as "046d:c24f", whichever way the browser writes them:
// Chromium "Name (Vendor: 046d Product: c24f)", Firefox "046d-c24f-Name",
// Safari "46d-c24f-Name". Anything else is matched by its whole description.
export function deviceKey(id: string) {
	const ids =
		/Vendor: ([0-9a-f]{4}) Product: ([0-9a-f]{4})/i.exec(id) ??
		/^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(id);
	return ids
		? `${ids[1].padStart(4, "0")}:${ids[2].padStart(4, "0")}`.toLowerCase()
		: id.trim().slice(0, 80);
}
const model = (key: string) =>
	Object.hasOwn(models, key) ? models[key] : undefined;
export const isKnownWheel = (key: string) => !!model(key);
export const knownRotation = (key: string) => model(key)?.[1];
export const inStartUpMode = (key: string) => startUp.includes(key);

// A short name for messages. The text comes from the device, so only ever show
// it as text.
export function deviceName(id: string) {
	const key = deviceKey(id);
	const known = model(key);
	if (known) return t(known[0]);
	if (/xinput|xbox/i.test(id))
		return t(/wheel/i.test(id) ? "Xbox steering wheel" : "Xbox controller");
	if (key.startsWith("054c:")) return t("PlayStation controller");
	const name = id
		.replace(/\((?:STANDARD GAMEPAD|Vendor:).*$/i, "")
		.replace(/^[0-9a-f]{1,4}-[0-9a-f]{1,4}-/i, "")
		.replace(/\s+/g, " ")
		.trim();
	return name.slice(0, 40) || t("Controller");
}

type Buttons = Partial<Record<Action, Press>>;

// The Xbox layout, which browsers also apply to other standard gamepads.
export const gamepadButtons: Buttons = {
	brake: { button: 0 },
	driverView: { button: 1 },
	creep: { button: 2 },
	lean: { button: 3 },
	mirrorLeft: { button: 4 },
	mirrorRight: { button: 5 },
	parkingBrake: { button: 8 },
	pause: { button: 9 },
	restartEngine: { button: 11 },
	gearUp: { button: 12 },
	gearDown: { button: 13 },
	signalLeft: { button: 14 },
	signalRight: { button: 15 },
};

// The G25, G27, G29 and the G923 for PlayStation share one layout: steering,
// clutch, throttle and brake are the HID axes X, Y, Z and Rz, and the pedals
// rest at +1. Measured in browsers and games with a G29 and a G923. For the
// G25 and G27 it follows from their Linux driver and report format.
const g25 = "046d:c299";
const g27 = "046d:c29b";
const modern = ["046d:c24f", "046d:c266"];
const logitechButtons: Buttons = {
	gearUp: { button: 4 },
	gearDown: { button: 5 },
	signalRight: { button: 6 },
	signalLeft: { button: 7 },
	mirrorRight: { button: 10 },
	mirrorLeft: { button: 11 },
	parkingBrake: { button: 0 },
	beam: { button: 1 },
	hazards: { button: 2 },
	walkAround: { button: 3 },
	rewind: { button: 8 },
	pause: { button: 9 },
};
const modernButtons: Buttons = {
	cruise: { button: 19 },
	wipers: { button: 21 },
	restartEngine: { button: 23 },
};
const logitechGears: Record<LeverGear, Press> = {
	1: { button: 12 },
	2: { button: 13 },
	3: { button: 14 },
	4: { button: 15 },
	5: { button: 16 },
	6: { button: 17 },
	R: { button: 18 },
};

// Number of axes tells how the browser counts them. With 10, an axis has the
// position of its HID usage and the D-pad is a hat on the last one (Chromium
// on Windows and macOS, Firefox on Windows). With 6, they follow each other
// and the D-pad takes two (Linux). Other browsers go through the setup.
function dpad(axes: number): Buttons {
	const switches =
		axes === 10
			? [0, 2, 4, 6].map((step): Press => ({ hat: 9, step }))
			: [
					{ axis: 5, rest: 0, end: -1 },
					{ axis: 4, rest: 0, end: 1 },
					{ axis: 5, rest: 0, end: 1 },
					{ axis: 4, rest: 0, end: -1 },
				];
	const [driverView, lookRight, lean, lookLeft] = switches;
	return { driverView, lookRight, lean, lookLeft };
}
export function preset(id: string, axes: number): Mapping | undefined {
	const key = deviceKey(id);
	const recent = modern.includes(key);
	if (!recent && key !== g25 && key !== g27) return undefined;
	const brake = axes === 10 ? 5 : axes === 6 ? 3 : 0;
	if (!brake) return undefined;
	return {
		rotation: knownRotation(key),
		steer: { axis: 0, rest: 0, end: 1 },
		accelerator: { axis: 2, rest: 1, end: -1 },
		brake: { axis: brake, rest: 1, end: -1 },
		clutch: { axis: 1, rest: 1, end: -1 },
		buttons: {
			...logitechButtons,
			...dpad(axes),
			...(recent && modernButtons),
		},
		// The reverse switch of the G27 is not documented well enough.
		...(key !== g27 && { gears: logitechGears }),
	};
}

const xbox = t(
	"A,B,X,Y,Left bumper,Right bumper,Left trigger,Right trigger,View,Menu,Left stick,Right stick,D-pad up,D-pad down,D-pad left,D-pad right,Guide",
).split(",");
const logitech = t(
	"Cross,Square,Circle,Triangle,Right paddle,Left paddle,R2,L2,Share,Options,R3,L3,Shifter 1,Shifter 2,Shifter 3,Shifter 4,Shifter 5,Shifter 6,Shifter R,Plus,Minus,Dial right,Dial left,Enter,PS",
).split(",");
const directions = ["up", "right", "down", "left"];

// What the driver would call a switch.
export function pressName(press: Press, id = "", standard = false) {
	if ("hat" in press) return t`D-pad ${directions[press.step >> 1]}`;
	const key = deviceKey(id);
	const older = key === g25 || key === g27;
	const recent = modern.includes(key);
	if ("axis" in press) {
		const { axis, rest, end } = press;
		const forth = end > rest;
		// The D-pad of a Logitech wheel on Linux.
		if ((older || recent) && axis === 4)
			return t`D-pad ${forth ? "right" : "left"}`;
		if ((older || recent) && axis === 5)
			return t`D-pad ${forth ? "down" : "up"}`;
		return t`Lever ${axis + 1} ${forth ? "forward" : "back"}`;
	}
	const { button } = press;
	const paddle = button === 4 || button === 5;
	const names = standard ? xbox : recent || (older && paddle) ? logitech : [];
	return names[button] ?? t`Button ${button + 1}`;
}
