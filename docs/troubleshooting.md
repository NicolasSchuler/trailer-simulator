# Troubleshooting

Find what you see, then try the steps in order.

[Starting the app](#starting-the-app) · [Driving](#driving) · [Coach and replay](#coach-and-replay) · [Finishing an exercise](#finishing-an-exercise) · [Devices and sound](#devices-and-sound)

## Starting the app

### The 3D picture could not start

The app needs WebGL 2 and hardware acceleration.

1. Switch on hardware acceleration in the settings of your browser and restart it.
2. Update the browser, or try Chrome, Edge, Firefox or Safari.

### macOS does not open the app

The app is not registered with Apple. [Allow it once](../native/README.md#open-it-for-the-first-time).

### Windows warns about the installer

The installer is not signed. In the window of SmartScreen, choose **More info → Run anyway**. Do this only with a file from [GitHub Releases](https://github.com/NicolasSchuler/trailer-simulator/releases).

### The page stays empty when I open index.html

`index.html` in the source folder is only for development. Open `Rangierplatz.html` instead, or [build it](development.md#build-the-offline-file).

### The picture is not smooth

1. Choose **Settings → Sound and picture → Picture quality → Automatic** and drive for ten seconds. The app lowers the quality until it is smooth.
2. If that is not enough, choose **Low** and make the window smaller.
3. Plug in a laptop. Many slow down their graphics on battery.
4. Check that the browser uses hardware acceleration.

**Show the frame rate** in the same place tells you whether a step helped.

### My stars and settings are gone

They are stored in one browser at one address. The website, the file on your disk and another browser each have their own. A private window forgets everything when you close it.

## Driving

### S brakes instead of reversing

You have chosen **Automatic** or **Manual**. There the gear decides the direction, and <kbd>S</kbd> is always the brake. [Drive with an automatic](driving-controls.md#drive-with-an-automatic) or [with a clutch](driving-controls.md#drive-with-a-clutch), or go back to **Settings → Driving → Gearbox → Assisted**.

On the open road, let go of <kbd>S</kbd> once when you stand. Then press it again to reverse.

### The engine stalls

Brake until you stand. Hold <kbd>Shift</kbd>, press <kbd>O</kbd> and set off with more throttle. Let the clutch come up before you stop pressing <kbd>W</kbd>.

### The car rolls when I let go

That is right in Automatic and Manual, and on the open road. Brake with <kbd>S</kbd>. When you stand, press <kbd>5</kbd> for the parking brake or choose **P**.

### The car does not reverse

- In **Reverse left**, choose **Ask for a spotter** first, in Guided and in Solo. You need it again for every new try.
- On the open road, <kbd>S</kbd> is the brake. The car does not reverse there.
- If you are outside, press <kbd>F</kbd> to get back into your seat.

### One tap turns the wheel too far

[Match the keys to your fingers](vehicle-setup.md#calibrate-keyboard-steering).

### The wheel stays turned when I stop

A real one does that too. Hold <kbd>C</kbd> to centre it. If the trailer stands at an angle, a straight wheel is not enough: [pull forward](exercises.md#pull-forward).

### The view moves instead of the wheel

Press <kbd>F</kbd>. Then take hold of the outer rim and drag it in a circle. Dragging anywhere else turns your head.

### The car stops and does not go on

You have touched something. In Guided, drive away in the other direction, or press <kbd>Backspace</kbd> to rewind. If the drive has ended, press <kbd>R</kbd>.

### The trailer fills the mirror

Set your seat first, then turn that mirror a little outward. Wide trailers need the extended towing mirrors. [Seat and mirrors](vehicle-setup.md#drivers-view)

## Coach and replay

### The amber mark is gone

- The coach shows none while you should stop or look around. After a mistake it comes back as soon as you stand.
- After good tries in **Reverse left**, the instructor takes the hint away and says so. Choose **Settings → Aids → Steering hints → Always** to get it back. [What each choice does](instructor.md#change-the-amount-of-help)
- In Solo there are no hints.

### Show me is missing

**Right turn**, **Reverse left**, **Couple the trailer** and the three drives on the open road have a demonstration, but only in **Guided**. **Show me** is in the card of the coach. It starts the exercise again, so at the hitch it is there only until you have connected the trailer.

### Rewind does not work

There is no rewind in Solo and after the end of a drive. It also waits while you check the vehicle, work at the hitch or test the brake. Each press goes back a few seconds, so press it again to go further. After **Take the wheel**, it goes back to that moment at most.

### I cannot watch my drive

- The replay shows the drive since the last start. A new start, a demonstration or a reload deletes it.
- On the open road and during the pre-drive checks there is no replay.
- In Solo, **From above** and **Beside the example** wait until the drive has ended.

## Finishing an exercise

### I reached the marker but the attempt is still open

1. **Stop completely.**
2. **Look at both ends.** The nose of the car and the tail of the trailer count, not only the wheels.
3. **Check the angle.** Car and trailer have to be parallel to the road.
4. **Check the kerb.** In Reverse straight and Reverse left, the right side has to be within 1 m of it.

The ring on the map shows only one good place. [All conditions](simulation.md#how-the-finish-is-measured)

### Step out does not appear

The button appears when all of this is true at the same time:

- The car stands still and touches nothing.
- The tow ball is in front of the coupling, less than 17 cm away.
- It is less than 14 cm to the left or right of it.
- The car is less than 14° out of line with the trailer.

If you have gone too far or stand beside it, stop and pull forward. In Guided, the amber mark leads you back in line, and then you reverse again. The last centimetres close by themselves when you choose **Engage coupling**.

### Space does not answer the window

Space is the brake. When the instructor stops you, your finger may still be on it, so it does nothing in a window that opened by itself. Press <kbd>Enter</kbd> for the yellow button, or <kbd>Tab</kbd> to move to another one. After that, Space works as usual.

### The brake check does not finish

Drive forward at 5 to 8 km/h, then brake and keep braking until you stand. Creeping with <kbd>Shift</kbd> is too slow. If you braked too early, let go of the brake and speed up again.

### I looked both ways but the town exercise ended

The looks count only while you stand at the line, and only after the last road user has gone. Hold <kbd>X</kbd>, then <kbd>B</kbd>, and set off at once. An enlarged mirror does not count. Keep the left indicator on.

### I signalled right but the town exercise ended

The right indicator has to be on before you move to the right, and still when you do. It goes off by itself when you turn the wheel back after the junction. So straighten up first, then press <kbd>K</kbd>.

## Devices and sound

### The steering wheel does not respond

1. Press a button on it. Browsers show a wheel to a page only after that.
2. If it has a switch for consoles and PC, set it to PC. Start the software of its maker.
3. Read the message on the screen:
   - **… is not set up yet:** choose **Set it up** beside the message, or open [Settings → Driving → Steering wheel and pedals](driving-controls.md#set-up-a-steering-wheel).
   - **The pedals of … are not connected:** check the cable of the pedals.
   - **Turn your wheel to the centre to take over:** do that once. The same goes for **Let go of the throttle once, then drive**.
4. Try Chrome, Edge or Firefox. If you use the file from your disk, try the [website](https://nicolasschuler.github.io/trailer-simulator/), because some browsers give a local file no access to devices.

### The gamepad does not respond

Click the driving view, then press any button. If you have used keys or the mouse, let the left stick go back to its middle once. If that does not help, try step 4 above.

### I hear nothing

Press <kbd>N</kbd>. Then check the volume under **Settings → Sound and picture** and on your device. Browsers play sound only after your first click or key.

### The instructor does not speak

Switch on **Settings → Aids → Speak to me**. If it says **This device has no English voice**, install an English voice in the settings of your computer and reload the page. In German, the app needs a German voice.

### My engine recording does not play

Use one to eight seconds of steady idling as a WAV or MP3 file. The line below the buttons says whether it is in use. After a reload, load it again.

[Practice guide](README.md) · [Controls](controls.md) · [The exercises](exercises.md)
