---
name: Rangierplatz
description: A driving instructor beside you, in the language of the road.
colors:
  ink: "#0e1317"
  panel: "#181f25"
  raised: "#26313a"
  lifted: "#33414d"
  line: "#3b4852"
  edge: "#6d808f"
  text: "#f3f5f7"
  muted: "#bcc7cf"
  amber: "#ffbf48"
  on-amber: "#1c1608"
  sign-blue: "#1f6bd0"
  green: "#67d8a0"
  red: "#e04a3c"
typography:
  figure:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 650
    lineHeight: 1
    letterSpacing: "-0.03em"
  heading:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "1.6875rem"
    fontWeight: 700
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 680
    lineHeight: 1.25
    letterSpacing: "-0.012em"
  lead:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 450
    lineHeight: 1.5
  body:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "0.9375rem"
    fontWeight: 450
    lineHeight: 1.5
    letterSpacing: "0.002em"
  caption:
    fontFamily: "Inter Variable, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 450
    lineHeight: 1.5
rounded:
  control: "0.5rem"
  segmented: "0.625rem"
  card: "0.875rem"
spacing:
  s1: "0.25rem"
  s2: "0.5rem"
  s3: "0.75rem"
  s4: "1rem"
  s5: "1.5rem"
  s6: "2rem"
components:
  button:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "0 0.875rem"
    height: "2.5rem"
  button-hover:
    backgroundColor: "{colors.lifted}"
  button-action:
    backgroundColor: "{colors.amber}"
    textColor: "{colors.on-amber}"
    rounded: "{rounded.control}"
    padding: "0 0.875rem"
    height: "2.5rem"
  segmented:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.muted}"
    rounded: "{rounded.segmented}"
    padding: "0.1875rem"
  segmented-selected:
    backgroundColor: "{colors.raised}"
    textColor: "{colors.text}"
  window:
    backgroundColor: "{colors.panel}"
    textColor: "{colors.text}"
    rounded: "{rounded.card}"
    width: "40rem"
  field:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.text}"
    rounded: "{rounded.control}"
    padding: "0 0.75rem"
    height: "2.5rem"
---

# Design System: Rangierplatz

The tokens above live as custom properties in [src/theme.css](src/theme.css). Every other stylesheet builds on them.

## Overview

**Creative North Star: "The instructor beside you"**

A good driving instructor says one thing at a time, points at the place to look and explains it afterwards, when the car stands. The interface does the same. The picture through the windscreen is the page, and everything else is laid over its edge.

The language is the one a learner is studying anyway: road signs. A blue disc says what to do now, a red triangle warns, a red octagon stops, a green disc confirms. Nobody has to learn a second set of symbols.

**Key characteristics:**

- One dark surface family, so the bright view outside stays the brightest thing on the screen.
- One accent, amber, for the one thing to press or the one thing that is chosen.
- Road signs instead of coloured cards or icons with labels.
- Short sentences in the voice of a person. One line to remember stands apart from the rest.

## Colors

Cool slate surfaces from the bars to the control under the pointer, one warm accent, and three signal colours with the meaning they have on the road.

### Primary

- **Amber** (#ffbf48): the main button of a window, the current choice, the coach's suggestion and the line to remember. Text on it is always **On amber** (#1c1608).

### Secondary

- **Sign blue** (#1f6bd0): "do this now", only inside signs.
- **Green** (#67d8a0): the target is reached, the steering matches, the way is clear.
- **Red** (#e04a3c): stop, contact, not allowed.

### Neutral

- **Ink** (#0e1317): wells such as tabs, fields and key caps, and the page behind the view.
- **Panel** (#181f25): windows and the two bars.
- **Raised** (#26313a) and **Lifted** (#33414d): buttons at rest and under the pointer, and the selected part of a group.
- **Line** (#3b4852): dividers and the edges of key caps.
- **Edge** (#6d808f): the borders of fields and paint swatches, at least 3:1 on every surface.
- **Text** (#f3f5f7) and **Muted** (#bcc7cf): both keep at least 4.5:1 on every surface.

### Named Rules

**The One Amber Button Rule.** A window has one amber button at most. If two things look equally important, decide which one the learner should press next.

**The Road Rule.** Blue, green and red never decorate. Whoever sees them must act, be confirmed or stop.

## Typography

**Font:** Inter Variable, embedded in the file, with `system-ui` as the fallback. Figures are tabular, so a changing speed does not shake.

**Character:** plain and sturdy, like the lettering on a sign. Weight separates the roles more than size does.

### Hierarchy

- **Figure** (650, 2.25rem, 1): the speed on the windscreen.
- **Heading** (700, 1.6875rem, 1.25): the title of a window.
- **Title** (680, 1.25rem, 1.25): the coach's instruction, sections and the line to remember.
- **Lead** (450, 1.0625rem, 1.5): the goal of a lesson and a reason.
- **Body** (450, 0.9375rem, 1.5): everything else, at most 68 characters wide.
- **Caption** (450 to 600, 0.8125rem, 1.5): notes, units and key hints.

### Named Rules

**The 13 Pixel Rule.** Nothing is smaller than the caption.

**The No Overline Rule.** No small line above a heading. The heading says it.

## Layout

The view fills the screen between two bars. At the top: where you are, who helps you, and the ways out. At the bottom: the tools of the car, and the keys until the driver knows them.

- **Over the view:** the coach stands bottom left, the map bottom right, the speed in the middle of the windscreen. The mirrors stay free, also when the map is open on a phone or tablet. No display covers more than the place it needs at the current step.
- **After a drive** the view stays free for 2.6 s, or 1.6 s after a contact, so that the driver sees where the rig stands. Then the result opens.
- **Windows** come in three widths (28, 40 and 62 rem), plus one panel at the side for the garage, so that the car stays in sight. Title and buttons stay in place while the middle scrolls: back on the left, on on the right. Escape, ✕ and **Done** lead back to the window that opened this one, with the focus on the same button. Space is the brake, so in the first 0.6 s it does not answer a window.
- **Touch** adds pedals and a steering bar. The coach's card then splits into a banner at the top and the bar below. Every button answers every finger, because one thumb steers and the other holds a pedal.
- **Breakpoints:** up to 42rem of width or 30rem of height, windows fill the screen. Large screens scale the root size to 112.5% and 131.25%.
- **Targets** are 2.5rem high, and 2.75rem for fingers.

## Elevation & Depth

Depth comes from tone: ink, panel, raised, lifted. Shadows only separate a layer from the 3D view behind it.

### Shadow Vocabulary

- **Display** (`0 0.5rem 1.75rem #0007`): coach, map and messages over the view.
- **Window** (`0 1.5rem 5rem #000a`): the open window, over a backdrop of `#060a0dbf`.

**The Clear View Rule.** While a window is open, the displays over the view disappear. Nothing shines through, and nothing blurs.

## Shapes

Rounded rectangles with 0.5rem for controls and 0.875rem for cards and windows. Circles, triangles and octagons belong to signs. Icons are drawn with a 1.75 stroke in a 24 unit grid; signs are filled.

## Components

### Buttons

- **Plain:** raised slate, the second choice.
- **Action:** amber, the one next step.
- **Quiet:** no surface until the pointer comes, for tools in a bar. Amber when switched on.
- **Focus:** a 2px amber ring, 2px away. Over the scenery it gets a dark edge. The window's title takes the focus first, so no button flashes at opening.

### Choices

- **Segmented group:** two to five equal options in an ink well. The selected one is raised and has an amber line below its name, because two shades of slate alone are hard to tell apart. Tabs use the same shape.
- **Tile:** a picture, a name and one fact, for vehicles. The chosen tile has an amber outline.
- **Row:** a sign, a name and its stars, for exercises, drills and places. A row only selects, the closer look beside it explains, and the amber Start begins. Only a row with a chevron leads to another window.

### The coach

One sign, one instruction of two or three sentences, one gauge. The gauge shows the wheel as a white bar and the suggestion as an amber frame, which turns green when they meet. No degrees. "Why?" opens the reason with its picture and the line to remember.

**The Calm Voice Rule.** Words stay long enough to be read, because the eyes belong in the mirrors. A sentence stands for 3 s before the same step gets a new one, and for 0.9 s before the next step. "Stop" and warnings come at once and stay for 1.5 s. Only the gauge moves without delay.

**The One Voice Rule.** The gauge says how to turn the wheel, the words say what for. They name the direction as long as the wheel is far from the mark, and always when the mark is switched off. They use the same tolerance. Distances sound like a passenger: 5 m, then ½ m. Just before the hitch the coach and the map count in steps of 10 cm.

**The Way Out Rule.** Whenever the coach says that something went wrong, it also says how to put it right, and the gauge shows the wheel for that. Somebody who only does what the card says must arrive, also when they read each new title for a second first.

**The Cause Rule.** After a mistake, say what the hands did and what to do next time, not how many degrees it was. Name the first mistake only, because the later ones usually follow from it.

**The Sudden Window Rule.** A window that nobody has asked for opens while both hands are busy. Space stays the brake in it until somebody moves the focus, and the car stands. After a drill or a drive it waits, so that the mirrors can be seen first.

**The Patient Car Rule.** Roll slowly, steer briskly. With Assisted pedals the car eases off while the hands turn the wheel, so that nobody loses because of their reaction time. In Guided it hardly moves while the wheel is far from the visible mark.

### Messages

One line below the top bar says what has just changed, such as "Solo. New start." A new message replaces the old one. On a phone it takes the place of the coach's banner for a moment, but a warning always goes first.

**The No Dead Key Rule.** If a pedal or a key does nothing for a good reason, a message says the reason.

### Work outside the car

The panel stands bottom left, and the rig fills the picture beside or above it. An amber ring marks the part in question. Every part has its name beside it: a small ink label, and a thin line that ends on the part. No name covers a part, another name or the panel.

**The Secret Fault Rule.** Before the learner decides, nothing gives a fault away. Names and places are the same whether something is broken or not, and both lamps of a pair have the same name. Solo has neither names nor rings.

### Lessons

A moving picture beside four steps, an analogy, and one line to remember in amber. After the drive comes one question about the reason, never about a number.

### Motion

150 to 250 ms for a change of state. The three stars after a drive are the only flourish, and each of them arrives once. All of it ends with `prefers-reduced-motion`, except what the learner came to see: the driving itself and the lesson's picture, which starts still and has a button.

## Do's and Don'ts

### Do:

- **Do** name controls in braces, such as `{with signalLeft}`, so that keys, fingers, gamepads and wheels each read their own words.
- **Do** say what to do, then where to look. The reason waits behind "Why?".
- **Do** look at every new text in German too. One in ten gets more than a third longer.
- **Do** keep the driver's view usable without any display. Solo and the mock exam rely on it.
- **Do** check a new screen at 1440 × 900, 1024 × 768, 844 × 390 and 390 × 844. At 320 × 568 nothing may stick out.

### Don't:

- **Don't** colour a surface to decorate it.
- **Don't** put a card into a card, or a stripe along one side of it.
- **Don't** use emoji or symbols that are not on a road, on a dashboard or in the icon set.
- **Don't** print a number that the learner cannot act on.
- **Don't** praise time spent. Stars and points reward good driving.
