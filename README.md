# <img src="docs/images/rangierplatz-icon-small.webp" width="72" height="72" align="absmiddle" alt=""> Rangierplatz

**Practise driving with a trailer from the driver's seat.** For learners of the German licence class BE who want to rehearse between two lessons: reversing round a corner, coupling, town, country road and motorway.

[**Drive online**](https://nicolasschuler.github.io/trailer-simulator/) · [Practice guide](docs/README.md) · [Exercises](docs/exercises.md) · [Controls](docs/controls.md) · [Build it yourself](docs/development.md)

[![GitHub Pages deployment](https://github.com/NicolasSchuler/trailer-simulator/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/NicolasSchuler/trailer-simulator/actions/workflows/pages.yml)

[![Reverse left from the driver's seat, paused at Follow. The left mirror shows the side of the trailer. The coach says Follow the trailer, and the map shows the bend.](docs/images/cockpit.webp)](docs/images/cockpit.webp)

## Get it

- **In the browser:** [open the simulator](https://nicolasschuler.github.io/trailer-simulator/) on a computer. If you choose **Install** in the browser, it also works offline.
- **In German or English:** the app follows your browser. The button at the bottom left of the menu changes the language.
- **As a file:** download `Rangierplatz.html` from the [releases](https://github.com/NicolasSchuler/trailer-simulator/releases) and open it. It needs no network and no installation.
- **As an app:** the releases also have packages for Mac, Windows and Linux. With Homebrew on a Mac:

```sh
brew install --cask NicolasSchuler/tap/rangierplatz
```

macOS asks for [one confirmation](native/README.md#open-it-for-the-first-time) at the first start.

## Try the key moment of a left reverse

1. Choose **Reverse left** in the menu, then **Start**. In the introduction, choose **Watch the demo**. Click **Follow** to stop at that moment.
2. Hold <kbd>Q</kbd> to enlarge the left mirror. The trailer already points into the side street, but the steering wheel is almost straight.
3. Choose **Take the wheel**. Reverse slowly with <kbd>Shift</kbd> and <kbd>S</kbd>, and steer left with <kbd>A</kbd> to follow the trailer.

Let go of the keys to stop. <kbd>Backspace</kbd> takes you back a few seconds.

## Learn step by step

- **[Start in an empty yard](docs/getting-started.md)** and make the trailer bend for the first time.
- **[Understand why](docs/why-it-works.md)** the trailer goes the other way. Each exercise has one picture to remember.
- **[Work through twelve exercises](docs/exercises.md)**, from the first metre to the motorway. Good drives earn stars.
- **[Repeat one hard moment](docs/instructor.md)** ten times with the instructor, or try [five narrow places](docs/challenges.md).
- **[Drive on the open road](docs/open-road.md)**, a country road and a motorway with lorries, wind and a trailer that can sway.
- **[Drive a mock exam](docs/mock-exam.md)** without any help.
- **[Watch your drive again](docs/controls.md#replay-your-drive)**, find the mistake and drive on from there.

You can [choose among five cars and eight trailers](docs/vehicle-setup.md) or enter the measurements of your school's rig. Keyboard, mouse, touch screen, gamepad and [steering wheel](docs/driving-controls.md#set-up-a-steering-wheel) all work.

Stuck? Press <kbd>H</kbd> for the reason behind the coach's advice, or look at [troubleshooting](docs/troubleshooting.md).

## What it cannot tell you

The streets are invented, and the results describe your drive in this app. They do not say whether you would pass a test. Practise with a real trailer and your instructor, and read [what the simulation leaves out](docs/simulation.md).

## Licence

Rangierplatz is available under the [MIT License](LICENSE). The page it builds also contains [three.js](https://threejs.org) (MIT) and the [Inter](https://rsms.me/inter/) typeface (SIL Open Font License 1.1). Their notices are included.
