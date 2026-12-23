# How the simulation works

Rangierplatz calculates 120 times a second how the car and the trailer move. This page explains the rules behind it, where they come from and where they end.

[What the simulator can assess](#what-the-simulator-can-assess) · [Two models](#two-models-for-two-speeds) · [Why a bend keeps growing](#why-a-bend-keeps-growing-in-reverse) · [The open road](#the-open-road) · [How the finish is measured](#how-the-finish-is-measured) · [Replay](#replay-and-the-closest-gap) · [What you see and hear](#what-you-see-and-hear) · [Sources](#where-the-rules-come-from)

## What the simulator can assess

**It knows** where the rig is, how fast it moves, what it touches, which lamps are on and in which order you did things.

**It does not know** what you really saw. In town and before a left reverse it notices that you turned the view to both sides, and nothing more. It does not notice when you lose sight of your spotter. A click on **Looks good** does not check a real trailer, and a click on **Ask for a spotter** does not replace one.

So a good result says that this drive worked, on this course. It does not say that you would pass a test. Your driving instructor can judge that.

The exercises follow the German test for Klasse BE, as set out in [FeV Annex 7](https://www.gesetze-im-internet.de/fev_2010/anlage_7.html) and the practical test guide of August 2024:

- **Reverse left:** parallel to the road, at most 1 m from the kerb, three forward corrections ([section 4.1](https://www.degener.de/wp-content/uploads/2024/07/23000_Leitfaden_2408web3.pdf#page=334)).
- **Spotter:** somebody has to secure the way back ([section 2.3.4](https://www.degener.de/wp-content/uploads/2024/07/23000_Leitfaden_2408web3.pdf#page=296), [StVO § 9](https://www.gesetze-im-internet.de/stvo_2013/__9.html)). Stop when you lose sight of them.
- **Coupling:** the order of the tasks ([section 2.2.1.2](https://www.degener.de/wp-content/uploads/2024/07/23000_Leitfaden_2408web3.pdf#page=287)).

## Two models for two speeds

| | At walking pace | At speed |
| --- | --- | --- |
| Where | In the yard, in town and in every reverse | On the open road, above about 10 km/h |
| Wheels | Roll exactly where they point | Push sideways only when they slip a little, and can slide |
| Path | Follows from the measurements of the rig alone | Follows from forces and weights, so the trailer can swing |
| Engine | Up to 8.5 km/h forward and 3.9 km/h in reverse, less in Assisted | Six gears and the power of the chosen car |

Both share the weights, the force at the tow ball, the brake of the trailer and the springs.

### Roll slowly, steer briskly

A key is either down or up. So in **Assisted** the simulator does the work of your right foot, and it follows the rule of every driving instructor:

| | Hands still | While you turn the wheel | With **Creep** |
| --- | --- | --- | --- |
| In reverse | 2.3 km/h | 1 km/h | 0.9 km/h |
| Forward in the exercises | 6 km/h | 2.1 km/h | 1.1 km/h |
| First two lessons, back and forward | 1.6 and 3.4 km/h | 1 and 2.1 km/h | 0.9 and 1.1 km/h |

A bend grows with the metres, not the seconds. A slower car gives your hands more time for the same metres. At 3.9 km/h, **Reverse left** would need more than one full turn of the wheel in a second. In our calculations, a learner who sees the mark half a second late did not get round the corner once at that speed. With this rule they do, with all eight trailers. The last metre before the coupling is as slow as if you were turning the wheel, because nobody sees the tow ball from the seat.

The car eases off so gently that the brake lamps stay dark. The example drives by the same rule: its hands turn the wheel by at most half a turn a second. In the town drive the car goes up to 8.5 km/h, and in Automatic and Manual the pedals are all yours.

## Why a bend keeps growing in reverse

Stop the example at [Follow](reverse-left.md#follow). The wheel is straight, but the trailer points in another direction than the car. So the car pushes the nose of the trailer a little sideways, and the trailer turns further with every centimetre. When you drive forward, the car pulls the nose back in line, and the bend shrinks.

### The motion model

[rig.ts](../src/rig.ts) treats the wheels as rolling without slipping sideways. Angles are in radians, positive to the right.

| Symbol | Meaning |
| --- | --- |
| `v` | Speed at the rear axle of the car, negative in reverse |
| `δ` | Angle of the front wheels |
| `L` | Wheelbase of the car |
| `M` | Rear axle to tow ball |
| `D` | Tow ball to trailer axle |
| `β` | Heading of the trailer minus heading of the car: the bend |

The curvature of the car's path is `k = tan(δ) / L`. The tow ball sits behind the rear axle, so it swings to the other side when the car turns. That gives:

- The car turns at `v k`.
- The trailer turns at `v (−sin β − M k cos β) / D`.
- The trailer axle moves at `v (cos β − M k sin β)`.

With straight wheels, `k` is zero and `−v sin β / D` is left. In reverse `v` is negative, so a bend makes itself bigger. A short trailer (small `D`) does so faster.

In each step the car follows an exact arc, and a fourth-order Runge–Kutta method updates the bend. A trailer with two axles turns about the point midway between them, and its tyres resist.

### Steering, brakes and weights at walking pace

- **Steering:** 15° at the steering wheel turn the front wheels by 1°, up to 35°. So the wheel turns 1,050° from stop to stop, and a third of a turn moves the front wheels by only 8°.
- **Weight:** the school car weighs 1,690 kg, its box trailer 900 kg. A heavier trailer makes the rig slower to start and to stop. An overrun brake helps to stop it, unless you choose a trailer without one.
- **Slope and surface:** gravity pulls on both vehicles, each in its own direction. A rough surface shakes them and slows them down.
- **Rain:** the tyres hold 32 % less. From 8 km/h the school rig needs 0.58 m to stop on a dry road and 0.82 m in the wet, without the time you need to react.
- **Contact:** the car, the trailer, the drawbar and the mirrors have simplified outlines. When one of them touches something, the rig stops. Nothing breaks. A bend ends when the trailer touches the car, at about 82° with the school rig.

## The open road

On the [open road](open-road.md) the rig is a set of masses and tyres. Nothing in the program says "now the trailer sways". It happens by itself when the speed, the load and a push from the side fit together.

- **Tyres** ([handling.ts](../src/handling.ts)). The car has a front and a rear axle, the trailer has one. A tyre pushes sideways only when it runs at a small angle to its path. The force grows with this angle until the tyre slides, at 92 % of its load on a dry road. Braking uses up part of that grip. The soft verge has up to 40 % less.
- **Swaying.** The heavy trailer swings about the tow ball, and its tyres always answer a little late. Up to a certain speed they calm every swing. Above it, each swing is bigger than the last. More weight on the tow ball moves this speed up.
- **Engine and gears** ([engine.ts](../src/engine.ts)). A turbo diesel that pulls well from about 1,500 rpm and ends at 4,400 rpm drives six gears. When you let go, the engine slows the car down. The automatic shifts later when you ask for more power.
- **Air.** The drag grows with the square of the speed and with the size of the trailer. The caravan costs most, the empty utility trailer least. The headwind counts as well.
- **Brakes.** The car can slow down by 7.2 m/s² on a dry road, and the overrun brake of the trailer joins in. The front axle takes over weight when you brake.
- **Wind and lorries** push on the side of both vehicles. A lorry first pushes the trailer away and then pulls it closer.

Measured in the app with the estate car, with the brake fully pressed and without the time to react. On a real road, the transporter would be too heavy for this car.

| Trailer | Stops from 80 km/h, dry | Wet | Swaying begins with 2 % / 5 % / 10 % on the tow ball |
| --- | ---: | ---: | ---: |
| None | 37 m | 50 m | – |
| Driving-school box | 40 m | 54 m | 145 / 165 / over 170 km/h |
| Touring caravan | 40 m | 55 m | 115 / 135 / over 170 km/h |
| Tandem horse trailer | 41 m | 56 m | 110 / 130 / over 170 km/h |
| Car transporter | 42 m | 57 m | 90 / 105 / 135 km/h |
| Open utility, no brake | 45 m | 61 m | over 170 km/h with each |

"Swaying begins" means that a short jerk at the wheel starts swings that grow. With wind, it can happen earlier. These speeds are far too high for a real trailer.

### What the model leaves out

- There is no roll-over. A real rig can tip in a bend or while it sways.
- Each axle counts as one wheel. The wheels on the inside of a bend do not lose their load.
- Wheels do not lock under braking, and there is no electronic stability control.
- Real trailers often sway earlier, for example with soft tyres, a worn coupling or a badly placed load.
- The numbers for grip, drag and springs are typical values. Nobody has compared them with a real vehicle.
- The other drivers keep to simple rules and make no mistakes.

## How the finish is measured

**Reverse straight, Reverse left and Right turn** need all of this, and a full stop:

- Both vehicles are completely inside the lane.
- Each of them points at most 6° away from the road, and the bend is at most 5°. The test guide only says "approximately parallel".
- In both reverses, both ends of the right side of the wider vehicle are at most 1 m from the kerb. A wheel can be close while the corner of the box is still too far away.
- In Reverse straight, the trailer wheels stand between the markers. After a turn, the whole rig has left the rounded corner.

The [yard](exercises.md#turn-the-trailer), the [harder places](challenges.md#reach-the-target) and the [hitch](troubleshooting.md#step-out-does-not-appear) have their own limits. The exact checks are in [assessment.ts](../src/assessment.ts), [yard.ts](../src/yard.ts), [challenge.ts](../src/challenge.ts) and [drive.ts](../src/drive.ts).

## Replay and the closest gap

The [replay](controls.md#replay-your-drive) shows the recorded positions, not a new calculation. Very long drives keep fewer pictures, but always the closest moment and all events.

**Beside the example** compares you with one good way to do it. Leaving it is no mistake. For **What if you had steered differently?**, the app turns the wheel to the new angle and drives two metres further, while everybody else stands still.

**Closest gap** is the smallest distance to anything during the whole drive. **Kerb gap** is measured once, at the end. One can be good and the other bad.

## What you see and hear

- **Mirrors.** Each one is a real reflection from your seat, so it changes when you move. A more curved mirror shows more and makes things smaller.
- **Seat.** Every car has its own seat height, windscreen and wipers. Reference points move with them, so do not learn a point by heart.
- **Hands.** They hold the wheel at a quarter to three and push and pull in big turns. It is a picture only and does not change the steering.
- **Lamps** follow the switches, the pedals and the gear. Their layout follows the German rules for [tail lamps and reflectors](https://www.gesetze-im-internet.de/stvzo_2012/__53.html), [indicators](https://www.gesetze-im-internet.de/stvzo_2012/__54.html), [reversing lamps](https://www.gesetze-im-internet.de/stvzo_2012/__52a.html) and [rear fog lamps](https://www.gesetze-im-internet.de/stvzo_2012/__53d.html). The box trailer is modelled on a [Humbaur HK](https://www.humbaur.com/de/anhaenger/pkw-anhaenger/kofferanhaenger/tieflader/plywood).
- **Sound** is made on your device from the engine speed, the road, the wind and the weather.

## Where the rules come from

| Topic | Source |
| --- | --- |
| 80 km/h with a trailer outside towns and on motorways | [StVO § 3](https://www.gesetze-im-internet.de/stvo_2013/__3.html) and [§ 18](https://www.gesetze-im-internet.de/stvo_2013/__18.html) |
| Distance to the vehicle ahead | [StVO § 4](https://www.gesetze-im-internet.de/stvo_2013/__4.html). The rule of thumb "half your speed in metres" is common teaching practice. |
| Joining and leaving a motorway | [StVO § 7a](https://www.gesetze-im-internet.de/stvo_2013/__7a.html) |
| Lights in rain, fog and darkness | [StVO § 17](https://www.gesetze-im-internet.de/stvo_2013/__17.html) |
| Weight on the tow ball | [StVZO § 44](https://www.gesetze-im-internet.de/stvzo_2012/__44.html): at least 4 % of the trailer's weight, though 25 kg is always enough. Never more than the car and the coupling allow. |
| Trailers without a brake | [StVZO § 42](https://www.gesetze-im-internet.de/stvzo_2012/__42.html): at most 750 kg, and less behind a light car |

The advice on swaying, on lorries that pass and on gears for a downhill stretch follows what driving schools and motoring clubs teach. There is no single rule to quote for it.

[Practice guide](README.md) · [Why it works, in plain words](why-it-works.md) · [Compare with other simulators](simulator-comparison.md) · [Development](development.md)
