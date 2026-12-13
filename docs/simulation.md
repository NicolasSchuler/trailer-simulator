# Simulation and limits

Rangierplatz models a left-hand-drive estate towing a rigid-drawbar trailer. The default trailer is a braked, single-axle box. The yard and streets are fictional. You can [choose among five trailers and adjust the dimensions, mass and brakes](vehicle-setup.md#match-the-dimensions).

## What the simulator can assess

Rangierplatz can check positions, movements, signals and the order of some actions. In **Drive through town**, [scripted traffic](../src/traffic.ts) starts when the simulator recognises your stop. It checks that you wait for the crossing to clear and turn the view both ways again while stopped. It cannot tell what you saw or certify readiness for a driving test.

The [mock exam](mock-exam.md) links five Solo stages, each starting in position. The junction substitutes for a longer road drive. Its report covers only those tasks. The [instructor sets](instructor.md) and five [reversing challenges](challenges.md) use separate practice criteria. In the challenges, a scripted pedestrian or cyclist can cross behind the trailer during the manoeuvre. These scenarios do not simulate general traffic.

The exercises draw on selected skills for German Klasse BE. [FeV Annex 7](https://www.gesetze-im-internet.de/fev_2010/anlage_7.html) sets out the practical test framework. The following references are to the August 2024 edition of the German practical test guide.

- **Reverse left.** The exercise uses the approximately parallel finish, 1 m kerb distance for the wider vehicle and three forward corrections described in [section 4.1](https://www.degener.de/wp-content/uploads/2024/07/23000_Leitfaden_2408web3.pdf#page=334).
- **Spotter.** Solo records that you requested a spotter before reversing left. It cannot assess visual contact. In a real lesson, keep the spotter in sight and stop if you lose sight of them. See [section 2.3.4](https://www.degener.de/wp-content/uploads/2024/07/23000_Leitfaden_2408web3.pdf#page=296) and [StVO §9](https://www.gesetze-im-internet.de/stvo_2013/__9.html).
- **Coupling and uncoupling.** The checklists simplify the ball-coupling tasks in [section 2.2.1.2](https://www.degener.de/wp-content/uploads/2024/07/23000_Leitfaden_2408web3.pdf#page=287). A button press records your choice. Have your instructor show you how to inspect and operate your own equipment.

## How the finish is measured

For **Reverse straight**, **Reverse left** and **Right turn**, the simulator checks the corners of both vehicle bodies. Both must fit in the lane. Each must point within 6° of the road direction and their headings must differ by at most 5°. These angles are the simulator’s interpretation of approximately parallel.

For the two reverse exercises, imagine measuring from each end of the wider vehicle’s right edge to the kerb. The **larger** distance must be at most 1 m. A wheel close to the kerb can still leave the far corner of the box outside that band.

In the straight exercise the trailer axle must also lie between the markers. In the turns both bodies must clear the rounded junction. You need to stop in all three exercises. The [exercise guide](exercises.md) covers the other finishes.

The simulator treats a hitch angle beyond 55° as contact. That threshold, the [docking tolerances](troubleshooting.md#step-out-does-not-appear) and the painted targets are practice settings. For the exact checks, see [assessment.ts](../src/assessment.ts) and [course.ts](../src/course.ts).

## Why a bend keeps growing in reverse

Pause at [Follow](reverse-left.md#follow). With the wheel straight, the car travels along its own heading. The trailer points in a different direction, so the tow ball is moving partly sideways relative to the trailer. The trailer has to rotate as it rolls. Reversing increases the bend. Pulling forward with the same steering reduces it.

### The motion model

[rig.ts](../src/rig.ts) models rolling tyres in the road plane without sideways slip. The force model separately handles the component of gravity along each vehicle on a slope. Each step lasts 1/120 s. Angles in the equations are in radians, positive to the right.

| Symbol | Meaning |
| --- | --- |
| `v` | Car speed at the rear axle, negative in reverse |
| `δ` | Equivalent front wheel angle |
| `L` | Car wheelbase |
| `M` | Rear axle to tow ball |
| `D` | Tow ball to trailer axle |
| `β` | Trailer heading minus car heading |

The car’s curvature is `k = tan(δ) / L`. The hitch sits behind the rear axle, so it swings sideways as the car turns. Projecting its velocity along and across the trailer gives the trailer’s speed and rate of turn.

- Car yaw rate is `v k`.
- Trailer yaw rate is `v (−sin β − M k cos β) / D`.
- Trailer axle speed is `v (cos β − M k sin β)`.

The car follows an exact circular arc for each step at fixed steering. Fourth-order Runge–Kutta integration updates the bend. The model then places the trailer axle relative to the tow ball, keeping the drawbar length fixed. The front wheels use separate Ackermann angles. The horse trailer uses one effective turning centre midway between its two axles. Its model adds resistance for tyre scrub during turns.

### Steering, braking and suspension

[Steering](../src/steering.ts) uses a 15 to 1 ratio with a 35° limit on the equivalent front wheel angle. That is why **Aim 120° R** in the yard corresponds to just 8° at the road. [Keyboard calibration](vehicle-setup.md#calibrate-keyboard-steering) changes how quickly the driver turns and releases the wheel. The steering ratio and stops stay fixed.

[Vehicle dynamics](../src/dynamics.ts) uses representative loaded masses of 1,690 kg for the car and 900 kg for the school box. Mass and dimensions are independently adjustable. Assisted requests a low speed and automatically brakes on release. Automatic adds a selector and idle creep. Manual simulates a clutch, engine stalls, reverse and two forward gears. The [gearboxes](driving-controls.md) are intended for close manoeuvring.

The model accounts for rolling resistance, acceleration and an optional overrun brake. Road grade changes the tendency to roll as each vehicle turns. Surface texture changes rolling resistance and the simulated bumps reaching successive axles. Tow ball load and lateral load offset affect the suspension response. These settings are estimates. They do not establish safe payloads or equipment limits.

Rain applies a grip multiplier of 0.68 to traction and firm braking limits. In the [reference comparison](../src/preferences.ts), the default rig braking from 8 km/h takes about 0.53 m on dry ground and 0.77 m in rain. Both estimates exclude reaction time. Wipers affect visibility independently of grip.

Contact uses simplified shapes and stops the vehicle. The model omits lateral tyre slip, crash damage and high-speed sway. Each practice area uses one selected grade. Surface roughness is a suspension input. Its responses have not been calibrated against a physical vehicle.

## What you see and hear

[Three.js rendering](../src/render.ts) gives each mirror its own horizontally reflected view. Seat position changes the viewing angle. Convexity widens the view, and extensions move the mirror cameras outward. **Window** moves the viewpoint outside the car. The adjustable field of view, hand-over-hand animation, mirror optics, body shape and seating are approximations. Night adds street lighting and beams. Rain changes visibility through the glass and mirrors. The [view settings](vehicle-setup.md#drivers-view) can change where reference points appear.

The [sound system](../src/audio.ts) uses [locally generated audio](../src/audio-clips.ts) and responds to the vehicle, weather and viewpoint. It can loop [your own recording](vehicle-setup.md#use-your-own-engine-recording) for the engine. With a stereo file it uses the louder channel as a single sound source.

The [Humbaur HK 153015-18P FlexZurr](https://www.humbaur.com/de/anhaenger/pkw-anhaenger/kofferanhaenger/tieflader/plywood) served as a trailer equipment reference. The lighting depicts [rear lamps and triangular reflectors](https://www.gesetze-im-internet.de/stvzo_2012/__53.html), [indicators](https://www.gesetze-im-internet.de/stvzo_2012/__54.html), [reversing lights](https://www.gesetze-im-internet.de/stvzo_2012/__52a.html) and [rear fog](https://www.gesetze-im-internet.de/stvzo_2012/__53d.html). Lamp brightness is illustrative.

## Replay and clearance

[Replay](controls.md#replay-your-drive) uses recorded simulation states and camera views. The [recorder](../src/recording.ts) retains fewer intermediate frames on long runs. It keeps the closest sampled gap and event markers so you can jump to those moments. The browser stores up to 30 result summaries, while the recording lasts only for the current attempt.

**Compare** relates your drive to one example. A recorded departure is a coaching threshold, independent of the finish check. [Try different steering](instructor.md#use-replay-after-a-mistake) projects a short alternative path with other road users held still. **Drive from here** resumes from a recorded state in Guided and replaces the remainder of that drive. It cannot change an earlier result.

**Closest gap** measures the smallest sampled distance between [collision shapes](../src/clearance.ts) and nearby objects or boundaries. It can occur anywhere in the drive. The final **Kerb gap** checks both ends of the wider vehicle’s right edge at the stop. A good result on one measure does not guarantee a good result on the other.

[Practice guide](README.md) · [Vehicle setup](vehicle-setup.md) · [Development and verification](development.md)
