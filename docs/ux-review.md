# The review of the interface

In December 2026 every screen of version 0.1.2 was reviewed and then rebuilt. This page keeps what was wrong, what is different now and what is still open. The rules that came out of it stand in [DESIGN.md](../DESIGN.md).

[How it was done](#how-it-was-done) · [What changed](#what-changed) · [In numbers](#in-numbers) · [Score](#score-of-the-design-review) · [Still open](#still-open)

## How it was done

1. **Take stock.** A script photographed 28 screens of version 0.1.2 at four sizes: 1440 × 900, 1024 × 768, 844 × 390 and 390 × 844. It also measured type, contrast and the size of every control.
2. **Rebuild.** Each change was tried out in the app and looked at in the same four sizes.
3. **Review the new app.** One reviewer judged the design, with keys, touch and a simulated steering wheel. Another checked accessibility with automatic tools and the keyboard. After their findings had been fixed, a third one started with an empty profile, drove slowly and made mistakes on purpose.
4. **Fix and check.** The three had 93 findings. Each led to a change, though not always to the one they had suggested.

The reviewers were AI models, not people. **No learner has tested the app yet.**

## What changed

| | Version 0.1.2 | Now |
| --- | --- | --- |
| The coach | Said what to do, but not why. Asked for "120°", which nobody can feel. | Says one thing at a time and asks for "⅓ turn". **Why?** shows the reason with a picture. |
| Learning | Nine exercises in a list of text, without an order or a reason to come back. | A path from the first metre to the motorway. Each lesson has a moving picture, a comparison, one line to remember and one question. Good drives earn stars. |
| The pace | 3.9 km/h in reverse. The example needed more than a full turn of the wheel in a second, so whoever saw the mark half a second late never got round the corner. | The car rolls slowly, and slower still while you turn the wheel. A learner who reacts 0.8 s late gets round with every trailer. |
| The result | Eight numbers, many of them zero. | What happened, what the instructor noticed, where and why, and what to do next. |
| The view | Flat colours, one car, five trailers. | Textured streets with weather and shadows, five cars, eight trailers, and a loop of 9.4 km for real driving. |
| The display | Six groups of buttons and two bars around the view. | Speed in the windscreen, coach on the left, map on the right, one strip of controls below. The mirrors stay free. |
| Hands | The arms crossed at full lock. | They push and pull, as driving schools teach it, and never cross. |
| Windows | Ten windows in six widths. The display behind shone through. | Three widths and one panel at the side. While a window is open, the display disappears. |
| Phones | The app of the big screen, made smaller. Keys served as pedals, and half of the view was covered. | A layout of its own: the steering bar under the left thumb, the pedals under the right one. Signals and mirrors answer without letting go of either. |
| Steering wheels | You picked a device from a list and had three seconds to teach it each axis. | Four Logitech wheels work at once. For the others, a guide asks for one movement at a time and waits. |
| Checks and coupling | A list to click through. | Every round has a real fault to find, out of 21 kinds: a flat tyre, a loose cable, a dark lamp. You judge, repair it and see that it is right. At the hitch, a ring marks the part and you say what comes next. |
| After a mistake | "Stop. Pull forward", and then you were on your own. Turning the wheel the way it had shown before made it worse. | The coach leads you back into line and says when to reverse again. A simulated learner who reads for a second and then does only what the card says arrives from all 30 situations we tried, with every trailer. The result names the cause and offers the drill for it. |
| Language | English only. | English and German. The app follows your browser, and one click changes it. |

## In numbers

The script from step 1 also measured the new app, with 44 screens instead of 28 and in the same four sizes.

| | Version 0.1.2 | Now |
| --- | --- | --- |
| Sizes of type on a big screen | 13, from 10 to 24 px | 6, from 13 to 36 px, plus the letters on road signs |
| Combinations of size and weight | 47 | 20 |
| Screens with type smaller than 13 px | 27 of 28 | none |
| Controls too small for a finger (44 px) on the worst phone screen | 37 | none |
| Controls too small for the mouse (24 px) on the worst screen | 15 | none |
| Texts and buttons cut off on an upright phone | 7 | none |
| Longest window on a phone on its side | 5.2 times the screen (Help) | 3.2 times the screen (Garage) |

The richer picture is also drawn faster. These are the figures for Reverse left from the driver's seat, on an Apple M4 in a window of 1440 × 900 with a pixel ratio of 2.

| | Version 0.1.2 | Now |
| --- | --- | --- |
| Graphics, typical picture | 5.7 ms | 3.9 ms |
| Graphics, 95 of 100 pictures | 13.4 ms | 4.9 ms |
| Processor, typical picture | 4.2 ms | 1.2 ms |
| Draw calls | 953 | 130 |
| Triangles | 1,328,000 | 492,000 |
| Loading | 0.7 s | 1.1 s |
| Size of the file | 1.0 MB | 1.7 MB |

The last two rows are the price: the file is bigger, and it takes a little longer to open. [The other views](development.md#how-the-picture-stays-fast) have their own table.

## Score of the design review

Two of the reviewers gave 0 to 4 points for each of [ten common rules](https://www.nngroup.com/articles/ten-usability-heuristics/) of good interfaces.

| Rule | First review | Third review |
| --- | --- | --- |
| Shows what is going on | 2 | 2 |
| Speaks the language of the learner | 3 | 3 |
| Leaves the learner in control | 3 | 3 |
| Consistent | 2 | 2 |
| Prevents mistakes | 2 | 2 |
| Nothing to memorise | 3 | 3 |
| Quick for experts | 3 | 3 |
| Shows only what matters | 3 | 3 |
| Helps after a mistake | 3 | 2 |
| Help and guides | 3 | 3 |
| **Total** | **27 of 40** | **26 of 40** |

The third reviewer took one point more off because the way back after a mistake led in circles. Both scores are older than the fixes that followed them, and nobody has scored the app since.

## Still open

- **Learners.** Watch five of them drive the first three lessons. Do they read the coach while they roll? Do they notice the mirrors?
- **Real devices.** Phones were only simulated in the browser, and steering wheels only with scripted devices. No screen reader has read the app aloud.
- **The guides in German.** Three of them are translated: [reverse left, vehicle and mock exam](README.md#auf-deutsch). The others are only in English.
- **Small things.** With the low sport seat, the dashboard of the estate and the hatchback hides the nearest metres of the road. Parked cars all have the same shape, and the other cars look simple from close by. On a phone on its side, an enlarged mirror reaches a little under the coach's banner.

[Practice guide](README.md) · [How to build and change the app](development.md)
