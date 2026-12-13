# Troubleshooting

[Opening the simulator](#opening-the-simulator) · [Driving](#driving) · [Guidance](#guidance) · [Finishing](#finishing)

## Opening the simulator

### I cannot find Rangierplatz.html

If you have the project files, [build the offline file](development.md#build-the-offline-file). Open `dist/Rangierplatz.html`. The top-level `index.html` is the development entry point and expects the [local server](development.md#run-locally).

### The driving view does not load

If you see **Could not start 3D rendering**, check that the browser supports WebGL 2 and that hardware acceleration is enabled. Restart the browser after changing its graphics settings, then reopen the file. If the problem persists, try a different WebGL 2 browser.

### The gamepad does not respond

1. Close any open dialogue, click the simulator and release both sticks and triggers. Press a controller button.
2. Open **Controls** with <kbd>H</kbd>. Look for **Gamepad · Connected**. Reopen the panel after connecting a controller to refresh the status.
3. If you have the source, try the [local server](development.md#run-locally). Some browsers restrict controller access for local files.

In **Practice settings → Steering and hardware**, select **Standard gamepad**. The simulator then uses the first controller the browser reports with a standard mapping. If you steered with the mouse or keyboard, let the left stick return to neutral before moving it again. See [MDN’s gamepad guide](https://developer.mozilla.org/en-US/docs/Web/API/Gamepad_API/Using_the_Gamepad_API) for browser behaviour.

### My saved setup or history is missing

Open the simulator in the browser and location you used before. Local files and the development server can have separate storage. If the browser blocks storage, the current setup lasts only for this session. In **Vehicle setup**, use **Load school rig** and **Apply setup** if you saved a separate preset.

### My idle recording does not play

Check that **Sound** is on and the file name appears next to **Active** in [Use my own idle sound](vehicle-setup.md#use-your-own-engine-recording). If the browser cannot read the file, try a short WAV or MP3 with a clearly audible engine from the start. Reloading the page restores the original sound.

### My steering wheel or pedals do not respond

Check the device and each learned axis in [Steering and hardware](driving-controls.md#connect-a-steering-wheel). Start with the wheel centred and pedals released. Select Automatic or Manual to use the accelerator in reverse. Browser vibration and steering torque are separate features. For optional torque on compatible Macs see the [native host](../native/README.md).

### The instructor is silent

Open **Instructor**, enable **Spoken cues** and choose **Test voice**. Local English voice availability varies. Pressing <kbd>N</kbd> controls the car and surroundings separately. Check [Adaptive or By eye](instructor.md#change-the-amount-of-help) if routine cues disappear.

## Driving

### S brakes instead of reversing

Select **Assisted · W / S** to reverse with <kbd>S</kbd>. In **Automatic**, stop and hold the brake, press <kbd>2</kbd> to select reverse, then release the brake to creep. In **Manual**, hold <kbd>Shift</kbd> to press the clutch, select reverse with <kbd>2</kbd>, release the parking brake with <kbd>5</kbd> on level ground, then hold <kbd>W</kbd> and release the clutch. Select a direction again after a normal rewind or demo handover. The <kbd>P</kbd> key opens review. Automatic Park uses <kbd>1</kbd>.

### The engine stalls or the vehicle rolls on release

For a Manual stall, brake to a stop, hold <kbd>Shift</kbd> and press <kbd>O</kbd>. Apply throttle as you release the clutch. Automatic can creep in gear. Both gearboxes can roll on a slope. Use <kbd>S</kbd> or <kbd>Space</kbd> for braking. See [Driving controls](driving-controls.md).

### I cannot reverse in Solo

In **Reverse left**, select **Request a spotter before reversing** on each new Solo attempt. If you’re in **Walk around**, choose **Driver**. If the attempt has already ended, open **View result** and choose **Try again**.

### The wheel stays turned when I stop

With keyboard steering, the wheel gently unwinds while rolling and holds its angle at rest. Hold <kbd>C</kbd> to centre the front wheels. If the trailer is already at an angle, it can keep turning as you reverse with centred wheels. Try [Pull forward](exercises.md#pull-forward) to see how the bend changes in the other direction.

### Small corrections turn the wheel too far

Open **Vehicle setup → Keyboard** and lower **Tap sensitivity** or run the [calibration drill](vehicle-setup.md#calibrate-keyboard-steering). Choose **Repeat drill** to compare your second attempt with the first. Choose **Apply steering** to keep the changes.

### The trailer fills the mirror

Open **Vehicle setup → Seat & mirrors**. Set the seat first, then move the affected mirror slightly outward. Try **Extended towing mirrors** with a wide trailer. Applying extensions changes the vehicle footprint and starts a fresh attempt.

### Dragging moves the view instead of the wheel

Release any look or mirror keys. Press <kbd>F</kbd>, then start the drag on the outer rim and turn it in an arc. Dragging from the centre of the wheel or elsewhere in the scene turns your head. In **Walk around**, scrolling changes the viewing distance.

### The car stops after contact

In **Guided**, release the drive key. Move away in the opposite direction or rewind with <kbd>Backspace</kbd>. Contact ends a Solo attempt. Contact with a moving road user ends either mode. Select **Try again** or press <kbd>R</kbd>.

## Guidance

### Watch demo or Take the wheel is missing

The demo is available during an open **Reverse left** attempt in **Guided**. Press <kbd>F</kbd> to return to **Driver** and close the enlarged map. If only the map is in the way, press <kbd>M</kbd> once instead. Select **Watch demo** to reveal **Turn in**, **Follow**, **Straighten** and **Take the wheel**.

Starting the demo resets the current attempt. To pause and inspect your own position instead, release the drive key and let the car stop.

### The amber dot is missing

- In **Guided**, check **Practice settings** and enable **Suggest a steering angle**. If the window is very short, make it taller to see the scale.
- **Instructor → Adaptive** can hide the target after successful repetitions. Try **Full cues**. **By eye** also hides routine targets during Reverse left.
- While watching the demo you see the example driver’s wheel position. Choose **Take the wheel** for live suggestions.
- If the coach says **Missed the opening**, **Too much bend** or **Off the example path**, stop and look at the mirrors. Rewind to an earlier position or reposition. At **Stop here**, brake to finish.

### Rewind does not take me back to the start

Rewind restores about three seconds of movement at a time. After **Take the wheel** the driving history begins at the handover. For an earlier demo position, start **Watch demo** again and use the slider. Press <kbd>R</kbd> for a fresh attempt.

Rewind is unavailable in Solo, during pre-drive checks, hitch checklist work and the brake check, or after a result.

### Replay my drive is missing

Press <kbd>P</kbd> after starting a manoeuvre. A new attempt, a page reload or **Watch demo** clears the previous recording. **Take the wheel** starts a fresh recording from the handover. Older entries in **Recent results** contain summaries only. In Solo, finish the attempt before using **Overhead** or **Compare**. **Drive from here** is unavailable during mock exams and pre-drive checks. **Compare** is for driving sections. See [Replay your drive](controls.md#replay-your-drive).

## Finishing

### I reached the marker but the attempt is still open

Come to a complete stop. If you chose **Take the wheel** at the very end of the demo, the vehicles were already stationary. In Assisted, creep back briefly with <kbd>Shift</kbd> + <kbd>S</kbd> and brake with <kbd>Space</kbd>. The simulator registers the finish when you come to a stop.

The amber ring marks one example axle position. The other conditions depend on the exercise.

- **[Reverse straight](exercises.md#reverse-straight)** can show **0.0 m to the stop mark** even when you’re too far sideways. Check the axle between the markers, alignment and the 1 m kerb gap.
- **[Reverse left](exercises.md#reverse-left)** needs the nose of the car and the tail of the trailer clear of the junction. Check both ends of the wider vehicle’s right edge against the bright strip.
- **[Drive through town](exercises.md#drive-through-town)** needs the entire car and trailer inside the bay. Check the near and far stripes.

### Step out does not appear

In **Couple the trailer**, choose **Driver** and stop before the tow ball passes the socket. The simulator checks all of these conditions together.

- The car is stationary and clear of contact.
- The ball is level with the socket or less than 17 cm short of it.
- The sideways offset is less than 14 cm.
- The car is less than 14° out of line with the trailer.

If you overshoot, pull forward to line up or rewind in Guided. The remaining gap closes when you select **Engage coupling**.

### The brake check does not finish

In Assisted release <kbd>Shift</kbd>. Creep speed is too low for the check. In Automatic select Drive. In Manual select first, release the parking brake and engage the clutch with throttle. Depress the clutch again while braking to avoid stalling. Drive forward, start braking at 5–8 km/h and hold the brake continuously until stopped. If you started braking outside that range, release the brake before trying again.

### I looked both ways but the town exercise ended

The simulator checks the camera direction **while stopped** at the line. Wait until the last road user has cleared the junction. Earlier looks during the crossing expire. Return to **Driver** with <kbd>F</kbd>. Hold <kbd>B</kbd>, then <kbd>X</kbd>, before moving off. A mirror close-up or a look back along the trailer does not count. Keep the left indicator on when leaving the line.

### I signalled right but the town exercise ended

The right indicator must be on both **before** you move towards the bay and **as** you start pulling in. The wheel returning towards centre after a steering correction can cancel an earlier signal. Check the right arrow in the lighting toolbar. If it’s off, press <kbd>K</kbd> again before moving over.

[Practice guide](README.md) · [Controls](controls.md) · [Exercise requirements](exercises.md)
