import type { Entries } from "../language.ts";

export const garage: Entries = {
	// garage.ts
	"{0} m long, {1} m wide, {2} loaded, {3} kW":
		"{0} m lang, {1} m breit, {2} beladen, {3} kW",
	"{0} m behind the ball, {1} m wide, {2} m high, {3}":
		"{0} m hinter der Kugel, {1} m breit, {2} m hoch, {3:two axles=zwei Achsen|one axle=eine Achse}",
	"Tows {0}": "Zieht {0}",
	"too little": "zu wenig",
	"too heavy": "zu schwer",
	"Bend at the hitch": "Knick",
	"Turning circle": "Wende\u00adkreis",
	"Roll after a tap": "Rollweg nach Gas",
	"Stop from 8 km/h": "Stopp aus 8\u00a0km/h",
	same: "gleich",
	"your school's rig": "dein Fahrschulgespann",
	"the driving-school box": "der Kofferanhänger",
	"One of the measurements is missing or out of range.":
		"Ein Maß fehlt oder liegt außerhalb der Grenzen.",

	// garage-form.ts
	Paint: "Lack",
	Mirrors: "Spiegel",
	"A wider view shows more of the road. Everything in the mirrors then looks smaller and further away than it is.":
		"Mit Weitwinkel siehst du mehr von der Straße. Alles in den Spiegeln wirkt dann kleiner und weiter weg, als es ist.",
	"Extended towing mirrors": "Breite Zusatzspiegel",
	"You need them when the trailer is wider than the car and hides the road behind.":
		"Du brauchst sie, wenn der Anhänger breiter ist als das Auto und die Straße dahinter verdeckt.",
	Dashboard: "Rundinstrumente",
	"Two dials": "Zwei",
	"One dial, low seat": "Eins, tiefer Sitz",
	"Hands on the wheel": "Hände am Lenkrad",
	"They show how to turn it without crossing your arms.":
		"Sie zeigen, wie du es drehst, ohne die Arme zu kreuzen.",
	"Head and seat motion": "Kopf und Sitz bewegen sich",
	"The view leans and nods with the car.":
		"Der Blick neigt sich und nickt mit dem Auto.",
	"How it drives": "So fährt es sich",
	"After 3 m back with the wheel held at 120°":
		"Nach 3 m rückwärts, Lenkrad auf 120° gehalten",
	"Measurements and weights": "Maße und Gewichte",
	"Match the rig of your driving school. Both hitch lengths end at the middle of the tow ball.":
		"Stell das Gespann deiner Fahrschule nach. Beide Längen enden in der Mitte des Kugelkopfs.",
	"Then compare the figures above with the real rig on a practice ground. They are estimates for a level, {0} road: the outer front tyre at full lock, half a second on the reverse pedal, and braking without reaction time.":
		"Vergleich dann die Werte oben auf einem Übungsplatz mit dem echten Gespann. Es sind Schätzungen für eine ebene, {0:wet=nasse|dry=trockene} Straße: der äußere Vorderreifen bei vollem Einschlag, eine halbe Sekunde Gas rückwärts und Bremsen ohne Reaktionszeit.",
	"Save as my driving school's rig": "Als Gespann meiner Fahrschule speichern",
	"Vehicle and view, on this device": "Fahrzeug und Blick, auf diesem Gerät",
	"Seat and mirrors": "Sitz und Spiegel",
	"The exercise starts again with this change.":
		"Die Übung beginnt mit dieser Änderung neu.",
	"Use defaults": "Standardwerte",
	"Load school rig": "Fahrschulgespann laden",
	Apply: "Übernehmen",
	"Trailer has its own brake": "Anhänger hat eine eigene Bremse",

	// garage-window.ts
	"This browser cannot save. The change lasts until you leave.":
		"Dieser Browser kann nicht speichern. Die Änderung gilt, bis du die Seite verlässt.",
	"Saved as your driving school's rig.":
		"Als Gespann deiner Fahrschule gespeichert.",
	"Your choice in the garage was not applied.":
		"Deine Auswahl in der Garage gilt noch nicht.",
	"Use it": "Übernehmen",
	"Keyboard steering saved.": "Lenken mit der Tastatur gespeichert.",

	// cars.ts
	"Graphite blue": "Graphitblau",
	Crimson: "Karminrot",
	"Pearl white": "Perlweiß",
	Silver: "Silber",
	"Deep black": "Tiefschwarz",
	"Forest green": "Waldgrün",
	"Ocean blue": "Ozeanblau",
	"Signal amber": "Signalgelb",
	Estate: "Kombi",
	"The driving-school all-rounder. Low, stable and easy to place.":
		"Der Klassiker der Fahrschulen. Flach, stabil und gut einzuschätzen.",
	Compact: "Kompaktwagen",
	"Short and light. It turns tightly, and a heavy trailer pushes it around sooner.":
		"Kurz und leicht. Er wendet eng, und ein schwerer Anhänger schiebt ihn eher herum.",
	SUV: "SUV",
	"Heavy with a high seat. You see over hedges, and the body leans more.":
		"Schwer und mit hohem Sitz. Du schaust über Hecken, und die Karosserie neigt sich mehr.",
	Van: "Transporter",
	"You sit high and far forward. The long body needs early steering and wide turns.":
		"Du sitzt hoch und weit vorn. Der lange Aufbau braucht frühes Lenken und weite Bögen.",
	Pickup: "Pick-up",
	"The strongest puller. Its long tail moves the tow ball a lot for every bit of steering.":
		"Er zieht am stärksten. Sein langes Heck bewegt den Kugelkopf schon bei wenig Lenkung weit.",

	// profile.ts
	"Driving-school box": "Kofferanhänger",
	"The usual BE test trailer. Its tall corners are easy to see in both mirrors.":
		"Der übliche Anhänger für die BE-Prüfung. Seine hohen Ecken siehst du gut in beiden Spiegeln.",
	"Open utility": "Offener Anhänger",
	"Short, light and unbraked. It reacts fast, and you can hardly see it.":
		"Kurz, leicht und ungebremst. Er reagiert schnell, und du siehst ihn kaum.",
	"Canvas-covered trailer": "Planenanhänger",
	"A little shorter than the box, so it answers the steering slightly sooner.":
		"Etwas kürzer als der Kofferanhänger, darum folgt er dem Lenken ein wenig früher.",
	"Touring caravan": "Wohnwagen",
	"Long and slow to react, with a big tail swing and a large side for the wind.":
		"Lang und träge, mit weit ausschwenkendem Heck und viel Seitenfläche für den Wind.",
	"Tandem horse trailer": "Pferdeanhänger, zwei Achsen",
	"Heavy and tall on two axles. A living load asks for very smooth driving.":
		"Schwer und hoch auf zwei Achsen. Eine lebende Ladung verlangt sehr ruhiges Fahren.",
	"Boat trailer": "Bootsanhänger",
	"The longest drawbar here. It bends slowly and needs room and patience.":
		"Die längste Deichsel hier. Er knickt langsam und braucht Platz und Geduld.",
	"Flatbed with mini excavator": "Tieflader mit Minibagger",
	"Low, dense and heavy. You can see over it, and you feel it push when you brake.":
		"Niedrig, kompakt und schwer. Du schaust über ihn hinweg und spürst beim Bremsen, wie er schiebt.",
	"Car transporter": "Autotransporter",
	"Wide and very heavy. Check that your car may tow it before you hitch up.":
		"Breit und sehr schwer. Prüf vor dem Ankuppeln, ob dein Auto ihn ziehen darf.",

	// preferences.ts
	"Car wheelbase": "Radstand des Autos",
	"Rear axle to hitch": "Hinterachse bis Kugelkopf",
	"Hitch to axle midpoint": "Kugelkopf bis Achsmitte",
	"Hitch to axle": "Kugelkopf bis Achse",
	"Overall width": "Gesamtbreite",
	"Sideboard height": "Höhe der Bordwand",
	"Roof height": "Dachhöhe",
	"Loaded car": "Auto beladen",
	"Loaded trailer": "Anhänger beladen",
	"Field of view": "Blickfeld",
	"Seat height": "Sitzhöhe",
	"Seat forward": "Sitz nach vorn",
	"Left · outward": "Links · außen",
	"Left · up": "Links · hoch",
	"Right · outward": "Rechts · außen",
	"Right · up": "Rechts · hoch",
	"Wider view": "Weitwinkel",

	// towing.ts
	"This car may tow it": "Anhängelast passt",
	"{0}. This car may tow {1}.": "{0}. Dieses Auto darf {1} ziehen.",
	"{0}. Without a brake it may weigh {1}.":
		"{0}. Ohne Bremse darf er {1} wiegen.",
	"Too heavy for this car": "Zu schwer für dieses Auto",
	"Class B is enough while the trailer's papers allow no more than {0}.":
		"Klasse B reicht, solange der Anhänger laut Papieren höchstens {0} wiegen darf.",
	"You need class BE for this pair.":
		"Für dieses Gespann brauchst du Klasse BE.",
	"You need B96 at least, and BE if the papers allow both together more than {0}.":
		"Du brauchst mindestens B96, und BE, wenn beide laut Papieren zusammen mehr als {0} wiegen dürfen.",
	"Class B is enough while the papers allow both together no more than {0}, and B96 up to {1}. Above that you need BE.":
		"Klasse B reicht, solange beide laut Papieren zusammen höchstens {0} wiegen dürfen, B96 bis {1}. Darüber brauchst du BE.",
	"it is too heavy for this car": "er ist zu schwer für dieses Auto",
	"it has no brake of its own": "er hat keine eigene Bremse",
	"it weighs less than {0}": "er wiegt weniger als {0}",
	"it has no closed body as wide and high as the car":
		"er hat keinen Kasten, der so breit und hoch wie das Auto ist",
	"the rig is shorter than 7.5 m": "das Gespann ist kürzer als 7,5 m",
	"Not for the BE test: {0}.": "Nichts für die BE-Prüfung: {0}.",
	"Right for the BE test if the trailer's papers allow at least {0} and the pair needs class BE.":
		"Passt für die BE-Prüfung, wenn der Anhänger laut Papieren mindestens {0} wiegen darf und das Gespann Klasse BE braucht.",
	"{0} is {1} more than {2}. You can still try it here.":
		"{0} sind {1} mehr, als {2:this car may tow (field O.1 of its registration document)=dieses Auto ziehen darf (Feld O.1 im Fahrzeugschein)|it may weigh without a brake (field O.2 of the car's registration document)=er ohne Bremse wiegen darf (Feld O.2 im Fahrzeugschein des Autos)}. Hier kannst du es trotzdem ausprobieren.",
	"Bends faster than {0}. Steer less and correct sooner.":
		"Knickt schneller als {0}. Lenk weniger und korrigiere früher.",
	"Bends more slowly than {0}. Start the turn earlier, then wait.":
		"Knickt langsamer als {0}. Fang früher an zu lenken, dann warte ab.",
	"Bends much like {0}.": "Knickt ähnlich wie {0}.",
	"It needs more room to stop.": "Zum Anhalten braucht es mehr Platz.",
	"The car needs more room to turn.": "Das Auto braucht mehr Platz zum Wenden.",
	"It takes longer to get going.": "Das Anfahren dauert länger.",
	"It jumps at a touch of the pedal.": "Es springt schon bei leichtem Gas los.",
};
