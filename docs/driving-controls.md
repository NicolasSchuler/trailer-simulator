# Driving controls and handling

Select the weather icon in the top bar to open **Practice settings**. Choose **Transmission**, adjust **Road and loading** or **Steering and hardware**, then choose **Apply settings**. Changing the gearbox, road, load, steering or wheel assignments restarts the exercise. Review your current drive first. These options last until the page reloads.

## Choose a transmission

| Mode | Drive | Stop | Low-speed control |
| --- | --- | --- | --- |
| Assisted | W forward or S reverse | Release to slow down or press Space to brake | Hold Shift to creep. The car holds itself on slopes. |
| Automatic | Select R or D, then W for throttle | Hold S or Space | Release the brake to creep. Shift limits throttle speed. |
| Manual | Select reverse, first or second, then W for throttle | Hold Shift to disengage the clutch and S or Space to brake | Shift is the clutch pedal. Release it to take up drive. |

In Automatic and Manual, select a gear using the on-screen buttons or number keys. The little number on each button is its shortcut. The highlighted letter or number is the gear. Use **5** to set or release the parking brake while stationary.

| Selector | 1 | 2 | 3 | 4 |
| --- | --- | --- | --- | --- |
| Automatic | Park | Reverse | Neutral | Drive |
| Manual | Neutral | Reverse | First | Second |

**Try Automatic first.** Leave the road level. Hold S, press 2 and check that R is highlighted. Release S briefly to feel the creep. Press S again to stop completely. Keep the brake down and select 4 to drive forward. Releasing W alone does not stop the car in gear.

**Try the clutch in Manual.** Start in the yard. The gearbox begins in neutral with the parking brake on. Hold Shift and press 2. Press 5 to release the parking brake on level ground. Hold W and release Shift. The digital pedal travels gradually through the bite zone. Watch the clutch reading fall from 100% (fully depressed) to 0% (released). For a short move, press Shift again before the clutch fully engages. Use S to brake.

**Practise a stall.** In this model, releasing the clutch in gear without enough throttle can stop the engine. Brake to a standstill, hold Shift and press O. Wait for the engine to return to idle, then try another launch. Keep the clutch down while changing gears. The simulator models reverse and two low forward gears. It limits speed for close manoeuvring.

In the explicit transmission modes, the standard gamepad's right trigger is throttle and its left trigger is brake. A still brakes. X acts like Shift. Use the on-screen selector or the number keys to shift. The wheel, mirrors and view controls work as in the [main controls guide](controls.md).

## Change a single handling variable

Open **Road and loading** and change one slider at a time. **Level road and balanced load** resets all four.

- **Slope to north** runs from −8% to +8%. A positive grade rises towards the top of the map. Turning changes the component of gravity along each vehicle. Try neutral with the parking brake off on a clear section of the practice ground, then hold the brake. The automatic and manual vehicles can roll backwards even if you have selected a forward gear.
- **Surface texture** runs from 1× to 4×. Higher values increase uneven wheel inputs and rolling resistance. The car and trailer meet the same undulations at different times.
- **Tow ball load** changes the simulated fraction of loaded trailer mass supported by the car. Compare how the rear suspension settles and how the driven wheels pull the combination.
- **Load to right** shifts the simulated trailer load sideways. Negative values move it left. Look at the trailer body from behind in **Walk around**.

Open **Steering and hardware** to vary **Steering weight** and **Self-centring**. Higher weight slows keyboard steering, particularly at rest and near full lock. Higher centring makes the released wheel unwind more quickly when rolling. At rest it holds its angle. The [keyboard drill](vehicle-setup.md#calibrate-keyboard-steering) adjusts tap and hold timing separately. A mapped physical wheel commands a position directly.

## Connect a steering wheel

1. Connect the wheel and pedals to the computer. Open **Practice settings → Steering and hardware**. Press a button on the wheel to let the browser detect it.
2. Select a **Steering wheel** device. Try another slot if the device name does not match. The browser has to expose the wheel and pedals as axes on the same controller.
3. Centre the wheel and release all pedals. Choose **Learn** by **Wheel**. Turn fully right within three seconds. Wait for the reading, then return to centre.
4. Repeat for each pedal separately. Press it fully during its three seconds. The simulator learns the direction and range automatically. Use the × button to clear an assignment.
5. Check the readings before applying. The steering should show about −100% at left lock, 0% at centre and +100% at right lock. The pedals should read 0% when released and 100% when pressed. A shared throttle and brake axis cannot report both pedals at once.
6. Choose Automatic or Manual to use the accelerator in both directions. Return the controls to neutral, then choose **Apply settings**. Shift with the selector or keyboard. Select **Standard gamepad** again to restore the usual gamepad mapping.

Some browsers and drivers do not expose a wheel or every axis. Keyboard controls remain available. **Road and contact vibration** is optional. It requests short dual-rumble effects on supported devices. For a gentle, speed-dependent return to centre, see the [optional Mac steering wheel host](../native/README.md). This requires a compatible driver and an explicit switch in the Mac app. The website supports vibration only.

## Pausing and switching windows

Losing focus or disconnecting the active controller pauses a moving car. An unparked Automatic or Manual car can roll when the brake is released, so it pauses even at rest. Return the controls to neutral and check the gear before resuming. After an instructor warning, **Resume braking** holds the brakes until you press a drive or brake control again.

## Demo, replay and handover

The demo supplies its own motion. **Take the wheel** stops at the selected point. A fresh start or a normal rewind also resets the selector to Park in Automatic or neutral with the parking brake in Manual. Select the direction again. After coupling, select Drive or first to start the brake check.

Press **P** to [review your attempt](controls.md#replay-your-drive). Replay preserves the recorded drivetrain state, so check the gear, braking and direction of travel before continuing from a recording. If the vehicle was moving, be ready to brake. In Solo, request the spotter before reversing left.

These are low-speed training approximations. The engine, clutch, traction, slope and suspension parameters have not been calibrated to a specific school vehicle. Slider limits are simulation settings and give no loading or towing recommendation for a real trailer. See [simulation limits](simulation.md).

[Practice guide](README.md) · [Vehicle setup](vehicle-setup.md) · [Driving controls](controls.md)
