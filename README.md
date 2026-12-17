# <img src="docs/images/rangierplatz-icon-small.webp" width="72" height="72" align="absmiddle" alt=""> Rangierplatz

**A first-person trailer simulator for German Klasse BE learners.** Practise between lessons from the driver’s seat. Watch a left reverse, pause as the trailer turns and take the wheel at the moment you want to try.

[**Drive online**](https://nicolasschuler.github.io/trailer-simulator/) · [Practice guide](docs/README.md) · [Nine base exercises](docs/exercises.md) · [Controls](docs/controls.md) · [Build from source](docs/development.md#build-the-offline-file)

[![GitHub Pages deployment](https://github.com/NicolasSchuler/trailer-simulator/actions/workflows/pages.yml/badge.svg?branch=main)](https://github.com/NicolasSchuler/trailer-simulator/actions/workflows/pages.yml)

[![The demo paused at Follow. The left mirror shows the side of the trailer, the map shows the bend, and Take the wheel sits below the steering wheel.](docs/images/cockpit.webp)](docs/images/cockpit.webp)

## Try a left reverse

[Open the simulator](https://nicolasschuler.github.io/trailer-simulator/) in a desktop browser with WebGL 2—you can also install it as an offline web app (PWA) from the browser address bar. Alternatively, download `Rangierplatz.html` or a desktop package for macOS, Windows or Linux from [GitHub Releases](https://github.com/NicolasSchuler/trailer-simulator/releases), or install on macOS via Homebrew:

```sh
brew install --cask NicolasSchuler/tap/rangierplatz
```

`Rangierplatz.html` runs offline with no installation; on a Mac, double-click it in Finder. In a source checkout, look in `dist/` or [build the offline file](docs/development.md#build-the-offline-file).

1. Leave **Reverse left**, **Guided** and **Assisted** selected. Choose **Watch demo**, then **Follow**.
2. Hold <kbd>Q</kbd> to enlarge the left mirror. The trailer is already pointing into the side street, yet the steering wheel is almost straight.
3. Release <kbd>Q</kbd> and choose **Take the wheel**. Hold <kbd>Shift</kbd> + <kbd>S</kbd> to reverse slowly. Tap <kbd>A</kbd> to steer left and follow the trailer.

Release the keys to slow to a stop. Press <kbd>Backspace</kbd> to rewind a few seconds, or choose **Watch demo** and **Follow** again to repeat the same moment.

## What would you like to practise?

Select the exercise name at the top left to change exercises.

- [Start in the yard](docs/getting-started.md) and see how a small steering input moves the trailer.
- [Work through the left reverse](docs/reverse-left.md) with matching mirror and map views.
- [Catch the trailer](docs/instructor.md) with sets of ten short attempts. Practise changing steering direction with optional spoken cues and automatic pauses.
- [Take a mock exam](docs/mock-exam.md) covering coupling, pre-drive checks, a left reverse, one town junction and uncoupling. See which stages needed a second try.
- [Try five harder approaches](docs/challenges.md), from parked cars to a blind-side reverse. Vary the starting angle, road width and crossing traffic.
- [Try the other exercises](docs/exercises.md), from coupling the trailer to driving through town.
- [Calibrate keyboard steering](docs/vehicle-setup.md), select a trailer and set up both mirrors.
- [Replay your own drive](docs/controls.md#replay-your-drive) with <kbd>P</kbd> before restarting. Try **Compare** on a Guided left reverse. Change the wheel angle in the preview, then choose **Drive from here** to practise the correction.

[Driving settings](docs/driving-controls.md) include Automatic and Manual, grades, load distribution and wheel calibration. Use <kbd>N</kbd> for vehicle sound, <kbd>J</kbd> and <kbd>K</kbd> to indicate, and <kbd>L</kbd> for dipped headlights. Hold <kbd>Z</kbd> to lean out and look back.

Press <kbd>H</kbd> for controls or <kbd>R</kbd> to restart. [Get help if you’re stuck](docs/troubleshooting.md).

Results describe your attempt on a fictional course. Your instructor can help you relate the example to your own vehicle and assess your driving in traffic.

[Vehicle setup](docs/vehicle-setup.md) · [Simulation and limits](docs/simulation.md) · [Development](docs/development.md) · [LLM guide](llm.txt)
