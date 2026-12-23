import type { Course } from "./course.ts";
import { texts } from "./language.ts";
import type { Scene } from "./lesson-diagram.ts";
import { jackknifed } from "./parking.ts";
import { isRoad } from "./road-drive.ts";
import type { SignName } from "./signs.ts";

// What each exercise teaches, in words a nervous beginner can follow. The
// physical claims are checked against the rig model in tests/teaching.test.ts,
// the traffic rules against StVO §§ 3, 4, 7, 7a, 17 and 18 with signs 310 and
// 450, StVZO § 44 and the German practical test guide (August 2024).

export interface Step {
	act: string;
	look: string;
	sign?: SignName; // the sign that the coach shows at this moment
}
interface Answer {
	text: string;
	because: string;
	right?: true;
}
interface Lesson {
	goal: string;
	picture: { title: string; text: string };
	steps: readonly Step[];
	why: string;
	remember: string;
	mistake: { slip: string; looks: string; fix: string };
	check: { question: string; answers: readonly Answer[] };
	how: Scene; // picture beside the steps
	because?: Scene; // picture beside the longer why
}

// A number and its unit stay on one line, wherever these words are shown.
const together = <T extends object>(words: T): T =>
	JSON.parse(
		JSON.stringify(texts(words)).replace(
			/(\d) (?=(?:c?m|km\/h|kg)\b)/g,
			"$1\u00a0",
		),
	);

// The memory line for coupling, tied to the tasks in procedure.ts. Working
// through it in this order never breaks the sequence of the checklist.
export const fiveLs = [
	{ word: "Lock", tasks: ["Check coupling lock"] },
	{ word: "Leash", tasks: ["Attach breakaway cable"] },
	{
		word: "Legs",
		tasks: ["Raise and secure jockey wheel", "Stow wheel chocks"],
	},
	{ word: "Lead", tasks: ["Connect electrics"] },
	{ word: "Lights", tasks: ["Check trailer lights"] },
] as const;

export const lessons = together<Record<Course, Lesson>>({
	point: {
		goal: "Reverse so that the trailer's tail swings left. Stop while the bend is still small.",
		picture: {
			title: "Your hand is the trailer's tail",
			text: "Hold the steering wheel at the very bottom. When you reverse, the trailer's tail goes the same way as your hand. Hand to the left, tail to the left.",
		},
		steps: [
			{
				act: "Put one hand at the bottom of the wheel.",
				look: "The rig stands still and straight.",
				sign: "centre",
			},
			{
				act: "Steer right, so that your hand moves left.",
				look: "About a third of a turn is enough.",
				sign: "steerRight",
			},
			{
				act: "Reverse at a crawl.",
				look: "Left mirror: you see more and more of the trailer's side.",
				sign: "back",
			},
			{
				act: "Stop at the cones.",
				look: "The bend is there, but still small.",
				sign: "stop",
			},
		],
		why: "The tow ball sits behind the car's rear wheels. When you steer right in reverse, the ball moves right and takes the trailer's nose with it. The trailer turns on its own wheels like a compass needle, so its tail goes left.",
		remember: "Hand left, tail left. Hand right, tail right.",
		mistake: {
			slip: "Too much steering, too much speed",
			looks:
				"The bend races past 17° and keeps growing, even with straight wheels.",
			fix: "Stop, pull forward a little and try again with half the steering.",
		},
		check: {
			question:
				"You wanted the trailer's tail to go left, but it goes right. What happened?",
			answers: [
				{
					text: "You reversed too slowly.",
					because:
						"Slow is good. Speed does not choose the direction. The tow ball does.",
				},
				{
					text: "Your hand at the bottom of the wheel went right.",
					right: true,
					because:
						"The ball went left and took the trailer's nose with it, so the tail went right. Pull forward and start again with your hand to the left.",
				},
				{
					text: "The trailer's wheels steered by themselves.",
					because:
						"They can't. They only roll. The tow ball pushes the nose to one side, and the tail goes to the other.",
				},
			],
		},
		how: "hand",
		because: "pivot",
	},
	recover: {
		goal: "Pull forward until car and trailer are straight again.",
		picture: {
			title: "A broom hanging from your hand",
			text: "Hold a broom by its end and let it hang. Push it aside, and it comes back to straight by itself. A trailer that you pull does the same, so there is nothing to steer.",
		},
		steps: [
			{
				act: "Centre the steering wheel.",
				look: "The mark on the wheel is at the top.",
				sign: "centre",
			},
			{
				act: "Check ahead, then drive off slowly.",
				look: "The way in front is clear.",
				sign: "ahead",
			},
			{
				act: "Keep your hands still and let the metres work.",
				look: "Both mirrors: the trailer slides back behind the car.",
				sign: "mirrors",
			},
			{
				act: "Stop at the front cones.",
				look: "Both mirrors show the same strip of trailer.",
				sign: "stop",
			},
		],
		why: "The car now pulls the trailer by its nose. The trailer's wheels can only roll, so they line up behind the car. Reversing does the opposite and makes every bend bigger.",
		remember: "Two metres forward halve the bend. Two metres back double it.",
		mistake: {
			slip: "Steering while you pull forward",
			looks: "The trailer is straight, but the car points across the lane.",
			fix: "Centre the wheel first. Then keep your hands still.",
		},
		check: {
			question:
				"You pull forward with the wheel straight. The bend shrinks fast at first, then slower and slower. Why?",
			answers: [
				{
					text: "The trailer's wheels need time to warm up.",
					because:
						"They only roll, warm or cold. What counts is how far the ball pulls the trailer's nose to the side.",
				},
				{
					text: "The straighter it is, the less the ball pulls it round.",
					right: true,
					because:
						"Every two metres take away about half of what is left. That is why the last few degrees need the most patience.",
				},
				{
					text: "You have to steer for the last bit.",
					because:
						"Then the car points across the lane. Keep the wheel still, give it a few more metres, and the rest goes by itself.",
				},
			],
		},
		how: "pendulum",
		because: "double",
	},
	straight: {
		goal: "Reverse in a straight line and stop with the trailer's wheels between the markers.",
		picture: {
			title: "A broom standing on your palm",
			text: "Stand a broom upright on your palm. It tips slowly at first, then faster and faster, so you move your hand under it early and gently. In reverse, the trailer is the broom and the tow ball is your palm.",
		},
		steps: [
			{
				act: "Compare both mirrors before you set off.",
				look: "One shows a little more of the trailer. It never waits quite straight.",
				sign: "mirrors",
			},
			{
				act: "Reverse at a crawl and steer a little towards that mirror.",
				look: "Act on the first centimetres.",
				sign: "back",
			},
			{
				act: "Centre the wheel as soon as the trailer comes back.",
				look: "The strips are getting equal again.",
				sign: "centre",
			},
			{
				act: "Stop with the trailer's wheels between the markers.",
				look: "Car and trailer are parallel to the kerb.",
				sign: "stop",
			},
		],
		why: "The car pushes the trailer by its nose, so every small angle grows by itself. Even with straight wheels it doubles about every two metres. Short trailers react fastest, just as a pencil is harder to balance than a broom.",
		remember: "More trailer in one mirror? Steer towards that mirror.",
		mistake: {
			slip: "Waiting, then steering a lot",
			looks: "The rig snakes, and every swing is bigger than the last.",
			fix: "Stop, pull forward until it is straight, then correct earlier and less.",
		},
		check: {
			question:
				"In reverse, the left mirror slowly shows more of the trailer. What do you do?",
			answers: [
				{
					text: "Wait and see if it gets worse.",
					because:
						"It will. The bend doubles about every two metres, so the earliest correction is also the smallest.",
				},
				{
					text: "Steer a little to the right.",
					because:
						"That sends the tail even further left. In reverse the tail goes against the top of the wheel.",
				},
				{
					text: "Steer a little to the left, now.",
					right: true,
					because:
						"The tail is falling to the left, so you move the tow ball under it, like your palm under the broom.",
				},
			],
		},
		how: "broom",
		because: "double",
	},
	forward: {
		goal: "Turn right and bring the trailer round without touching the kerb.",
		picture: {
			title: "A dog on a short lead",
			text: "Walk round a corner with your dog on a short lead. You go the wide way, and the dog takes the short cut. Your trailer does the same. German even has a word for this path: Hundekurve, the dog curve.",
		},
		steps: [
			{
				act: "Slow down, check your mirrors and signal right.",
				look: "Is anyone beside you on the right?",
				sign: "mirrors",
			},
			{
				act: "Drive further in than with the car alone, then turn.",
				look: "The start of the kerb on your right.",
				sign: "ahead",
			},
			{
				act: "Keep turning and leave room for the trailer.",
				look: "Right mirror: the gap between its wheel and the kerb.",
				sign: "steerRight",
			},
			{
				act: "Straighten up and drive on.",
				look: "The trailer is straight behind you.",
				sign: "centre",
			},
		],
		why: "The tow ball pulls the trailer's nose along the car's path. The trailer's wheels only follow the nose, so they take a tighter curve. In this turn they pass the kerb about 70 cm closer than the car's rear wheel.",
		remember: "Car wide, trailer tight.",
		mistake: {
			slip: "Turning as early as with the car alone",
			looks: "The car is round, but the trailer's wheel climbs the kerb.",
			fix: "Drive about a metre further before you turn.",
		},
		check: {
			question:
				"You take the same right turn with a longer trailer. What changes?",
			answers: [
				{
					text: "Its wheels cut the corner even more.",
					right: true,
					because:
						"A longer lead means a bigger short cut. Drive further in before you turn.",
				},
				{
					text: "Nothing. A trailer follows the car's tracks.",
					because:
						"It always runs further inside. The longer the way from the tow ball to its wheels, the more it cuts in.",
				},
				{
					text: "It cuts in less, because it is heavier.",
					because:
						"Weight does not matter here. The distance from the tow ball to the trailer's wheels does.",
				},
			],
		},
		how: "shortcut",
		because: "dog",
	},
	prepare: {
		goal: "Check the whole rig once. At least one thing is wrong with it, so find it before the road does.",
		picture: {
			title: "A seesaw on wheels",
			text: "A trailer is a seesaw, and its wheels are the middle. Heavy things at the back lift the front, and then the trailer starts to sway. Put them low and over the wheels, so that the front presses lightly on the tow ball.",
		},
		steps: [
			{
				act: "Walk round once, like a pilot before take-off.",
				look: "Tyres, wheel bolts, load, doors.",
			},
			{
				act: "Stop at the hitch.",
				look: "Lock closed, cable on, plug in, jockey wheel up.",
			},
			{
				act: "Switch on each lamp, then look at it.",
				look: "Front, back, left, right, brake, reverse, fog.",
			},
			{
				act: "Sit down and get ready.",
				look: "Seat first, then mirrors, then belt.",
			},
		],
		why: "From your seat you see almost nothing of the trailer. It hides the car's rear lamps, so its own lamps are the only sign that you brake or turn. A soft tyre or a loose load is easy to fix here and dangerous at 80 km/h.",
		remember: "One lap, one look at every lamp, then sit down.",
		mistake: {
			slip: "Ticking a lamp without looking at it",
			looks: "The switch is on, one lamp stays dark, and nobody tells you.",
			fix: "Switch on, walk round, look. Only then decide.",
		},
		check: {
			question:
				"You load a heavy machine at the very back of the trailer. What happens on the road?",
			answers: [
				{
					text: "Nothing, as long as the total weight is allowed.",
					because:
						"The place matters too. The same load can run calmly over the wheels and sway at the back.",
				},
				{
					text: "The front gets light and the trailer sways more easily.",
					right: true,
					because:
						"It is a seesaw. Move the machine over the trailer's wheels and tie it down there.",
				},
				{
					text: "It runs more calmly, because the weight is far from the car.",
					because:
						"The other way round. Weight at the back swings like a hammer and lifts the front.",
				},
			],
		},
		how: "lap",
		because: "seesaw",
	},
	couple: {
		goal: "Bring the ball to the coupling, connect everything in order, then test the brakes.",
		picture: {
			title: "Five L's, from the ball to the lamps",
			text: "Lock: the coupling grips the ball. Leash: the breakaway cable is on. Legs: jockey wheel up, chocks away. Lead: the plug is in. Lights: every lamp works.",
		},
		steps: [
			{
				act: "Reverse slowly and stop just short of the coupling.",
				look: "Line up the ball early. Get out and check if you are unsure.",
			},
			{
				act: "Trailer brake off, then close the coupling on the ball.",
				look: "It sits around the ball, not on top of it.",
			},
			{
				act: "Go through the five L's.",
				look: "Lock, leash, legs, lead, lights.",
			},
			{
				act: "Look at the trailer's brakes, then test them.",
				look: "At walking pace, brake once and firmly.",
			},
		],
		why: "Each L stops one thing that can go wrong on the road. If the coupling ever opens, the leash pulls the trailer's brake on, like the safety cord on a treadmill. Without the lead, nobody behind you sees you brake.",
		remember: "Lock, leash, legs, lead, lights.",
		mistake: {
			slip: "Trusting the click",
			looks:
				"The coupling sits on top of the ball instead of around it, and looks closed.",
			fix: "Check the indicator on the coupling. Then lift the drawbar: the car's tail must come up with it.",
		},
		check: {
			question:
				"On the road, the coupling jumps off the ball. What does the breakaway cable do?",
			answers: [
				{
					text: "It pulls the trailer's brake on, then it tears off.",
					right: true,
					because:
						"The trailer brakes itself to a stop. The German name says it: Abreißseil, the cable that tears off.",
				},
				{
					text: "It holds the trailer until you find a place to stop.",
					because:
						"It is far too thin for that. Its only job is to pull the brake on, and then it may tear.",
				},
				{
					text: "It keeps the trailer's lights working.",
					because:
						"That is the job of the lead. The leash is there for the brake.",
				},
			],
		},
		how: "links",
		because: "leash",
	},
	corner: {
		goal: "Ask for a spotter and look round. Then reverse round the corner to the left and stop parallel, less than 1 m from the right kerb.",
		picture: {
			title: "A pocket knife",
			text: "Car and trailer fold like a pocket knife. A little steering starts to fold it, and steering after the trailer holds it half open. If you wait too long, it closes, and only pulling forward opens it again.",
		},
		steps: [
			{
				act: "Point it: steer right, and the trailer goes left.",
				look: "Left mirror: the tail moves into the opening.",
				sign: "steerRight",
			},
			{
				act: "Follow it: steer left, through the middle and on.",
				look: "The inside wheel, then the car's nose. It swings out.",
				sign: "steerLeft",
			},
			{
				act: "Straighten: keep left until both line up, then centre.",
				look: "The bend shrinks and both mirrors look alike.",
				sign: "centre",
			},
			{
				act: "Stop parallel to the kerb.",
				look: "Car and trailer are both round the corner.",
				sign: "stop",
			},
		],
		why: "In reverse the trailer goes first, and the car has to get round behind it. A bend keeps growing by itself, even with the wheel straight. So you steer left early, while the trailer is still turning in, and that holds the bend. It grows with the metres, not the seconds, so roll slowly and steer briskly.",
		remember: "Point it. Follow it. Straighten.",
		mistake: {
			slip: "Waiting too long before you steer left",
			looks: "The trailer is in the street, but the bend grows past 40°.",
			fix: "Stop early and pull forward. The test allows three of these corrections, so use them.",
		},
		check: {
			question:
				"The trailer already points into the side street, and the bend is still growing. What do you do?",
			answers: [
				{
					text: "Centre the wheel. The trailer points the right way.",
					because:
						"With a centred wheel the bend goes on growing. It doubles about every two metres.",
				},
				{
					text: "Steer left now and follow the trailer.",
					right: true,
					because:
						"Left steering brings the car round behind the trailer and holds the bend. The earlier you start, the less you need.",
				},
				{
					text: "Keep steering right until the trailer is all the way in.",
					because:
						"Right steering started the bend. More of it folds the knife faster.",
				},
			],
		},
		how: "follow",
		because: "knife",
	},
	drive: {
		goal: "Stop at the line, look both ways, turn left and pull in on the right.",
		picture: {
			title: "A train at a crossing",
			text: "Think like a train driver. The crossing is free only when your last carriage has left it. Your rig is twice as long as the car alone, and it gets going more slowly.",
		},
		steps: [
			{
				act: "Signal left and stop before the line.",
				look: "Mirrors first, then the white line.",
				sign: "stop",
			},
			{
				act: "Look left and right. When someone has crossed, look again.",
				look: "Cars, cyclists and people on foot.",
				sign: "caution",
			},
			{
				act: "Turn left when the gap fits the whole rig.",
				look: "Left mirror: the trailer cuts inside.",
				sign: "steerLeft",
			},
			{
				act: "Straighten up, signal right, then pull in.",
				look: "Right mirror and over your shoulder before you move.",
				sign: "parking",
			},
		],
		why: "A look is only true for a moment. A car at 50 km/h covers 14 m every second, and a cyclist can hide behind a parked car. Standing still gives you time to see them.",
		remember: "The gap must fit your last wheel, not your first.",
		mistake: {
			slip: "Looking while the car still rolls",
			looks: "You are over the line before you have seen the cyclist.",
			fix: "Stop completely. Then look both ways.",
		},
		check: {
			question:
				"You stand at the line and have looked both ways. Then a cyclist crosses in front of you. What now?",
			answers: [
				{
					text: "Go at once. You have already looked.",
					because:
						"That look is old. While you waited for the cyclist, a car may have come closer.",
				},
				{
					text: "Go as soon as a gap is long enough for the car.",
					because:
						"The car fits, but the trailer is still on the crossing when the next car arrives.",
				},
				{
					text: "Look both ways again, then take a gap for the whole rig.",
					right: true,
					because:
						"The picture has changed, so you need a new look. And the gap has to last until your last wheel is across.",
				},
			],
		},
		how: "train",
	},
	uncouple: {
		goal: "Leave the trailer standing safely on its own, then free the car.",
		picture: {
			title: "Climbing a ladder",
			text: "On a ladder, one hand holds on while the other one moves. Do the same here. Brake, chocks and jockey wheel hold the trailer first, and only then does the car let go.",
		},
		steps: [
			{
				act: "Secure the car.",
				look: "Parking brake on, gear in or lever at P.",
			},
			{
				act: "Secure the trailer.",
				look: "Its parking brake is on, chocks are at the wheels.",
			},
			{
				act: "Wind the jockey wheel down.",
				look: "It stands firmly on the ground.",
			},
			{
				act: "Plug out, cable off, coupling open. Then raise the drawbar.",
				look: "The coupling is clear of the ball.",
			},
		],
		why: "Once the coupling is open, nothing else holds the trailer. Even a slope that you can hardly see makes it roll. Its nose also presses down, often with 50 kg or more, so it needs the jockey wheel to stand on.",
		remember: "First it stands. Then you let go.",
		mistake: {
			slip: "Opening the coupling too early",
			looks: "The trailer rolls away, or its nose drops to the ground.",
			fix: "Brake and chocks first, then the jockey wheel, then the coupling.",
		},
		check: {
			question:
				"The trailer's parking brake is on. Why do you still put chocks at its wheels?",
			answers: [
				{
					text: "They make the coupling easier to open.",
					because:
						"They have nothing to do with the coupling. They stop the wheels from rolling.",
				},
				{
					text: "You only need them on a steep hill.",
					because:
						"A loaded trailer starts to roll on a slope that you can hardly see.",
				},
				{
					text: "If the brake slips, the chocks still hold.",
					right: true,
					because:
						"Like on a ladder, there is always a second hold before you let go.",
				},
			],
		},
		how: "stand",
	},
	country: {
		goal: "Drive smoothly through bends, hills and a village. 80 km/h is the most you may drive.",
		picture: {
			title: "A full cup of coffee",
			text: "Imagine a full cup of coffee on the dashboard. Brake early, steer gently, and nothing spills. What spills the coffee also pushes the trailer around.",
		},
		steps: [
			{
				act: "Slow down before the bend, while the road is straight.",
				look: "How tight is it, and how far can you see?",
				sign: "bendLeft",
			},
			{
				act: "Roll through it at a steady speed.",
				look: "Mirrors: the trailer stays inside your lane.",
				sign: "mirrors",
			},
			{
				act: "Before a hill, choose a lower gear.",
				look: "Downhill the engine holds you back, not the brakes.",
				sign: "hill",
			},
			{
				act: "Be down to 50 km/h at the yellow town sign.",
				look: "The limit starts at the sign, not after it.",
				sign: "village",
			},
		],
		why: "When you brake, the trailer pushes the car from behind. On a straight road you hardly notice. In a bend it pushes the car's tail sideways, just when your tyres need their grip for turning.",
		remember: "Slow in, smooth through. Keep the coffee in the cup.",
		mistake: {
			slip: "Braking in the middle of the bend",
			looks: "The car runs wide and the trailer shoves from behind.",
			fix: "Ease off gently now. Next time, finish braking before the bend.",
		},
		check: {
			question:
				"You drive 80 km/h and see a tight bend ahead. When do you brake?",
			answers: [
				{
					text: "Before the bend, while the road is still straight.",
					right: true,
					because:
						"The trailer pushes in a straight line, and all the grip is left for turning.",
				},
				{
					text: "In the bend, if it feels too fast.",
					because:
						"Then the tyres must brake and turn at the same time, while the trailer pushes the car's tail sideways.",
				},
				{
					text: "Not at all. The trailer slows you down.",
					because:
						"It does the opposite. When you slow down, its weight pushes you on.",
				},
			],
		},
		how: "coffee",
		because: "push",
	},
	motorway: {
		goal: "Join, keep your distance, stay calm beside lorries and leave again.",
		picture: {
			title: "A child on a swing",
			text: "A swaying trailer is like a child on a swing, and speed is the push. Take the push away and the swing settles. Steering against it always comes a little late, so it becomes one more push.",
		},
		steps: [
			{
				act: "Build up speed on the slip lane. Use all of it.",
				look: "Left mirror: find your gap early.",
				sign: "go",
			},
			{
				act: "Signal, look over your shoulder, move across.",
				look: "At the same speed, the gap stands still beside you.",
				sign: "merge",
			},
			{
				act: "Stay right. At 80 km/h, keep at least 40 m.",
				look: "The white posts at the roadside stand 50 m apart.",
				sign: "distance",
			},
			{
				act: "To leave, signal at the 300 m sign and brake in the exit lane.",
				look: "Your speedometer. After 80, 50 feels slow.",
				sign: "motorway",
			},
		],
		why: "Every trailer has a speed above which a small swing grows instead of fading. Heavy load at the back makes that speed lower, and wind or a passing lorry can start the swing. Slowing down brings you back below it.",
		remember: "Swaying? Foot off, hands still, slow down.",
		mistake: {
			slip: "Speeding up to pull the trailer straight",
			looks: "The next swings are even bigger than before.",
			fix: "Foot off, hold the wheel still, brake until it settles. The stronger the swing, the firmer you brake.",
		},
		check: {
			question:
				"A gust of wind hits, and the trailer starts to swing. What helps?",
			answers: [
				{
					text: "Steer against every swing.",
					because:
						"Your hands are always a little late, so each correction becomes one more push.",
				},
				{
					text: "Foot off, hold the wheel still, brake.",
					right: true,
					because:
						"Speed feeds the swing. Less speed means that every swing is smaller than the last.",
				},
				{
					text: "Accelerate to pull it straight.",
					because:
						"More speed is more push. The swings get bigger, and then it is much harder to stop them.",
				},
			],
		},
		how: "merge",
		because: "sway",
	},
	tour: {
		goal: "Drive the whole loop at your own pace: country road, village and motorway.",
		picture: {
			title: "You go where you look",
			text: "You know it from the bicycle: look at the pothole, and you hit it. Look far down the road, and your hands stay calm. A calm car makes a calm trailer.",
		},
		steps: [
			{
				act: "Look where you want to be in five seconds.",
				look: "At 80 km/h that is about 110 m ahead.",
				sign: "ahead",
			},
			{
				act: "Every few seconds, take a short look back.",
				look: "Both mirrors: is the trailer in its lane?",
				sign: "mirrors",
			},
			{
				act: "Slow down before the road asks for it.",
				look: "Bends, signs, hilltops, brake lamps far ahead.",
				sign: "caution",
			},
			{
				act: "Keep the coffee in the cup.",
				look: "The cup shows how smoothly you drive.",
				sign: "done",
			},
		],
		why: "With a trailer everything takes longer: speeding up, stopping, settling down. Looking far ahead gives you that time. From 80 km/h you roll 22 m before your foot is on the brake, and about 40 m more until you stand.",
		remember: "Eyes far, hands calm, mirrors often.",
		mistake: {
			slip: "Staring at the car in front",
			looks: "You brake late each time, and the trailer gives you a push.",
			fix: "Leave a bigger gap and look past that car, far down the road.",
		},
		check: {
			question:
				"The road goes over a hilltop. You cannot see what is behind it. How fast is right?",
			answers: [
				{
					text: "80 km/h. That is the limit.",
					because:
						"80 is the most you may drive, not a target. If a tractor is behind the hilltop, you cannot stop in time.",
				},
				{
					text: "As fast as the car in front.",
					because:
						"That driver cannot see over the hilltop either, and a car without a trailer stops and swerves more easily.",
				},
				{
					text: "Slow enough to stop within the part I can see.",
					right: true,
					because:
						"This rule works for hilltops, bends, fog and night. Never drive faster than your eyes can see.",
				},
			],
		},
		how: "eyes",
	},
});

interface Reason {
	why: string;
	hook?: string;
	scene?: Scene;
}
type Reasons = Record<string, Reason>;

const newLook: Reason = {
	why: "Someone has just crossed, so the picture has changed. Your first look is old and no longer counts.",
	hook: "Everyone gone? Look again.",
	scene: "train",
};
const signalFirst: Reason = {
	why: "You are about to move sideways with a long vehicle. The signal gives people beside and behind you time to react.",
	hook: "Mirror, signal, move.",
};
const bothInPlace: Reason = {
	why: "Car and trailer are both in place and in line. It only counts when the rig stands still.",
	hook: "Good position? Stop and enjoy it.",
};
const closingKnife: Reason = {
	why: "Car and trailer are folding like a pocket knife. Reversing closes it further, and soon even full steering cannot stop it.",
	hook: "A closing knife only opens forwards.",
	scene: "knife",
};
const aroundTheCar: Reason = {
	why: "While the trailer turns in, the front of the car swings out to the other side. A car or a cyclist may be passing right there.",
	hook: "The tail goes in, the nose comes out.",
};
const sameDecision: Reason = {
	why: "The example no longer fits where you are, so its advice would mislead you. Rewind, and you get the same decision once more.",
	hook: "Same spot, second try.",
};
const startIt: Reason = {
	why: "Your steering moves the trailer's nose one way, so its tail goes the other way. The bottom of the wheel shows you where the tail will go.",
	hook: "Hand left, tail left.",
	scene: "hand",
};
const followIt: Reason = {
	why: "The bend keeps growing by itself, even with a centred wheel. Steering after the trailer brings the car round behind it and holds the bend.",
	hook: "Point it, then follow it.",
	scene: "follow",
};
const lineUp: Reason = {
	why: "The trailer already points the right way, and now the car has to catch up. Keep steering the same way until the bend has gone, then centre.",
	hook: "Trailer first, car second.",
	scene: "follow",
};
const lastWheel: Reason = {
	why: "The car is round the corner, but the trailer is still on its tighter curve. A few straight metres bring it back in line.",
	hook: "The corner ends with your last wheel.",
	scene: "shortcut",
};

// Titles that mean the same in every exercise.
const everywhere: Reasons = {
	"Pull forward": {
		why: "Forward is the easy direction. The car pulls the trailer by its nose, so the bend shrinks by itself.",
		hook: "Forward is always the easy way.",
		scene: "pendulum",
	},
	"Stop and reverse again": {
		why: "You have won back the room that the turn needs. Come to a full stop first. Then decide what to change: turn in earlier, or follow sooner.",
		hook: "Stop, think, second try.",
	},
	"Stop and reverse": {
		why: "In this exercise the trailer goes first. Forward it follows you by itself, and only in reverse do you have to steer it.",
		hook: "Forward it follows. Backwards you lead it.",
	},
	"Too far away": {
		why: "Nobody reverses that far with a trailer if they can help it. A good start is worth more than a long way back.",
		hook: "Fix the start, and the end gets easy.",
	},
	"Reverse again": {
		why: "While you stand, nothing changes and you have all the time you need. Turn the wheel first, and the trailer sets off on the right curve.",
		hook: "First the wheel, then the pedal.",
	},
	"Off the example path": sameDecision,
	"Reset the approach": sameDecision,
	Repositioning: {
		why: "You are rolling the other way now. The danger has moved to the other end of the rig, so look there first.",
		hook: "New direction, new look.",
	},
	"Check the angle": closingKnife,
	"Bend near the limit": closingKnife,
	[jackknifed]: {
		why: "The knife is closed. The car's corner is touching the trailer, and reversing would press them harder together.",
		hook: "A closed knife only opens forwards.",
		scene: "knife",
	},
	"Bend growing fast": {
		why: "In reverse a bend feeds itself. The bigger it is, the faster it grows. Steering after the trailer's tail slows it down.",
		hook: "Two metres back double the bend.",
		scene: "knife",
	},
	"Too much bend": {
		why: "The bend grew faster than the car could follow. Reversing folds it further, and a few metres forward open it again.",
		hook: "Pulling forward is part of the job, not a failure.",
		scene: "knife",
	},
	"Straighten up": lastWheel,
	"Stop here": bothInPlace,
	"Target reached": {
		why: "Car and trailer are in line and inside the target. Early, small corrections brought you here.",
	},

	// Turn the trailer and Pull forward, in the yard
	"Wrong way round": startIt,
	"Watch the left mirror": {
		why: "The tail is moving left, so the left mirror shows more and more of the trailer's side. You see the bend there long before you feel it.",
		hook: "More side in the mirror, more bend.",
		scene: "hand",
	},
	"Keep the bend small": {
		why: "In reverse a bend grows by itself, even with straight wheels. It doubles about every two metres, so a small one is soon a big one.",
		hook: "Stop it while it is small.",
		scene: "pendulum",
	},
	"Stop at the cones": {
		why: "The trailer is exactly where you wanted it. Stop and look at both mirrors, so that you know this picture next time.",
	},
	"Past the cones": {
		why: "The trailer's wheels have rolled past the target. A rig needs a moment to stop, so you have to brake before it looks right.",
		hook: "Crawl first, then stop.",
	},
	"Outside the target": {
		why: "The trailer's wheels are beside the target, not inside it. A small angle at the start becomes a big sideways error a few metres later.",
		hook: "Start straight, arrive straight.",
	},
	"Back to the start": {
		why: "You stand in front of the first pair of cones. Roll back straight, and every try begins at the same place.",
		hook: "Same start, same picture in the mirror.",
	},
	"Face down the lane": {
		why: "The trailer always lines up behind the car. If the car points sideways, the trailer will too, so aim the car first.",
		hook: "The car leads, the trailer follows.",
	},
	"Compare both mirrors": {
		why: "One mirror alone can fool you. When both show the same strip of trailer, it is straight behind you.",
		hook: "Same strip left and right means straight.",
	},

	// Reverse straight and Right turn
	"Reverse straight": {
		why: "The trailer stands on the tow ball like a broom on your palm. Tiny, early corrections keep it there.",
		hook: "Steer towards the mirror that shows more trailer.",
		scene: "broom",
	},
	"Signal right first": {
		why: "Nobody can see your plan, only your signal. With a long vehicle, others need a second or two more to make room.",
		hook: "Mirror, signal, shoulder, go.",
	},
	"Approach the junction": {
		why: "The trailer's wheels will cut the corner. If you turn as early as with the car alone, they hit the kerb.",
		hook: "Drive a little further, then turn.",
		scene: "shortcut",
	},
	"Right turn": {
		why: "The trailer takes a tighter curve than the car, like a dog on a short lead. The right mirror shows how much room its wheel has left.",
		hook: "Car wide, trailer tight.",
		scene: "shortcut",
	},

	// Reverse left and the challenge sites. The blind-side site turns right,
	// so these reasons speak of the opening and never of a side.
	"Ask for a spotter": {
		why: "No mirror shows what is right behind the trailer. In reverse you have to rule out any danger, so somebody stands where you cannot see.",
		hook: "If you lose sight of them, stop.",
	},
	"Look round first": aroundTheCar,
	"Turned in without looking round": aroundTheCar,
	"Approach the corner": {
		why: "Start the turn with a straight trailer. An old bend adds to the new one, and then every turn looks different.",
		hook: "Start straight, turn once.",
	},
	"Point the trailer": {
		why: "In reverse the trailer goes first, so you aim it first. Steer away from the opening, and the tail swings into it.",
		hook: "Your hand is the trailer's tail.",
		scene: "hand",
	},
	"Follow the trailer": followIt,
	"Straighten the rig": lineUp,
	"Finish parallel": {
		why: "Car and trailer both have to stand straight. When both mirrors show the same strip of trailer, they do.",
		hook: "Same strip left and right means straight.",
	},
	"More than 1 m to the kerb": {
		why: "A rig cannot slide sideways. To get closer to the kerb it has to roll a few metres forward and back.",
		hook: "Sideways costs metres.",
	},
	"Trailer turning right": {
		why: "The wheel went left first, so the tail went right. In reverse it does not come back by itself.",
		hook: "Hand left, tail left.",
		scene: "hand",
	},
	"Missed the opening": {
		why: "A trailer turns around its own wheels. They have already rolled past the corner, so the turn no longer fits into the street.",
		hook: "The trailer's wheels are the turning point.",
		scene: "follow",
	},
	"Catch the opening": {
		why: "The trailer turns about its own wheels. Every metre they roll past the opening makes the turn tighter.",
		hook: "The trailer's wheels are the turning point.",
		scene: "follow",
	},
	"Fourth forward correction": {
		why: "Three corrections are fine, and the test allows them too. If you need a fourth, the approach was usually the problem.",
		hook: "Fix the start, and the end gets easy.",
	},

	// Challenge sites
	"Garden driveway": {
		why: "The pillars stand right at the entrance. If the rig is straight before it reaches them, you only have to roll in.",
		hook: "Turn outside, roll in straight.",
	},
	"Between parked cars": {
		why: "The mirrors of the parked cars stick out further than their doors. That is where the bay is tightest.",
		hook: "Watch the mirrors, not the doors.",
	},
	"Narrow farm gate": {
		why: "The rig has to fit through the gate twice. The trailer goes first, then the car, and its nose swings out.",
		hook: "First the trailer, then the nose.",
	},
	"Open garage": {
		why: "You cannot see the back wall from your seat. Stop early, walk round and look how much room is left.",
		hook: "Not sure? Get out and look.",
	},
	"Blind-side reverse": {
		why: "The trailer turns away from your window, so only the right mirror still shows its wheel. That is why this side is harder.",
		hook: "Slow down when you see less.",
	},
	"Crossing behind you": {
		why: "Close behind the trailer there is a space that no mirror shows. People who cross there rely on you to stand still.",
		hook: "What you cannot see, you do not reverse into.",
	},
	"Stop in the bay": bothInPlace,
	"Past the marker": {
		why: "The trailer's wheels are past the middle of the bay. Rolling a little forward is easy, because the trailer stays straight.",
	},
	"Check the alignment": {
		why: "The rig still stands at an angle, and there is little room left. It needs metres to straighten, so pull forward and use them.",
		hook: "Straightening needs metres.",
	},
	"Off centre": {
		why: "The trailer is in the bay, but too close to one side. A rig cannot slide sideways, so it needs a few metres forward for a new line.",
		hook: "Sideways costs metres.",
	},
	"Stop at the green mark": {
		why: "The mark is for the trailer's wheels, because everything turns around them. When they are right and the rig is straight, the rest fits.",
	},

	"Past the markers": {
		why: "The trailer's wheels are past the markers. Going forward is the easy direction, because the trailer straightens itself.",
		hook: "Forward is always the easy way.",
		scene: "pendulum",
	},

	// Couple the trailer
	"Out of line": {
		why: "The ball is beside the coupling. It cannot move sideways on the last few centimetres, so take a new run-up.",
		hook: "A second run-up is quicker than a dent.",
	},
	"Line up the hitch": {
		why: "The ball only moves sideways while the car rolls. Line it up early, because the last half metre leaves no room for it.",
		hook: "Like a thread and a needle: aim early.",
	},
	"Brake at the hitch": {
		why: "The ball should stop just before the coupling. If it pushes the parked trailer, something bends.",
		hook: "Close is enough. Your hands do the rest.",
	},
	"At the hitch": {
		why: "The ball is close enough. From here you work by hand, so secure the car and step out.",
	},
	"Brake check": {
		why: "At walking pace you find out safely if the trailer brakes with you. A fault costs nothing here and a lot at 80 km/h.",
		hook: "Test the brakes before you need them.",
	},
	"Brake now": {
		why: "At this speed you feel at once if the trailer brakes with you. If it pushes from behind, something is wrong with its brake.",
		hook: "Test the brakes before you need them.",
	},
	"Brake check complete": {
		why: "The trailer is coupled, its lights work and its brakes have answered. That is what you need to know before every trip.",
	},
	"Car at trailer": {
		why: "The parked trailer is right behind the car. You cannot see the ball from your seat, so the last metre needs a crawl and a look outside.",
		hook: "Not sure? Get out and look.",
	},
	"Drawbar reached": {
		why: "The trailer's drawbar is right behind the bumper. You cannot see it from your seat, so the last metre needs a crawl and a look outside.",
		hook: "Not sure? Get out and look.",
	},

	// Drive through town
	"Approach the stop sign": {
		why: "Your rig needs more room to stop smoothly. An early signal tells everyone behind you what will happen.",
		hook: "Early signal, soft stop.",
	},
	"Signal left": {
		why: "A long rig blocks the view of everyone behind you. Your signal is the only warning they get.",
		hook: "Mirror, signal, move.",
	},
	"Check the main road": {
		why: "Only standing still gives you time to look properly. Cyclists and people on foot disappear behind the car's pillars and parked cars.",
		hook: "Stop first, then look.",
	},
	"Check the crossing": newLook,
	"Check before leaving": newLook,
	"Check both sides again before leaving the line.": newLook,
	"Check both directions before leaving the line.": {
		why: "The side you did not look at is the side that surprises you. Two looks take two seconds.",
		hook: "Stop. Left. Right. Then go.",
	},
	"Give way": {
		why: "Your rig is twice as long as the car and gets going more slowly. The gap has to last until the trailer is across.",
		hook: "The gap must fit your last wheel, not your first.",
		scene: "train",
	},
	"Turn left": {
		why: "The trailer cuts the corner on the left. Drive a little further in before you turn, so that it stays in your lane.",
		hook: "Car wide, trailer tight.",
		scene: "shortcut",
	},
	"Pull in ahead": signalFirst,
	"Check the right signal": signalFirst,
	"Signal right before pulling in towards the bay.": signalFirst,
	"Keep the left indicator on when leaving the line.": {
		why: "The signal tells others where your long vehicle is going. If it goes out, they think that you have changed your mind.",
		hook: "Signal until you turn.",
	},
	"Pull in on the right": {
		why: "The car is in the bay long before the trailer is. Drive on until the tail is in too, and the rig straightens by itself.",
		hook: "You are in when your last wheel is in.",
	},
	"Check your position": {
		why: "The part that sticks out is the part that gets hit. Car and trailer both have to stand inside the marks.",
	},
	"Past the target": {
		why: "The nose has passed the bay. With a trailer you cannot simply roll back a little, so plan the stop earlier.",
		hook: "Aim for the far line, brake before it.",
	},
	"Retry the junction": {
		why: "At a real junction this mistake can hurt someone. Here you can simply do it again.",
	},
	"Stop before the line": {
		why: "Behind the line you are safe. One metre further, your nose is where the cyclists ride.",
		hook: "Stop first, then look.",
	},
	"The car crossed the line without stopping.": {
		why: "A stop sign means that the wheels stand still. Rolling slowly does not give you enough time to see everyone.",
		hook: "Stop first, then look.",
	},
	"Road exercise complete": {
		why: "You stopped, looked twice and gave the trailer room. These three habits carry you through every junction.",
	},
	"Checks reviewed": {
		why: "You went round once and looked at every lamp. In real life this takes five minutes and saves a bad day.",
	},
	"Trailer disconnected": {
		why: "The trailer stood on its own before the car let go. In this order it can never roll away from you.",
	},
};

// The open road: advice, remarks in the result, and accidents.
const openRoad: Reasons = {
	"Ready?": {
		why: "You are back a few seconds, and everything waits for you. Look around first, then drive on.",
		hook: "It starts when you do.",
	},
	"Check your mirrors": {
		why: "Your rig needs a long gap, because it gets going slowly. A car at 100 km/h covers 28 m every second, so it is here sooner than you think.",
		hook: "Mirror, signal, shoulder, go.",
	},
	"Pull out gently": {
		why: "The trailer comes out on a tighter line than the car, and a sharp turn makes it swing. A wide, calm curve brings both onto the road.",
		hook: "Car wide, trailer tight.",
		scene: "shortcut",
	},
	"Follow the road": {
		why: "Your hands go where your eyes go. Look far ahead, and you steer calmly. A calm car makes a calm trailer.",
		hook: "Eyes far, hands calm.",
		scene: "eyes",
	},
	"Check your speed": {
		why: "Twice the speed needs four times the room to brake. With a trailer 80 km/h is the most you may drive, and 50 in a village.",
		hook: "80 outside, 50 inside.",
	},
	"Slow down for the bend": {
		why: "Tyres share their grip between braking and turning. Brake while the road is straight, and all the grip is left for the bend.",
		hook: "Slow in, smooth through.",
		scene: "push",
	},
	"Village ahead": {
		why: "The 50 km/h limit starts exactly at the yellow town sign. At 80 your rig carries two and a half times the energy it has at 50, so slow down early.",
		hook: "Be at 50 at the sign, not after it.",
	},
	"Hill ahead": {
		why: "Uphill the car needs more pull, and downhill the trailer pushes. A lower gear helps with both and keeps the brakes cool.",
		hook: "Go down in the gear you would use to go up.",
	},
	"Keep your distance": {
		why: "At 80 km/h you cover 22 m every second. With room ahead you can brake softly, and soft braking keeps the trailer straight.",
		hook: "Half your speed in metres. The white posts stand 50 m apart.",
	},
	"Hold your lane": {
		why: "In bends the trailer runs further inside than the car. On open ground its side catches the wind like a sail. Small, early corrections keep both in the lane.",
		hook: "Both hands, small moves.",
		scene: "eyes",
	},
	"Build up speed": {
		why: "The car now moves a lot more weight, so it needs a longer run. Joining is only easy when you are as fast as the traffic.",
		hook: "Use the whole slip lane.",
		scene: "merge",
	},
	"Join the motorway": {
		why: "The traffic on the motorway has priority, so you have to fit in. At the same speed the gap stands still beside you, and you simply move across.",
		hook: "Mirror, signal, shoulder, go.",
		scene: "merge",
	},
	"Stay right": {
		why: "You are slower than most of the traffic. Where there are three lanes, the left one is closed to rigs longer than 7 m, and yours is longer.",
		hook: "Slow traffic keeps right.",
	},
	"Lorry passing": {
		why: "A lorry pushes a wave of air ahead of it. First it presses your trailer away, then it draws it in. Both end by themselves.",
		hook: "Hold still, it passes.",
	},
	"The trailer is swaying": {
		why: "Speed feeds the swing, like a push on a child's swing. Less speed makes every swing smaller. Steering against it makes them bigger.",
		hook: "Foot off, hands still, slow down.",
		scene: "sway",
	},
	"Leave the motorway": {
		why: "After a long time at 80, 50 feels slow. Exit bends are tighter than they look, so trust the speedometer and not your feeling.",
		hook: "Signal at 300 m, brake in the exit lane.",
		scene: "merge",
	},
	"Pull in and stop": {
		why: "Your rig needs twice the space of a car. Signal early, roll in at a shallow angle and stop when the tail is off the road too.",
		hook: "You are in when your last wheel is in.",
	},
	"Target reached": {
		why: "You arrived, and the whole rig stands clear of the road. There is no better result than that.",
	},

	"Too fast": {
		why: "With a trailer 80 km/h is the most you may drive, even where cars go faster. The faster you are, the longer every swing and every stop takes.",
		hook: "80 outside, 50 inside.",
		scene: "sway",
	},
	"Over the centre line": {
		why: "Someone may come round the next bend. In a left bend the trailer cuts in to the left, so keep the car a little further right.",
		hook: "Car wide, trailer tight.",
		scene: "shortcut",
	},
	"Outside the lane": {
		why: "The trailer is wider than the car and runs further inside in bends. Look far ahead and correct early, while a small move is enough.",
		hook: "Eyes far, hands calm.",
		scene: "eyes",
	},
	"Wheels on the verge": {
		why: "Soft ground brakes the wheels on one side and pulls the rig off the road. Ease off and steer back gently, because a sharp move makes the trailer swing.",
		hook: "Slowly off, slowly back.",
	},
	"Too close": {
		why: "At 80 km/h you roll 22 m before your foot is on the brake. Half your speed in metres leaves you room to react.",
		hook: "Half your speed in metres. At 80 that is 40 m.",
	},
	"The trailer swayed": {
		why: "Wind, a lorry or a quick move of the wheel started a swing, and speed kept it alive. The slower you are, the sooner it settles.",
		hook: "Foot off, hands still, slow down.",
		scene: "sway",
	},
	"Clean bend": {
		why: "You were slow enough before the bend, so all the grip was free for turning. That keeps the trailer calm behind you.",
		hook: "Slow in, smooth through.",
	},
	"Joined at the right speed": {
		why: "You were as fast as the traffic. The gap stood still beside you, and nobody had to brake.",
		hook: "Same speed, still gap.",
	},
	"Joined too slowly": {
		why: "The slower you join, the faster the others come up behind you. At the same speed nobody has to brake.",
		hook: "Use the whole slip lane.",
		scene: "merge",
	},

	"Off the road": {
		why: "You go where you look. Look at the edge, and the rig drifts to the edge. Look along the road, and it follows the road.",
		hook: "Eyes far, hands calm.",
		scene: "eyes",
	},
	"Contact with the guard rail": {
		why: "At 80 km/h a turn of only 2° moves you almost 80 cm to the side every second. On the motorway a light press on the wheel is enough.",
		hook: "Press the wheel, do not turn it.",
	},
	"You drove past the slip road": {
		why: "Missing a turn-off is no drama. On a real road you drive on and come back later. Stopping or reversing there is what makes it dangerous.",
		hook: "Missed it? Drive on, come back later.",
	},
	"You drove past the exit": {
		why: "Missing an exit is no drama. On a real motorway you take the next one. You never stop, reverse or turn there.",
		hook: "Missed it? Take the next one.",
	},
	"The trailer has jack-knifed": {
		why: "The trailer pushed the car's tail round. That happens when you brake or steer hard in a bend, so slow down while the road is straight.",
		hook: "Slow in, smooth through.",
		scene: "push",
	},
};
const roadPatterns: [RegExp, Reason][] = [
	[
		/ without a look left$/,
		{
			why: "Beside the car there is a space that no mirror shows, big enough for another car. Only a look over your shoulder finds it.",
			hook: "Mirror, signal, shoulder, go.",
		},
	],
	[
		/^Contact with the oncoming /,
		{
			why: "Your rig was over the centre line. At 80 you and a car that comes at 100 close in by 50 m every second, so there is no time to put it right.",
			hook: "Your side of the road is your safety belt.",
			scene: "eyes",
		},
	],
	[
		/^Contact with the .* beside you$/,
		{
			why: "It was beside you when you moved over. No mirror shows that spot, and a long rig needs about five seconds to change lanes.",
			hook: "Mirror, signal, shoulder, go.",
		},
	],
	[
		/^Contact with the /,
		{
			why: "From 80 km/h you need about 60 m to stop: 22 m until your foot is on the brake, then about 40 m until the rig stands.",
			hook: "Distance gives you time.",
		},
	],
];

// The same title for a different situation.
const only: Partial<Record<Course, Reasons>> = {
	recover: {
		"Pull forward": {
			why: "The car now pulls the trailer by its nose, so the trailer lines up behind it. About every two metres halve the bend.",
			hook: "Let it hang, like a broom from your hand.",
			scene: "pendulum",
		},
	},
	country: {
		"Keep your distance": {
			why: "You need room to stop, and a car that overtakes you needs room to pull in. With a trailer the law asks for this gap outside towns.",
			hook: "Half your speed in metres. At 80 that is 40 m.",
		},
		"Hold your lane": {
			why: "In a bend the trailer runs further inside than the car. Leave room on that side, or its wheels leave the lane.",
			hook: "Car wide, trailer tight.",
			scene: "shortcut",
		},
	},
	motorway: {
		"Check your speed": {
			why: "80 km/h is the limit for a car with a trailer, on the motorway too. Only a rig with a special approval may drive 100. It has a 100 sticker at the back.",
			hook: "80 outside, 50 inside.",
		},
		"Hold your lane": {
			why: "The trailer's tall side catches the wind like a sail. Small, calm corrections hold it, and big ones start it swinging.",
			hook: "Both hands, small moves.",
			scene: "sway",
		},
	},
};

// Checklist tasks and inspection prompts. They are not coach titles, but the
// same question comes up: why this, and why now?
const tasks: Reasons = {
	"Release trailer parking brake": {
		why: "The chocks still hold the trailer. With its brake off, it can move the last centimetre and settle on the ball.",
		hook: "One hold stays on while the other lets go.",
	},
	"Engage coupling": {
		why: "This grip pulls the whole trailer. Everything that you connect later is there in case it fails.",
	},
	"Check coupling lock": {
		why: "A coupling can sit on top of the ball and still look closed. The indicator shows if it really grips.",
		hook: "Lock: look, do not trust the click.",
	},
	"Attach breakaway cable": {
		why: "If the coupling ever opens, this cable pulls the trailer's brake on, like the safety cord on a treadmill. In German it is the Abreißseil.",
		hook: "Leash: it stops the trailer that runs away.",
		scene: "leash",
	},
	"Raise and secure jockey wheel": {
		why: "This small wheel is made for pushing by hand. If it hangs down on the road, the first bump breaks it.",
		hook: "Legs: up, and wound tight.",
	},
	"Stow wheel chocks": {
		why: "The car holds the trailer now. A chock left behind is missing when you park the next time.",
		hook: "Legs: chocks away too.",
	},
	"Connect electrics": {
		why: "The trailer hides the car's rear lamps. Without the plug, nobody behind you sees you brake or turn.",
		hook: "Lead: no plug, no lights.",
	},
	"Check trailer lights": {
		why: "A plug can look fine and still have no contact. Only a lamp that you have seen working counts.",
		hook: "Lights: see it, then believe it.",
	},
	"Inspect trailer brakes": {
		why: "The trailer brakes itself when it pushes against the car. Take a look at its brake parts before you rely on them.",
	},
	"Secure tow car": {
		why: "You are about to stand between two vehicles. The car must not move a centimetre while you work there.",
		hook: "First make it safe for you.",
	},
	"Apply trailer brake and chocks": {
		why: "Soon the car no longer holds the trailer. The brake takes over, and the chocks hold if the brake slips.",
		hook: "Two holds before you let go.",
		scene: "stand",
	},
	"Lower jockey wheel": {
		why: "The trailer's nose presses on the ball, often with 50 kg or more. It needs a leg to stand on before you open the coupling.",
		hook: "First it stands. Then you let go.",
		scene: "stand",
	},
	"Disconnect electrics": {
		why: "The lead is short. If you forget it, the car tears it out when it drives away.",
	},
	"Detach breakaway cable": {
		why: "The cable does its job even now. If it stays on, driving away pulls it tight and tears it off.",
	},
	"Open coupling": {
		why: "Brake, chocks and jockey wheel hold the trailer now. Only this order makes it safe to let go.",
		hook: "First it stands. Then you let go.",
	},
	"Raise drawbar": {
		why: "The coupling still sits over the ball. Wind it up until it is clear, or the car takes the trailer with it.",
	},
	"Tow car and trailer": {
		why: "A soft tyre or a loose load is easy to fix here and dangerous at 80 km/h. The road shakes everything that is not tied down.",
		hook: "Walk round like a pilot before take-off.",
	},
	"Hitch and cables": {
		why: "Two vehicles hang on these few parts. Lock and cable hold them together, the plug talks for you, and the jockey wheel must be up.",
		hook: "Lock, leash, legs, lead, lights.",
	},
	"Front lights": {
		why: "You need them to see, and others need them to see you. One dark lamp makes a car look like a motorbike.",
	},
	"Rear position lights": {
		why: "In the dark these lamps show where your rig ends. The two red triangles tell everyone that this is a trailer.",
	},
	"Left indicator": {
		why: "The trailer hides the car's own indicator. The driver behind you sees only this one.",
	},
	"Right indicator": {
		why: "Each side has its own lamp and its own wire. One side that works says nothing about the other.",
	},
	"Hazard lights": {
		why: "If you ever have to stop on the road, these lamps protect you. Both sides must flash together.",
	},
	"Brake lights": {
		why: "This is the most important message you send. The driver behind cannot look past your trailer, so these lamps have to warn them.",
	},
	"Reversing lights": {
		why: "They warn people behind the trailer, exactly where you cannot see them.",
	},
	"Rear fog light": {
		why: "It shines through thick fog, but in clear air it blinds others. You may only use it when you see less than 50 m in fog.",
	},
	"Driving position": {
		why: "Mirrors only fit the seat position they were set for. So the seat comes first, then the mirrors, then the belt.",
		hook: "Seat, mirrors, belt.",
	},
};

const touched: [RegExp, Reason][] = [
	[
		/ without signalling$/,
		{
			why: "Nobody can see your plan, only your signal. With a long vehicle, others need a second or two more to make room.",
			hook: "Mirror, signal, shoulder, go.",
		},
	],
	[
		/^Contact with/,
		{
			why: "People and cars keep moving while you look at the trailer. Stop when you are not sure where they are, because standing still is always safe.",
			hook: "Not sure? Stop.",
		},
	],
	[/^Wait for the .+ before leaving the line\.$/, newLook],
	[
		/^Car at /,
		{
			why: "When you steer, the car's nose swings out to the other side. It is easy to miss while you watch the trailer.",
			hook: "Tail, nose, tail. Keep your eyes moving.",
			scene: "follow",
		},
	],
	[
		/^Trailer at /,
		{
			why: "The trailer's wheels run further inside than the car's. The gap in the mirror was already closing before you felt it.",
			hook: "Watch the trailer's inside wheel.",
			scene: "shortcut",
		},
	],
	[
		/^Mirror at /,
		{
			why: "The mirrors are the widest part of the car. A gap that fits the doors may still be too narrow for them.",
			hook: "Mirrors through, car through.",
		},
	],
	[
		/^Drawbar at /,
		{
			why: "The drawbar is the bar between car and trailer. In a tight bend it sweeps over the corner that both vehicles have just missed.",
			hook: "Less bend, more room.",
		},
	],
];

// The coach adds "3/10 · " during a set and "Risk · " before a likely contact.
const plain = (title: string) => title.replace(/^(\d+\/\d+ · )?(Risk · )?/, "");

export function reasonFor(
	course: Course,
	cueTitle: string,
): Reason | undefined {
	const title = plain(cueTitle);
	const road = isRoad(course);
	const tables = [only[course], road ? openRoad : {}, everywhere, tasks];
	const known = tables.find((table) => table && Object.hasOwn(table, title));
	const patterns = road ? [...roadPatterns, ...touched] : touched;
	const reason =
		known?.[title] ?? patterns.find(([pattern]) => pattern.test(title))?.[1];
	return reason && together(reason);
}
