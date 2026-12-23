import type { Entries } from "../language.ts";

export const display: Entries = {
	// index.html
	"Rangierplatz · Trailer simulator": "Rangierplatz · Anhänger-Simulator",
	"Choose an exercise": "Übung wählen",
	"Training aids": "Hilfen beim Üben",
	"Hints, map and rewind": "Mit Hinweisen, Karte und Zurückspulen",
	"On your own, as in the test": "Ganz allein, wie in der Prüfung",
	Windows: "Fenster",
	"Car, trailer, seat and mirrors": "Auto, Anhänger, Sitz und Spiegel",
	"Weather, controls, sound and picture": "Wetter, Steuerung, Ton und Bild",
	"Keys and how to read the display": "Tasten und was die Anzeigen bedeuten",
	"Sound (N)": "Ton (N)",
	Sound: "Ton",
	"Pause (Esc)": "Pause (Esc)",
	Pause: "Pause",
	"Driving view. Drag to look around, or turn the wheel by its rim.":
		"Blick aus dem Auto. Zieh am Bild, um dich umzuschauen, oder dreh das Lenkrad am Kranz.",
	"Enlarge the left mirror": "Linken Spiegel vergrößern",
	"Enlarge the right mirror": "Rechten Spiegel vergrößern",
	"Position of car and trailer in the lane":
		"Lage von Auto und Anhänger in der Spur",
	Coach: "Coach",
	"Steering wheel": "Lenkrad",
	"Rewind 3 seconds (Backspace)": "3 Sekunden zurück (Rücktaste)",
	"Enlarge the map (M)": "Karte vergrößern (M)",
	Map: "Karte",
	Pedals: "Pedale",
	"Pause or continue the demonstration": "Vorführung anhalten oder fortsetzen",
	"Position in the demonstration": "Stelle in der Vorführung",
	"Go to a moment": "Zu einem Moment springen",
	Replay: "Wiederholung",
	Close: "Schließen",
	Solo: "Solo",
	Guided: "Geführt",
	Garage: "Garage",
	Settings: "Einstellungen",
	Help: "Hilfe",
	"Preparing the driving course…": "Der Übungsplatz wird vorbereitet…",
	"Why?": "Warum?",
	"Show me": "Zeig mal",
	"Back 3 s": "3 s zurück",
	"Step out": "Aussteigen",
	Enter: "Enter",
	"Tasks at the hitch": "Aufgaben an der Anhängekupplung",
	"Pre-drive check": "Abfahrkontrolle",
	"Something is wrong": "Etwas stimmt nicht",
	"Looks good": "Alles in Ordnung",
	"View result": "Ergebnis ansehen",
	"Ask for a spotter": "Einweisen lassen",
	Creep: "Langsam",
	Back: "Zurück",
	Example: "Beispiel",
	Point: "Anknicken",
	Follow: "Nachfahren",
	Straighten: "Strecken",
	"Take the wheel": "Selbst fahren",
	Practice: "Üben",

	// hud.ts
	"{0}%": "{0}\u00a0%",
	"Coffee left in the cup. Smooth driving keeps it there.":
		"So viel Kaffee ist noch im Becher. Ruhiges Fahren hält ihn drin.",
	"{0} in {1}": "{0} {1}",
	"Exit and lay-by": "Ausfahrt, Haltebucht",
	"Lay-by": "Haltebucht",
	"{0} driven": "{0} gefahren",
	"Axle to target {0} m": "Achse bis Ziel {0} m",
	"Kerb gap {0} m": "Zum Bordstein {0} m",
	"Hitch {0} behind you": "Deichsel {0} hinter dir",
	"Bend {0}° {1}": "Knick {0}° {1:left=links|right=rechts}",
	"Bend 0°": "Knick 0°",
	"km/h held": "km/h gehalten",
	"Limit {0} km/h": "Höchstens {0} km/h",
	"The instructor is driving.": "Der Coach fährt.",
	"Now you drive": "Jetzt fährst du",
	"{0} FPS · {1} · {2}× · {3} calls · {4}k triangles":
		"{0} FPS · {1} · {2}× · {3} Aufrufe · {4} Tsd. Dreiecke",

	// strip.ts
	Seat: "Sitz",
	Window: "Fenster",
	Outside: "Außen",
	Paths: "Spuren",
	Steer: "Lenken",
	Centre: "Mitte",
	"Hold speed": "Tempo halten",
	Look: "Schauen",
	"Lights and wipers": "Licht und Wischer",
	"Driving keys": "Fahrtasten",
	Views: "Ansichten",
	Clutch: "Kupplung",

	// actions.ts
	"Drive forward or accelerate": "Vorwärts fahren oder Gas geben",
	"Reverse or brake": "Rückwärts fahren oder bremsen",
	"Steer left": "Nach links lenken",
	"Steer right": "Nach rechts lenken",
	"Centre the wheel": "Lenkrad gerade stellen",
	Space: "Leertaste",
	"Creep, or clutch in Manual": "Langsam fahren, bei Schaltung kuppeln",
	"Hold this speed on the open road": "Tempo auf freier Strecke halten",
	"Shift up": "Hochschalten",
	"Shift down": "Herunterschalten",
	"Restart a stalled engine": "Abgewürgten Motor starten",
	"Signal right": "Rechts blinken",
	"Dipped headlights": "Abblendlicht",
	"Cycle the wipers": "Scheibenwischer umschalten",
	"Look left": "Nach links schauen",
	"Look right": "Nach rechts schauen",
	"Lean out and look back": "Hinauslehnen und zurückschauen",
	"Return to the driver's seat": "Zurück auf den Fahrersitz",
	"Walk around the rig": "Um das Gespann gehen",
	"Expand the map": "Karte vergrößern",
	"Show wheel paths": "Radspuren zeigen",
	"Step out at the hitch": "An der Anhängekupplung aussteigen",
	"Explain this step": "Diesen Schritt erklären",
	"Rewind a few seconds": "Ein paar Sekunden zurückspulen",
	Backspace: "Rücktaste",
	"Restart the exercise": "Übung neu starten",
	"Watch the last drive again": "Letzte Fahrt noch einmal ansehen",
	"Toggle sound": "Ton an oder aus",
	Esc: "Esc",
	Shift: "Umschalt",

	// simulator.ts
	"Equipment checks use the braked school box.":
		"Die Kontrollen übst du am gebremsten Kofferanhänger.",
	"Out here {0} is the brake, just like Space. The car does not reverse on the road.":
		"Hier draußen ist {0} die Bremse, genau wie die Leertaste. Rückwärts fährt das Auto auf der Straße nicht.",
	"Switch on your lights {with beam}. Automatic lights only see the dark.":
		"Schalte das Licht ein {with beam}. Die Automatik erkennt nur Dunkelheit.",
	"{0}. New\u00a0start.": "{0}. Neuer\u00a0Start.",
	"Back to my drive": "Zurück zu meiner Fahrt",
	"You have the wheel.": "Du bist am Steuer.",
	"Stop before you get out.": "Halt an, bevor du aussteigst.",
	"Stop before walking around in Solo.":
		"Halt in „Solo“ an, bevor du herumgehst.",
	"The wipers work in rain. Choose it in Settings.":
		"Die Wischer laufen nur bei Regen. Wähl ihn in den Einstellungen.",
	"Wipers · {0}":
		"Wischer · {0:off=aus|intermittent=Intervall|continuous=durchgehend}",
	"Cruise control works on the open road.":
		"Der Tempomat geht nur auf freier Strecke.",
	"Wheel paths are available in Guided mode.":
		"Radspuren gibt es nur in „Geführt“.",

	// drive-loop.ts
	"Forward correction · {0} of 3": "Korrekturzug · {0} von 3",
	"Ask for a spotter first. Nobody can see behind the trailer yet.":
		"Lass dich erst einweisen. Hinter dem Anhänger passt noch niemand auf.",

	// drive-hud.ts
	Gears: "Gänge",
	"Gear {0}, key {1}": "Gang {0}, Taste {1}",
	"Gear {0}": "Gang {0}",
	"Parking brake, key 5": "Handbremse, Taste 5",
	"Restart the engine, key O": "Motor starten, Taste O",
	Restart: "Starten",

	// gear-lever.ts
	"Stop before changing direction.":
		"Halt an, bevor du die Richtung wechselst.",
	"The yard only needs 1, 2 and reverse.":
		"Auf dem Platz genügen 1, 2 und rückwärts.",
	"The throttle drives {0}":
		"Mit Gas geht es {0:backwards=rückwärts|forwards=vorwärts}",
	Stalled: "Abgewürgt",
	"Choose first gear": "Ersten Gang einlegen",
	"Hold the clutch to shift": "Zum Schalten Kupplung halten",
	"Hold the brake to shift": "Zum Schalten Bremse halten",
	"Release the parking brake": "Handbremse lösen",
	"{0} rpm": "{0} U/min",
	"{0} · Clutch {1}%": "{0} · Kupplung {1}\u00a0%",

	// drive-controls.ts
	"The exercise starts again with this change when you close the window.":
		"Die Übung beginnt mit dieser Änderung neu, wenn du das Fenster schließt.",
	Gearbox: "Getriebe",
	"Feel of the steering with keys and mouse": "Lenkgefühl mit Tasten und Maus",
	"More weight slows your keys down. Self-centring is how quickly the wheel unwinds when you let go. A real steering wheel has a weight of its own.":
		"Mehr Widerstand macht deine Tasten langsamer. Die Rückstellung sagt, wie schnell das Lenkrad zurückdreht, wenn du loslässt. Ein echtes Lenkrad hat sein eigenes Gewicht.",
	"Slope, surface and load": "Gefälle, Belag und Ladung",
	"A positive slope rises towards the top of the map. The load changes how the rig pitches and leans. This is an experiment, not advice on loading.":
		"Bei positiver Steigung geht es zum oberen Kartenrand bergauf. Die Ladung ändert, wie das Gespann nickt und sich neigt. Das ist ein Experiment, kein Rat zum Beladen.",
	"Level road, balanced load": "Ebene Straße, Ladung mittig",

	// drive-settings.ts
	"Steering weight": "Lenkwiderstand",
	"Self-centring": "Rückstellung",
	"Slope to the north": "Steigung nach Norden",
	"Rough surface": "Rauer Belag",
	"Weight on the tow ball": "Stützlast",
	"Load to the right": "Ladung nach rechts",
	Assisted: "Einfach",
	"W drives forwards, S brakes and drives back.":
		"W fährt vorwärts, S bremst und fährt zurück.",
	"Forward and Back move the rig, and each of them brakes while it rolls the other way.":
		"Mit „Vorwärts“ und „Zurück“ bewegst du das Gespann. Rollt es gerade in die andere Richtung, bremst du damit.",
	"The right trigger drives forwards, the left one brakes and drives back.":
		"Der rechte Trigger fährt vorwärts, der linke bremst und fährt zurück.",
	"Shift down to drive backwards and up to drive forwards again.":
		"Schalte herunter, um rückwärts zu fahren, und hoch, um wieder vorwärts zu fahren.",
	"The car picks its gear and holds itself on a hill.":
		"Das Auto wählt den Gang selbst und rollt am Berg nicht weg.",
	Automatic: "Automatik",
	"W is the throttle and S the brake. Hold the brake to choose P, R, N or D with the keys 1 to 4.":
		"W ist das Gas und S die Bremse. Halt die Bremse und wähl mit den Tasten 1 bis 4 P, R, N oder D.",
	"Hold the brake to choose P, R, N or D.":
		"Halt die Bremse und wähl P, R, N oder D.",
	"The right trigger is the throttle and the left one the brake. Hold the brake to choose P, R, N or D with the D-pad.":
		"Der rechte Trigger ist das Gas und der linke die Bremse. Halt die Bremse und wähl mit dem Steuerkreuz P, R, N oder D.",
	"Hold the brake to choose P, R, N or D with your paddles or lever.":
		"Halt die Bremse und wähl mit den Schaltwippen oder dem Hebel P, R, N oder D.",
	"The car creeps as soon as you let go of the brake.":
		"Das Auto kriecht los, sobald du die Bremse loslässt.",
	Manual: "Schaltung",
	"W is the throttle, S the brake and Shift the clutch. Hold the clutch to choose a gear with the keys 1 to 4, and 5 for the parking brake. On the open road the clutch works by itself, and the keys 1 to 6 are the gears.":
		"W ist das Gas, S die Bremse und Umschalt die Kupplung. Halt die Kupplung und wähl mit den Tasten 1 bis 4 einen Gang, mit 5 die Handbremse. Auf freier Strecke geht die Kupplung von allein, und die Tasten 1 bis 6 sind die Gänge.",
	"Hold the clutch to choose a gear. On the open road the clutch works by itself.":
		"Halt die Kupplung, um einen Gang zu wählen. Auf freier Strecke geht die Kupplung von allein.",
	"The right trigger is the throttle, the left one the brake and X the clutch. Hold the clutch to change gear with the D-pad. On the open road the clutch works by itself.":
		"Der rechte Trigger ist das Gas, der linke die Bremse und X die Kupplung. Halt die Kupplung und schalte mit dem Steuerkreuz. Auf freier Strecke geht die Kupplung von allein.",
	"Press the clutch to change gear with your paddles or lever. Without a clutch pedal, Shift is the clutch in the yard, and on the open road it works by itself.":
		"Tritt die Kupplung und schalte mit den Schaltwippen oder dem Hebel. Ohne Kupplungspedal ist auf dem Platz Umschalt die Kupplung, und auf freier Strecke geht sie von allein.",
	"The engine can stall.": "Der Motor kann ausgehen.",

	// instruments.ts
	rpm: "U/min",
	"ENGINE STOPPED": "MOTOR AUS",

	// device-news.ts
	"Turn your wheel to the centre to take over.":
		"Dreh dein Lenkrad zur Mitte, dann übernimmst du.",
	"Let go of the throttle once, then drive.":
		"Geh einmal vom Gas, dann fahr los.",
	"The pedals of {0} are not connected.":
		"Die Pedale von {0} sind nicht angeschlossen.",
	"{0} is not set up yet.": "{0} ist noch nicht eingerichtet.",
	"{0} is connected.": "{0} ist verbunden.",
	"Set it up": "Einrichten",

	// main.ts
	"The 3D picture could not start. Turn on WebGL 2 and hardware acceleration in the browser, then reload the page.":
		"Das 3D-Bild konnte nicht starten. Schalte im Browser WebGL 2 und Hardwarebeschleunigung ein, dann lade die Seite neu.",
	"The spotter is there. If you lose sight of them, stop.":
		"Jetzt passt hinten jemand auf. Siehst du die Person nicht mehr, halt an.",

	// audio.ts
	"Choose a mono or stereo engine recording.":
		"Wähl eine Motoraufnahme in Mono oder Stereo.",
	"Choose at least one second of steady engine idle.":
		"Wähl mindestens eine Sekunde gleichmäßigen Leerlauf.",
	"Recording too quiet. Choose a clip with audible idle.":
		"Die Aufnahme ist zu leise. Wähl eine mit hörbarem Leerlauf.",
	"Enter the recorded idle speed from 500 to 1500 RPM.":
		"Gib die Leerlaufdrehzahl der Aufnahme ein, 500 bis 1500 U/min.",
	"Choose a non-empty recording up to 12 MiB.":
		"Wähl eine Aufnahme bis 12 MiB, die nicht leer ist.",
	"Could not read the recording. Try a short WAV or MP3 file.":
		"Die Aufnahme ließ sich nicht lesen. Versuch es mit einer kurzen WAV- oder MP3-Datei.",

	// idle-recording.ts
	"Use the sound of my own engine": "Den Klang meines eigenen Motors verwenden",
	"Record 1 to 8 seconds of steady idling, up to 12 MiB. The file stays on this device and is used until you close the page.":
		"Nimm 1 bis 8 Sekunden gleichmäßigen Leerlauf auf, höchstens 12 MiB. Die Datei bleibt auf diesem Gerät und gilt, bis du die Seite schließt.",
	"Recording of the idling engine": "Aufnahme des Motors im Leerlauf",
	"Engine speed in the recording": "Drehzahl in der Aufnahme",
	"Use recording": "Aufnahme verwenden",
	"Back to the original": "Zurück zum Original",
	"In use: {0}": "Du hörst: {0}",
	"The original engine sound is in use.":
		"Du hörst den ursprünglichen Motorklang.",
	"Choose an audio file first.": "Wähl zuerst eine Audiodatei.",
	"Preparing the recording…": "Die Aufnahme wird vorbereitet…",
	"The file could not be opened.": "Die Datei ließ sich nicht öffnen.",
};
