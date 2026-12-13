# Vehicle setup and conditions

Choose **Touring** or **Sport** in the top bar to open **Vehicle setup**. On a narrow screen, look for the steering wheel icon. Adjust the [vehicle](#match-the-dimensions), [view](#drivers-view) or [keyboard](#calibrate-keyboard-steering). The weather button opens [Practice settings](#weather-and-street-layout).

## Match the dimensions

Select the trailer first. Each preset loads its own starting measurements, masses and brake setting. The box, canvas-covered trailer, caravan and tandem horse trailer have an overrun brake by default. The open utility trailer starts unbraked. For equipment checks and coupling exercises, the simulator temporarily substitutes the braked school box if **Overrun brake** is off. Starting a [mock exam](mock-exam.md) with an unbraked trailer uses the school box throughout the sequence.

Enter distances in steps of 0.01 m and loaded masses in whole kilograms. Both hitch measurements meet at the centre of the tow ball.

| Measurement | School box | Range |
| --- | ---: | ---: |
| Car wheelbase | 2.73 m | 2.40–3.05 m |
| Rear axle to hitch | 1.07 m | 0.85–1.30 m |
| Hitch to axle | 3.10 m | 2.40–3.90 m |
| Overall width | 1.98 m | 1.86–2.14 m |
| Roof height | 2.38 m | 1.65–3.20 m |
| Loaded car | 1,690 kg | 1,200–2,500 kg |
| Loaded trailer | 900 kg | 200–2,200 kg |

- **Car wheelbase** runs from the centre of the front axle to the centre of the rear axle.
- **Rear axle to hitch** runs from the car’s rear axle to the tow ball. Include the distance beyond the bumper.
- **Hitch to axle** includes the part under the box. On the tandem, measure to the midpoint between the two axles.
- **Overall width** is the outside trailer width. Measure height from the road. The open utility trailer uses **Sideboard height** between 0.90 and 1.50 m.

Choose **Apply setup**. Changing the active rig’s trailer type, dimensions, mass, brake setting or mirror extensions restarts the exercise. On the **Vehicle** tab, **Use defaults** restores the original rig and view in the form.

### Save your school rig

Tick **Save vehicle and view as my school rig** and choose **Apply setup**. This saves one preset separately from the last setup you applied. You can experiment with other trailers, then choose **Load school rig** and **Apply setup**. Saving again replaces that preset.

Your latest vehicle, view, keyboard settings and [recent results](exercises.md#read-your-result) stay in the same browser when local storage is available. If saving fails, the changes still work for the current session.

### Compare two trailers

Open **Compare with your driving-school rig**. These comparisons use the same car, a level road and default loading settings. The bend test holds 120° at the rim. Changing the gearbox, slope or loading sliders for a live drive can change the distances you experience.

| Preset | Hitch to axle | Loaded trailer | Half-second reverse input to rest | Bend after 3 m in reverse |
| --- | ---: | ---: | ---: | ---: |
| Driving-school box | 3.10 m | 900 kg | 0.20 m | 19.93° |
| Open utility | 2.45 m | 440 kg | 0.27 m | 24.63° |
| Touring caravan | 3.78 m | 1,350 kg | 0.15 m | 17.25° |

Try **Start the bend** twice, changing only the hitch-to-axle distance. The shorter distance produces a larger bend over the same reversing distance. The other comparisons estimate the diameter traced by the outer front tyre at full lock and the braking distance from 8 km/h, excluding reaction time. Use instructor measurements to compare the model with your training car.

## Driver’s view

On the **Vehicle** tab, choose Touring’s twin dials or Sport’s central tachometer and lower driving position. Both use the same driving model. **Hands on the wheel** and **Head and seat motion** control the animated hands and camera movement. **Hand-over-hand steering animation** changes how the visible hands move during large steering inputs. Motion starts off if your browser reports a preference for reduced motion.

Open **Seat & mirrors** and check the preview as you adjust. **Field of view** sets the vertical angle from 50° to 82°, with 65° as the default. Narrow displays may widen it to keep both hands in view. A wider view includes more of the dashboard and makes distant objects look smaller.

1. Set **Seat height** and **Seat forward** first. Moving the seat changes both reflections.
2. Aim each mirror independently. Increase **outward** to see more road. Reduce **up** to bring more of the kerb into view. Check the trailer edge on each side.
3. Increase **Convexity** to widen the view. Objects can look smaller. **Extended towing mirrors** move both mirrors farther out and increase the space they need beside parked vehicles.

Choose **Apply setup**. Adjusting the seat, mirror aim or convexity alone keeps your current attempt.

## Calibrate keyboard steering

In **Vehicle setup**, choose **Keyboard**. The drive pauses during the drill.

1. Tap <kbd>D</kbd> three times as you normally would. Aim for 15° per tap. The dial resets between taps.
2. Hold <kbd>D</kbd> and release near 180° right. Then hold <kbd>A</kbd> and release near centre. The left and right arrow keys also work.
3. Compare **First run** and **Estimate**. The estimate uses the same key timings with the suggested settings. Choose **Repeat drill** to measure your actual second run.
4. Choose **Apply steering** to keep the response, or **Use defaults** and **Apply steering** to restore it.

You can skip the drill and set **Tap sensitivity**, **Sustained turn** and **Rolling return** separately. The drill adjusts the first two. Rolling return controls how quickly the wheel unwinds as you move. Calibration keeps the steering ratio, vehicle geometry and exercise targets fixed.

## Transmission, terrain and hardware

The weather button also opens the controls for driving feel. For [gear selection, parking brake, clutch and steering wheel calibration](driving-controls.md), start with a level road and change one setting at a time.

- **Transmission** offers Assisted, Automatic and Manual. In Automatic and Manual, <kbd>S</kbd> brakes and the selector sets direction.
- **Road and loading** adjusts slope, surface texture, tow ball load and sideways load offset. These are simulation settings. The reference distances above use the defaults.
- **Steering and hardware** adjusts steering weight and self-centring and can learn wheel and pedal axes. These settings are separate from the keyboard drill.

Changing these controls restarts the exercise when applied. The handling settings last until reload. For optional steering torque on compatible Mac hardware, see the [native host guide](../native/README.md).

## Weather and street layout

Choose the weather button, initially **Clear**, to open **Practice settings**. On a narrow screen, look for the sun icon. Finish with **Apply settings**.

- **Weather** offers Clear, Overcast, Rain, Fog and Night. At night, press <kbd>L</kbd> for dipped beams. Watch the illuminated road ahead and the light behind the trailer in reverse. Rain reduces grip under firm braking. Try the braking comparison in **Vehicle setup** with Clear and Rain.
- **Windscreen wipers** start on Intermittent. In rain, press <kbd>I</kbd> to cycle through Continuous, Off and Intermittent. With the wipers off, water collects on the glass. The windscreen wipers leave droplets on the side glass and mirrors.
- **Street layout** offers Open streets, Parked cars, or Tight gaps and blocked lanes in **Reverse straight**, **Right turn**, **Reverse left** and **Drive through town**.
- **Moving road users** affects [Drive through town](exercises.md#drive-through-town). Choose a car, a cyclist and pedestrian, all three together or an empty junction.

[Reversing challenges](challenges.md) have their own sites and crossing options. Changing the street layout restarts the attempt. Changing moving traffic restarts the town exercise. Weather and wiper changes let you continue from the same position.

## Sound

Sound starts off. Press <kbd>N</kbd> or select the **Sound** button with the speaker icon in the header. To adjust the volume, open **Practice settings**, move **Volume** and choose **Apply settings**. Moving the slider also selects **Vehicle and surroundings**. Untick it to mute the simulator.

### Use your own engine recording

1. In **Practice settings**, open **Use my own idle sound**. Choose at least one second of steady idle in mono or stereo, up to 12 MiB. The simulator uses the first eight seconds of longer recordings.
2. Set **Recorded idle speed** to the engine speed in the clip, from 500 to 1,500 rpm. The default is 820 rpm.
3. Choose **Load recording**. If sound is already on, the engine changes immediately. Otherwise choose **Apply settings** to enable sound.

The recording stays on this device for this session only. Choose **Use original** to switch back immediately.

## Driving aids

The same **Practice settings** panel has two options for Guided.

- **Show wheel paths on the road** turns the projected tracks on or off. You can also press <kbd>T</kbd>.
- **Suggest a steering angle** controls the amber dot and **Aim** reading. Switch it off to practise judging the turn in the mirrors while keeping the map and rewind.

You can adjust either aid during an attempt. In **Instructor**, choose **Full cues** to keep steering suggestions visible as you progress. [Adaptive and By eye](instructor.md#change-the-amount-of-help) can hide the suggestion even when the box is ticked. Switching between **Guided** and **Solo** starts again. Reloading resets practice conditions and aids.

[Practice guide](README.md) · [Read the map](controls.md#read-the-map) · [Simulation and limits](simulation.md)
