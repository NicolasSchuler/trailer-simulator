# How Rangierplatz compares with other driving simulators

**Start with a replay of the learner’s own reverse and a setup that matches the driving-school vehicle.** Someone who sees the trailer swing too far needs to know when the bend began, how much steering they applied and what was visible in the mirror at that instant. An adjustable view and a replay can answer those questions on an ordinary laptop.

This comparison uses manufacturer descriptions, software manuals and the [simulation model](simulation.md). The reference products were not road-tested for this comparison. A documented feature does not establish accuracy, learning outcomes or a German test requirement.

## What other simulators offer

| Reference | Documented capabilities | How Rangierplatz compares |
| --- | --- | --- |
| [Simutech driving-school simulator](https://www.simutech.de/simulatoren-ueberblick/simutech-fahrschulsimulator/?L=0) | Module 11 includes the 90° BE reverse to the left. Other features include replay from several viewpoints, kerb-oriented mirror adjustment in parking exercises and rain that affects braking. | Press **P** to replay your current attempt. Switch from the driver’s recorded view to overhead at the same instant. Both side mirrors have independent aim. Rain affects braking and windscreen visibility. |
| [DEGENER 360° simdrive BE](https://www.degener.de/produkt/360-simdrive-zusatzmodul-anhaenger-be/) | The module offers a small unbraked trailer, a covered trailer, a caravan and a two-axle horse trailer. It also offers additional towing mirrors. | Choose a school box, open utility, canvas-covered trailer, caravan or tandem horse trailer. Adjust dimensions, brakes, loaded mass and towing mirrors. The tandem uses a single effective turning centre with a scrub estimate. |
| [Vogel cockpit](https://www.vogel-system.de/de/vogel-system/simulator) and [training reports](https://www.vogel-system.de/de/news/2026_q1/simulatorstunden-in-fahren-lernen) | The cockpit has a direct-drive wheel and physical stalks. Learners can review progress in observation, signalling and braking separately. | Map a wheel and pedals, then review signals, accepted side checks and braking in up to 30 saved results. Camera direction can establish which way the learner looked in the simulation. Attention and real-world observation still need an instructor. |
| [Live for Speed controls](https://en.lfsmanual.net/wiki/Options/Controls) | Keyboard steering has independent steering and return rates and configurable fast and slow inputs. | **Vehicle setup → Keyboard** measures three taps, a sustained turn and an unwind. Try a second run with the suggested response and compare overshoot. Steering weight and self-centring are adjustable separately. The model’s steering ratio stays fixed. |
| [BeamNG mirrors](https://documentation.beamng.com/modding/vehicle/sections/mirrors/), [steering hardware](https://documentation.beamng.com/support/hardware/steering_wheel_setup/) and [engine audio](https://documentation.beamng.com/modding/vehicle/sections/sounds/engine_audio/) | BeamNG supports adjustable mirror geometry including convex surfaces, wheel torque calibration, and separate engine and exhaust layers. | Adjust the seat, mirror aim and convexity. Load a local idle recording to add the sound of the school car. Learn wheel and pedal axes and enable rumble where supported. The optional [Mac host](../native/README.md) adds a centring spring. Its force follows wheel position and speed and lacks measured tyre or steering-rack feedback. |
| [City Car Driving](https://store.steampowered.com/app/493490/City_Car_Driving/?l=english) | The publisher describes moving traffic, pedestrians, vehicles emerging into the lane and recording for error review. | **Drive through town** stages a car, cyclist and pedestrian at the junction. The exercise requires waiting and checking again. A pedestrian or cyclist can cross behind the trailer in [Challenges](challenges.md). Road users follow scripted paths. |
| [SCS Driving Academy](https://blog.scssoft.com/2024/10/driving-academy-release.html) | The truck-training scenarios progress in difficulty and include replay for reviewing manoeuvres. | Jump to the first departure from an example, preview different steering and resume Guided driving from a recording. The [instructor](instructor.md) recommends practice from recent attempts. |

## Try the changes

1. **Find the start of the bend.** After a reverse, open [your replay](controls.md#replay-your-drive) before restarting. Choose a steering event, slow playback to ¼× and switch to Overhead. Use Shift with the arrow keys to step by a tenth of a second. Find the first change in hitch angle and look for the matching cue in the mirror.
2. **Match the school rig.** In [Vehicle setup](vehicle-setup.md), save measured dimensions, seating position and mirror settings. Compare the predicted turning circle, half-second reverse, bend after three metres and braking distance with measurements from your instructor. The defaults are estimates.
3. **Compare steering runs.** Repeat the keyboard drill. Then complete the same exercise twice and expand the latest **Recent results** entry. The [matching rules](exercises.md#read-your-result) keep the rig, handling, inputs and conditions comparable. A short failed attempt can have fewer corrections than a completed one. Read the result before drawing conclusions.
4. **Change one condition.** Try the [town junction](exercises.md) empty, then with moving road users. Repeat in rain. Change wipers with **I** and use the setup panel to compare the braking estimates on wet and dry ground.
5. **Practise a difficult launch.** In [Manual](driving-controls.md), learn the clutch on level ground. Add a slight slope, then compare the tendency to roll with Automatic. The model covers low speeds, reverse and two manual forward gears.
6. **Test what you remember.** Try ten [Catch the trailer](instructor.md) repetitions with adaptive cues. Switch to a [blind-side approach](challenges.md), then run the [mock exam](mock-exam.md) without prompts. Keep the report’s first-try count separate from the number of stages you eventually completed.

## What still needs validation

A wheel spring cannot reproduce measured changes in tyre force. The trailer model omits high-speed sway and lateral slip. The town route samples a single junction. The simulator can check a camera turn and a request for a spotter, but only a human observer can judge what a learner saw and how they responded. A mock report covers the five simulated activities only.

## How to judge improvements

Use the [same set of driving exercises and rig dimensions](development.md) to catch regressions. For steering feel, compare the number of overshoots, time held at full lock and forward corrections on repeated runs. Keep keyboard, mouse and controller results separate. For transfer to a real car, compare with a known vehicle and instructor observations. The scripted runs verify that the exercises are achievable within the model.

[Practice guide](README.md) · [Controls](controls.md) · [Model and limits](simulation.md)
