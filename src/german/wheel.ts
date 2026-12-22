import type { Entries } from "../language.ts";

export const wheel: Entries = {
	// wheel-setup.ts
	Rotation: "Drehwinkel",
	"One to one": "Eins zu eins",
	"Dead zone": "Totzone",
	"Brake response": "Bremskurve",
	"Throttle response": "Gaskurve",
	Remove: "Entfernen",
	"Wheel and pedals": "Lenkrad und Pedale",
	"Buttons and gears": "Tasten und Gänge",
	"Change the gamepad's buttons": "Tasten des Gamepads ändern",
	"Gears of the shifter": "Gänge der Schaltung",
	"Vibrate on rough ground and contact":
		"Bei rauem Boden und Berührung vibrieren",
	"{0} buttons": "{0} Tasten",
	"This browser keeps no data, so the setup lasts until you close the page.":
		"Dieser Browser speichert nichts. Die Einrichtung gilt nur, bis du die Seite schließt.",
	"{0}° from stop to stop.": "{0}° von Anschlag zu Anschlag.",
	"Got it.": "Erkannt.",
	"Nothing is set up yet. Go back to try again.":
		"Noch nichts eingerichtet. Geh zurück und versuch es noch mal.",
	"Not connected. Press any button on it.":
		"Nicht verbunden. Drück irgendeine Taste am Gerät.",
	"This browser cannot read steering wheels. Try Chrome, Edge or Firefox.":
		"Dieser Browser erkennt keine Lenkräder. Versuch es mit Chrome, Edge oder Firefox.",
	"No wheel found yet.": "Noch kein Lenkrad gefunden.",
	"If it has a switch for consoles and PC, set it to PC.":
		"Hat es einen Schalter für Konsole und PC, stell ihn auf PC.",
	"{0} runs in a basic mode. Start its maker's software first to use the full rotation and all pedals.":
		"{0} läuft im Grundmodus. Starte zuerst die Software des Herstellers, dann hast du den vollen Drehwinkel und alle Pedale.",
	"Connected: {0}": "Verbunden: {0}",
	"Not set": "Nicht belegt",
	"Press a button…": "Taste drücken…",
	"Your wheel turns as far as the car's, so both always move one to one.":
		"Dein Lenkrad dreht so weit wie das im Auto, also drehen beide immer eins zu eins.",
	"Up to “One to one” both wheels turn equally far. From there on the car's wheel turns faster, so that your stop is its stop.":
		"Bis „Eins zu eins“ drehen beide Lenkräder gleich weit. Danach dreht das im Auto schneller, damit dein Anschlag auch sein Anschlag ist.",
	"Set up again": "Neu einrichten",

	// wheel-guide.ts
	"Another device is connected.": "Ein anderes Gerät ist verbunden.",
	"That is the {0}.":
		"Das ist {0:throttle=das Gaspedal|brake=die Bremse|clutch=die Kupplung}.",
	"Two pedals share one axis, so press only one at a time. The wheel's own software may offer separate pedals.":
		"Zwei Pedale teilen sich eine Achse, also tritt immer nur eins. Die Software des Lenkrads kann sie vielleicht trennen.",
	"That is gear {0}.":
		"Das ist der {0:1=1. Gang|2=2. Gang|3=3. Gang|4=4. Gang|5=5. Gang|6=6. Gang|R=Rückwärtsgang}.",
	"This button no longer does “{0}”.":
		"Diese Taste ist nicht mehr mit „{0}“ belegt.",

	// wheel-words.ts
	"1st gear": "1. Gang",
	"2nd gear": "2. Gang",
	"3rd gear": "3. Gang",
	"4th gear": "4. Gang",
	"5th gear": "5. Gang",
	"6th gear": "6. Gang",
	reverse: "Rückwärtsgang",
	"Turn fully right": "Ganz nach rechts drehen",
	"Turn the wheel to the right until it stops, and hold it there.":
		"Dreh das Lenkrad nach rechts bis zum Anschlag und halt es dort.",
	"A quarter turn": "Eine Vierteldrehung",
	"Centre the wheel. Then give it a quarter turn to the right, as in the picture, and hold it there.":
		"Stell das Lenkrad gerade. Dreh es dann wie im Bild eine Vierteldrehung nach rechts und halt es dort.",
	Throttle: "Gas",
	"Press the throttle all the way down, then let go.":
		"Tritt das Gaspedal ganz durch, dann lass los.",
	"Press the brake as hard as you ever would, then let go.":
		"Tritt die Bremse so fest wie bei einer Vollbremsung, dann lass los.",
	"Press the clutch all the way down, then let go. Skip this without a clutch pedal.":
		"Tritt die Kupplung ganz durch, dann lass los. Ohne Kupplungspedal überspringst du das.",
	Buttons: "Tasten",
	"Choose a function, then press the button you want for it.":
		"Wähl eine Funktion und drück dann die Taste dafür.",
	"Try it out": "Ausprobieren",
	"Turn the wheel and press the pedals. The picture should move exactly as they do.":
		"Dreh das Lenkrad und tritt die Pedale. Das Bild soll sich genauso bewegen.",
	"Centre your wheel": "Lenkrad gerade stellen",
	"Hold still…": "Stillhalten…",
	"Hold it straight, take your feet off the pedals and choose Next.":
		"Halt es gerade, nimm die Füße von den Pedalen und wähl „Weiter“.",
	"Connect your wheel": "Lenkrad verbinden",
	"Plug it in, then press any button on it.":
		"Steck es ein, dann drück irgendeine Taste.",
	"Gear paddles": "Schaltwippen",
	"Pull the paddle or lever that shifts {0}.":
		"Zieh die Wippe oder den Hebel zum {0:down=Herunterschalten|up=Hochschalten}.",
	"Both are set. Choose one to change it.":
		"Beide sind belegt. Wähl eine, um sie zu ändern.",
	"H-pattern shifter": "H-Schaltung",
	"The shifter is set. Choose a gear to change it.":
		"Die Schaltung ist eingerichtet. Wähl einen Gang, um ihn zu ändern.",
	"Now move the lever into {0}.": "Leg jetzt den {0} ein.",
	"Move the lever into {0}. Skip this if you have none.":
		"Leg den {0} ein. Ohne H-Schaltung überspringst du das.",
	Save: "Speichern",
	"This is the stop": "Das ist der Anschlag",
	Next: "Weiter",
	"Skip {0}": "{0} überspringen",

	// wheel-profiles.ts
	"Logitech PRO wheel": "Logitech-PRO-Lenkrad",
	"Logitech wheel": "Logitech-Lenkrad",
	"Thrustmaster wheel": "Thrustmaster-Lenkrad",
	"Fanatec Porsche wheel": "Fanatec-Porsche-Lenkrad",
	"Moza R16 or R21": "Moza R16 oder R21",
	"Xbox steering wheel": "Xbox-Lenkrad",
	"Xbox controller": "Xbox-Controller",
	"PlayStation controller": "PlayStation-Controller",
	Controller: "Controller",
	"A,B,X,Y,Left bumper,Right bumper,Left trigger,Right trigger,View,Menu,Left stick,Right stick,D-pad up,D-pad down,D-pad left,D-pad right,Guide":
		"A,B,X,Y,Linker Bumper,Rechter Bumper,Linker Trigger,Rechter Trigger,Ansicht,Menü,Linker Stick,Rechter Stick,Steuerkreuz oben,Steuerkreuz unten,Steuerkreuz links,Steuerkreuz rechts,Guide",
	"Cross,Square,Circle,Triangle,Right paddle,Left paddle,R2,L2,Share,Options,R3,L3,Shifter 1,Shifter 2,Shifter 3,Shifter 4,Shifter 5,Shifter 6,Shifter R,Plus,Minus,Dial right,Dial left,Enter,PS":
		"Kreuz,Quadrat,Kreis,Dreieck,Rechte Wippe,Linke Wippe,R2,L2,Share,Options,R3,L3,Schaltung 1,Schaltung 2,Schaltung 3,Schaltung 4,Schaltung 5,Schaltung 6,Schaltung R,Plus,Minus,Drehregler rechts,Drehregler links,Enter,PS",
	"D-pad {0}": "Steuerkreuz {0:up=oben|right=rechts|down=unten|left=links}",
	"Lever {0} {1}": "Hebel {0} {1:forward=vor|back=zurück}",
	"Button {0}": "Taste {0}",

	// wheel-view.ts
	"Clutch [picture]": "Kuppl.",
	" left": " links",
	" right": " rechts",

	// calibration.ts
	"A short tap": "Kurzes Tippen",
	"Holding the key": "Taste halten",
	"Coming back to straight": "Zurück zur Mitte",
	"Tap three times": "Dreimal tippen",
	"Tap D or the right arrow quickly. Every tap should bring the white mark to the amber one.":
		"Tipp kurz auf D oder den rechten Pfeil. Jeder Tipp soll die weiße Marke zur gelben bringen.",
	"Now hold the key": "Jetzt die Taste halten",
	"Hold D or the right arrow for half a turn. Let go when the marks meet.":
		"Halt D oder den rechten Pfeil eine halbe Drehung lang. Lass los, wenn sich die Marken treffen.",
	"And back to straight": "Und zurück zur Mitte",
	"Hold A or the left arrow. Let go when the wheel is straight again.":
		"Halt A oder den linken Pfeil. Lass los, wenn das Lenkrad wieder gerade steht.",
	"Everybody taps a little differently. Try the wheel, and I set the keys to suit your fingers.":
		"Alle tippen ein bisschen anders. Probier das Lenkrad aus, und ich stelle die Tasten auf deine Finger ein.",
	"Start over": "Von vorn",
	"Or set it by hand": "Oder von Hand einstellen",
	"More means faster. The wheel only comes back by itself while the car rolls.":
		"Mehr heißt schneller. Von allein dreht das Lenkrad nur zurück, während das Auto rollt.",
	Defaults: "Standardwerte",
	"Use these keys": "Übernehmen",
	"{0}° off the mark": "{0}° daneben",
	"This time you were {0} on average, the first time {1}.":
		"Diesmal lagst du im Schnitt {0}, beim ersten Mal {1}.",
	"You were {0} off the mark on average, mostly {1}. With these keys the same taps would be {2}.":
		"Du lagst im Schnitt {0} daneben, meist {1:too far=zu weit|not far enough=zu kurz}. Mit diesen Tasten lägst du bei gleichem Tippen {2}.",
	"Try it": "Ausprobieren",
	"With these sliders": "Mit diesen Reglern",
	"New setting, so we start over.": "Neue Einstellung, also von vorn.",
	"Better?": "Besser?",
	"This should suit you": "Das sollte zu dir passen",
	"That was long. Tap it only.": "Das war lang. Tipp nur kurz.",
	"Hold it a little longer.": "Halt sie etwas länger.",
	"{0}. {1} to go.": "{0}. Noch {1}.",
};
