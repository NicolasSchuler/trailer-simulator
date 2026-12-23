# Build and develop Rangierplatz

Already have `Rangierplatz.html`? Open it directly in a WebGL 2 browser and [try the simulator](getting-started.md). This guide is for working with the source.

[Set up](#set-up) · [Check a change](#check-a-change) · [Try it in the browser](#try-it-in-the-browser) · [Build](#build-the-offline-file) · [Publish](#publish-the-website) · [Release](#release-a-version) · [Tour through the code](#tour-through-the-code) · [Find a feature](#find-a-feature)

## Set up

You need Node.js 26 with npm. The version is written in [.nvmrc](../.nvmrc), so `nvm install` picks the right one. Open a terminal in the folder that contains [package.json](../package.json) and install the locked packages.

```sh
npm ci
```

This needs the network once and replaces an existing `node_modules` folder. Repeat it when [package-lock.json](../package-lock.json) changes.

### Run locally

```sh
npm run dev
```

Open the address that Vite prints. It listens on `127.0.0.1` and reflects your edits. Press <kbd>Ctrl</kbd> + <kbd>C</kbd> in the terminal to stop it.

A name after the address opens an exercise directly, for example `#corner` or `#country`. The names stand in [course.ts](../src/course.ts).

## Check a change

```sh
npm run verify
```

This one command runs every check side by side and prints a table. It shows the full output only for steps that fail. The workflows on GitHub run the same command.

The verdict does not depend on the time, your settings or the order of the tests. The steps need no network, get a fixed time zone and language, and see none of your shell settings apart from a few paths. Another Node version is refused. Only the last digits of functions such as `Math.sin` may differ between processors, so the golden drives allow for a tiny difference.

| Step | What it protects | How to fix a failure |
| --- | --- | --- |
| versions | The app has one version number and the MIT licence in every place. Packages have exact versions and match the installed ones. Everything uses the same Node version. GitHub Actions are pinned to a commit. | Correct the place it names. Run `npm ci` if installed packages differ. |
| lint | Formatting and the rules in [biome.json](../biome.json). | `npm run fix` repairs most findings. |
| types | TypeScript in `src` and `tests`. | Correct the types. |
| purity | The same input always gives the same drive. Nothing that [session.ts](../src/session.ts) loads may use chance, a clock, a timer, the page or the language of the computer. | Take numbers from `randomSource`, count ticks, or move the code out of the simulation. If a use is harmless, add it with a reason to the list in [purity.ts](../scripts/checks/purity.ts). |
| unused | Every export in `src` is needed. Exports that only tests use are listed, but allowed. | Remove the code, or only the word `export`. |
| ids | Every button and text that a window looks for exists, and no window uses an id that the page has already. Otherwise a button does nothing, without any error. | Choose another id, or remove the leftover code. |
| docs | Links, anchors and images in the guides lead somewhere. The [controls](controls.md) name every key and the [exercises](exercises.md) every exercise. | Correct the guide. |
| german | Every text has a [German version](#texts-and-languages) with the same values, keys and tags. No text reaches the page without being looked up, and no entry is left over. | Add or correct the entry in [src/german](../src/german/), or wrap the text in `t`. |
| build | Two builds in different environments give the same bytes. The file loads nothing from the network, includes the licences of its parts and stays below its size budget. | The message shows the first difference or the address. Raise `sizeBudget` in [build.ts](../scripts/checks/build.ts) only on purpose. |
| tests | Rules, physics, [golden drives](#golden-drives) and the [work per tick](#work-per-tick). | Run the failing file alone, as shown below. |

- `npm run verify -- --only=types` runs one step. Separate several with commas.
- `npm run verify -- --list` shows what each step does and its command.
- `node --test tests/challenge.test.ts` runs a single test file.
- `npm run check` runs only lint and types.

The rule `noDescendingSpecificity` is switched off. The stylesheets are ordered by component, and the rule only ever compared parts that can never be the same element.

Biome also lists functions that have grown too complex. These notes never fail a check. Run `npx biome check` to see them.

Some checks need the network or other tools and therefore run only [on GitHub](../.github/workflows/ci.yml): the audit of npm packages, the Rust code, the Mac app and the security of the workflows. Links to other websites are not checked.

### Golden drives

[Seven short drives](../tests/golden.test.ts) are recorded in [manoeuvres.json](../tests/golden/manoeuvres.json). Each row holds the position, speed, forces and engine speed after another half second. The test drives them again and accepts a difference of 0.000002 at most, so it notices any change to the physics.

If you did not mean to change the physics, look for the cause. If you did, record the drives again and review the differences before you commit them together with your change.

```sh
npm run test:golden
git diff tests/golden
```

### Work per tick

The simulation runs 120 ticks per second next to the 3D scene. [The performance test](../tests/performance.test.ts) counts the function calls and loop passes per tick in eight kinds of drive. It does not measure time, so a slow or busy computer gets the same numbers. A failure names the functions that run most often. Raise a limit only for a feature that is worth the time.

### Git hooks

The hooks are optional. Turn them on once per clone.

```sh
npm run hooks
```

Every commit then runs the fast steps, which takes a few seconds. They see exactly what you are about to commit, so they notice a file you forgot to add. Every push runs all steps on your working folder. To skip a hook once, add `--no-verify` to the Git command. To turn them off, run `git config --unset core.hooksPath`.

### What the tests establish

The [driving tests](../tests/driving-physics.test.ts) compare the motion model with exact solutions for straight lines and steady bends. They also let a simulated keyboard driver follow the steering suggestions through seven exercises, at normal and at creep speed. This driver decides every 200 ms and knows only the suggested wheel angle and the prompt to stop. The tests use the default vehicle and 16 rigs with short and long dimensions. In four of the exercises, parked cars narrow the street.

| Test | What it covers |
| --- | --- |
| [Gearboxes](../tests/drivetrain.test.ts), [gear lever](../tests/gear-lever.test.ts), [input](../tests/input.test.ts) and [several fingers](../tests/touch.test.ts) | Creep, stalling, rolling back, load transfer, short key presses, the touch bar, and a button for the second thumb. |
| [Steering wheels](../tests/hardware.test.ts) and their [setup](../tests/wheel.test.ts) | Known and unknown devices, separate pedals, shifters, a wheel that disappears. |
| [Attempts](../tests/simulation.test.ts) and [Solo](../tests/attempts.test.ts) | Demonstration, rewind, corrections, contact, coupling steps and the brake check. |
| [Pace](../tests/pace.test.ts) | The car rolls slowly while the hands are busy, and somebody with a slow reaction still gets round the corner. |
| [Combinations](../tests/combinations.test.ts) | Every car with every trailer in the example for Reverse left. |
| [Coaching](../tests/coaching.test.ts), the [way out of a mistake](../tests/way-out.test.ts) and [lessons](../tests/teaching.test.ts) | Advice that fits the situation. Whoever does only what the card says reaches the target, even after a mistake. Every title of the coach has a reason. The figures in the lessons match the model. |
| [Open road](../tests/road-drive.test.ts) and its [example driver](../tests/road-pilot.test.ts) | Lane help, careless driving, leaving the road, and complete drives with every trailer. |
| [Harder places](../tests/challenge.test.ts) | Five sites, repeatable starts, mirrors and crossing traffic. |
| [Instructor](../tests/instructor.test.ts) | Repetitions, fading help, choice of voice, warnings and limits in Solo. |
| [Replay](../tests/replay-analysis.test.ts) | Where you left the example, other steering and driving on from a recorded moment. |
| [Mock exam](../tests/exam.test.ts) and [progress](../tests/progress.test.ts) | Order of the stages, retries and skips. Stars, points and badges. |
| [Languages](../tests/language.test.ts) and [German](../tests/german.test.ts) | Word order, plurals, numbers and names of keys. In every exercise the coach speaks German, and the drive stays the same. |

A passing run shows that the scripted inputs reach the goal. It cannot show how easily a learner does.

### Try it in the browser

The tests see neither the picture nor the sound. Build the offline file, disconnect the network and open the file from another folder.

1. Start **Reverse left** in **Guided**. Choose **Show me**, then **Follow**. Hold <kbd>Q</kbd> and compare the mirror with the [illustrated example](reverse-left.md#follow).
2. Choose **Take the wheel** and reverse with <kbd>Shift</kbd> + <kbd>S</kbd>. Steer a little, rewind with <kbd>Backspace</kbd> and restart with <kbd>R</kbd>.
3. Drive a few metres and press <kbd>P</kbd>. Speed, steering and gap must stay the same when you change from **As driven** to **From above**. Only **Drive from here** may replace the later part of the drive.

Then try the sound, the voice and a real steering wheel on the devices that you want to support. To see how fast the picture is drawn, tick **Show the frame rate** in **Settings → Sound and picture**.

### Packages

New packages get an exact version, and npm skips releases of the last seven days, as Dependabot does. Both rules are in [.npmrc](../.npmrc). For an urgent security fix, name the version and add `--min-release-age=0`.

## Build the offline file

```sh
npm run build
```

Look for **Simulator written to dist/Rangierplatz.html**. You can copy this one file to another folder and open it offline. The `index.html` in the project root is only the entry point for development.

[The build script](../scripts/build.mjs) bundles the simulator with Vite. It places the code, styles, fonts and licence notices in one page and stops if anything is left over. All results go to the ignored `dist` folder.

| Command | Result | Use |
| --- | --- | --- |
| `npm run build` | `dist/Rangierplatz.html` | Your own copy. Includes [spoken cues](#optional-mac-builds) if you prepared them. |
| `npm run build:desktop` | `dist/desktop/index.html` | The public file. Releases contain it as `Rangierplatz.html`. |
| `npm run build:pages` | `dist/pages/` | The website, which can be installed and works offline. Adds a manifest, a service worker and icons. |
| `npm run build:mac` | `dist/Rangierplatz.app` | A Mac app around your own copy. |
| `npm run package:mac` | `.dmg` and `.zip` in `dist` | The Mac app around the public file. |
| `npm run tauri:build` | Installers in `src-tauri/target/release/bundle` | Windows, Linux and Mac apps around the public file. Needs Rust. |

Public files never contain local voice clips. To test installation and offline use of the website, serve `dist/pages` over HTTP. `npm run tauri:dev` opens the development version in a desktop window.

### Optional Mac builds

- **Spoken cues.** The [instructor](instructor.md) uses a voice of the browser in the language of the app. If there is no English one, your own copy can include short, fixed phrases. With the Samantha voice installed, run `npm run voice` and then `npm run build`. [The voice script](../scripts/prepare-voice.mjs) writes `output/coach-voice/local.json`. Your builds include the clips as long as this file exists. Distances remain in the written advice.
- **Steering spring.** The Mac app can pull a compatible steering wheel towards the centre. It needs the Apple command line tools and runs on Apple and Intel processors. The [Mac guide](../native/README.md) covers compatible devices, signing and the self-test.
- **Icons.** After a change to the [rounded icon](images/rangierplatz-icon.webp) or the [full square](images/rangierplatz-square.webp), run `npm run icons` and commit the results in `assets/icons` and `src-tauri/icons`. Use the full square where a system rounds the corners itself. The [standalone mirror](images/rangierplatz-mirror.webp) has a transparent background.

## Publish the website

Every push to `main` starts the [Pages workflow](../.github/workflows/pages.yml). It runs `npm run verify` and publishes the [public simulator](https://nicolasschuler.github.io/trailer-simulator/). If a step fails, the current site stays online. Only the separate deployment job may publish.

To publish the same revision again, choose **Run workflow** on `main` in the [list of runs](https://github.com/NicolasSchuler/trailer-simulator/actions/workflows/pages.yml). **Settings → Pages → Source** must stay on [GitHub Actions](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Release a version

1. Run `npm version 0.2.0 --no-git-tag-version` with the new number. It changes `package.json` and `package-lock.json`.
2. Write the same number into [tauri.conf.json](../src-tauri/tauri.conf.json), [Cargo.toml](../src-tauri/Cargo.toml) and the `rangierplatz` entry in [Cargo.lock](../src-tauri/Cargo.lock).
3. Run `npm run verify`. The versions step finds a place you missed.
4. Commit, push to `main` and wait for the checks.
5. Run `git tag v0.2.0` and `git push origin v0.2.0`.

The tag starts the [release workflow](../.github/workflows/release.yml). It compares the tag with the version, runs `npm run verify` and builds the offline file, the Mac app and the installers for Windows and Linux. It then publishes them with `SHA256SUMS.txt` and a proof of origin. A version such as `0.2.0-beta.1` becomes a pre-release.

For Homebrew, [render-cask.mjs](../scripts/render-cask.mjs) writes `rangierplatz.rb`. If the secret `HOMEBREW_TAP_TOKEN` exists, the workflow opens a pull request in `NicolasSchuler/homebrew-tap`, except for a pre-release. The token needs read and write access to contents and pull requests of that repository only.

## Tour through the code

| Folder | Contents |
| --- | --- |
| [src](../src/) | The simulator. |
| [tests](../tests/) | Tests for Node's test runner and the golden drives. |
| [scripts](../scripts/) | The build, `verify` and its [checks](../scripts/checks/). |
| [docs](./) | The guides. [llm.txt](../llm.txt) sums them up for language models. |
| [native](../native/) | The Mac app with the steering spring. |
| [src-tauri](../src-tauri/) | The desktop app for Windows, Linux and Mac. |
| [.github/workflows](../.github/workflows/) | Checks, website and releases. |

### The main parts

- **[Session](../src/session.ts)** is one attempt: where the rig stands, how fast it moves and what has happened so far. It knows neither the page nor the clock, so the same input always gives the same drive.
- **[Simulator](../src/simulator.ts)** owns the current attempt and everything that draws, sounds and steers it. The windows and displays read it and call its methods.
- **[DriveLoop](../src/drive-loop.ts)** runs once per picture. It reads the controls, advances the attempt in steps of 1/120 second, and then draws, sounds and records the result.
- **[Hud](../src/hud.ts)** writes the display over the view, about 20 times per second. The [coach card](../src/coach-card.ts), the [gears](../src/drive-hud.ts), the [strip with the keys](../src/strip.ts) and the [touch controls](../src/touch.ts) have files of their own.
- **[Windows](../src/windows.ts)** is the one dialog of the app. Each file that ends in `-window.ts` fills it: the exercises, settings, pause, results, controls, lessons, logbook and garage. The app stands still while it is open.
- **[main.ts](../src/main.ts)** connects these parts and the buttons of the page.

### Follow a steering input

1. [actions.ts](../src/actions.ts) lists every control and its keys. [input.ts](../src/input.ts) turns keys, mouse, fingers and [steering wheels](../src/hardware.ts) into one command. [commands.ts](../src/commands.ts) carries out single presses such as rewind.
2. In Assisted, [pace.ts](../src/pace.ts) slows the car while the hands turn the wheel. Then the loop passes the command to the session, which moves on by 1/120 second at a time.
3. In the yard and in town, [steering.ts](../src/steering.ts) turns the wheel, [dynamics.ts](../src/dynamics.ts) and [drivetrain.ts](../src/drivetrain.ts) change the speed, and [rig.ts](../src/rig.ts) moves the car and the trailer. On the open road, [road-drive.ts](../src/road-drive.ts) takes over this step. It uses [road-dynamics.ts](../src/road-dynamics.ts) with the [engine](../src/engine.ts) and the [tyres](../src/handling.ts). [Why there are two models](simulation.md#two-models-for-two-speeds).
4. [course.ts](../src/course.ts) supplies the exercises, routes and boundaries. [assessment.ts](../src/assessment.ts) decides when a goal is reached.
5. [coaching.ts](../src/coaching.ts) names the one thing to do next, with one function for each exercise. After a mistake, [way-out.ts](../src/way-out.ts) leads the learner back to a place where the rest can still work. The coach card, the road signs, the recording and the instructor all read the same advice. [steady-cue.ts](../src/steady-cue.ts) keeps each sentence on the card long enough to be read. [control-words.ts](../src/control-words.ts) fills in the key, or leaves it out when you steer with your fingers or a wheel.
6. [render.ts](../src/render.ts) draws the scene and the mirrors, [guides.ts](../src/guides.ts) the wheel paths, [map.ts](../src/map.ts) and [road-chart.ts](../src/road-chart.ts) the maps, and [audio.ts](../src/audio.ts) the sound.
7. [recording.ts](../src/recording.ts) stores the drive, [replay.ts](../src/replay.ts) plays it back, and [history.ts](../src/history.ts) keeps the last results.

### How the picture stays fast

Scenes are written as thousands of simple parts. [bake.ts](../src/bake.ts) joins those that share a material into a few large ones, so the graphics chip gets few orders.

These are the times for one picture at high quality, on an Apple M4 in a window of 1440 × 900 with a pixel ratio of 2. The second time covers 95 of 100 pictures. A display with 120 Hz leaves 8.3 ms.

| View | Graphics | Processor | Draw calls | Triangles |
| --- | --- | --- | --- | --- |
| Reverse left, from the seat | 3.9 / 4.9 ms | 1.2 / 1.7 ms | 130 | 492,000 |
| Reverse left, from outside | 3.7 / 4.6 ms | 0.8 / 1.0 ms | 74 | 284,000 |
| Drive through town | 4.4 / 4.8 ms | 1.6 / 2.3 ms | 215 | 596,000 |
| Country road | 5.0 / 5.8 ms | 4.0 / 4.9 ms | 190 | 355,000 |
| Motorway | 5.0 / 5.7 ms | 4.2 / 4.9 ms | 222 | 347,000 |

**Show the frame rate** in **Settings → Sound and picture** also shows the calls and triangles. After you have added something to a scene, compare them with this table.

[quality.ts](../src/quality.ts) chooses the picture quality in **Automatic**. It judges the times of whole groups of pictures, so a single slow one changes nothing.

`eyePoint()` in [view-setup.ts](../src/view-setup.ts) is the place of the driver's eyes in each car. The windscreen, the rain on it and the wipers follow it.

### Texts and languages

The app speaks English and German. Every text stands in English where it is used, and that text is the key for the German one. [language.ts](../src/language.ts) looks it up. Without an entry, the English text appears.

```ts
t("Pull forward");
t`The turn begins in ${distance}.`; // The key is "The turn begins in {0}."
```

To add a text:

1. Write it in English and wrap it in `t`, or a whole table in `texts`. Titles of the coach, tasks and results stay as they are, because rules compare them and drives are saved with them. `label`, `say`, `shown` and the windows translate such names when they show them.
2. Add the German version to the file in [src/german](../src/german/) that covers this part of the app. Values such as `{0}` may change places and choose a form: `Die {0:left=linke|right=rechte} Lampe`. Names of controls such as `{with signalLeft}` stay in the text.
3. Does one English word need two German ones? Add a note to the key, as in `t("Wide [street]")`. Nobody sees it. This works in `t`, not in `texts`.
4. Run `npm run verify -- --only=german`. It lists texts without an entry and entries that nothing uses.

Write numbers with `decimal`, so that German gets its comma. Address the learner with *du*, in sentences no longer than the English ones. Keep one word for each thing: the rig is always *Gespann*, the bend *Knick*. [The glossary](german-glossary.md) has them all.

[language-choice.ts](../src/language-choice.ts) takes the stored language or that of the browser. It is the first import of [main.ts](../src/main.ts), so that all tables are filled in the right language. After a change, [language-switch.ts](../src/language-switch.ts) therefore loads the page again. Tests run in English until they call `speak`.

### Styles

[theme.css](../src/theme.css) holds the colours, sizes and controls that everything shares. [ui.css](../src/ui.css) covers the display while you drive and [windows.css](../src/windows.css) the windows. The other stylesheets belong to one part each, such as [garage.css](../src/garage.css). [DESIGN.md](../DESIGN.md) explains the rules behind them, and the [review of the interface](ux-review.md) shows where they come from.

## Find a feature

| Feature | Start with |
| --- | --- |
| Lessons, "Why?" and the question after a drive | [teaching.ts](../src/teaching.ts) for the words, [briefing.ts](../src/briefing.ts), [explain-window.ts](../src/explain-window.ts), [lesson-diagram.ts](../src/lesson-diagram.ts) |
| Learning path, stars, points and badges | [learning-path.ts](../src/learning-path.ts), [progress.ts](../src/progress.ts), [logbook.ts](../src/logbook.ts) |
| The example and **Show me** | [course.ts](../src/course.ts) for its path, [example.ts](../src/example.ts) for its speed and hands, [road-pilot.ts](../src/road-pilot.ts) on the open road |
| Language | [language.ts](../src/language.ts), [language-choice.ts](../src/language-choice.ts), [language-switch.ts](../src/language-switch.ts), [src/german](../src/german/) |
| Settings | [options.ts](../src/options.ts), [settings-window.ts](../src/settings-window.ts), [drive-settings.ts](../src/drive-settings.ts) |
| Garage | [garage.ts](../src/garage.ts), [garage-form.ts](../src/garage-form.ts), [preferences.ts](../src/preferences.ts), [towing.ts](../src/towing.ts) for the weight check and the comparison |
| Cars and trailers | [cars.ts](../src/cars.ts), [profile.ts](../src/profile.ts), [vehicles.ts](../src/vehicles.ts) |
| Gears | [gear-lever.ts](../src/gear-lever.ts), [drivetrain.ts](../src/drivetrain.ts), [drive-controls.ts](../src/drive-controls.ts) |
| Steering wheels and their setup | [hardware.ts](../src/hardware.ts), [wheel-profiles.ts](../src/wheel-profiles.ts), [wheel-guide.ts](../src/wheel-guide.ts), [wheel-setup.ts](../src/wheel-setup.ts), [wheel-spring.ts](../src/wheel-spring.ts) |
| Cockpit, hands and seat | [cabin.ts](../src/cabin.ts), [instruments.ts](../src/instruments.ts), [hands.ts](../src/hands.ts) for the movement, [gloves.ts](../src/gloves.ts) for the look |
| Lights | [lights.ts](../src/lights.ts), [illumination.ts](../src/illumination.ts) |
| Weather | [weather.ts](../src/weather.ts), [sky.ts](../src/sky.ts) |
| Yard and town | [yard.ts](../src/yard.ts), [drive.ts](../src/drive.ts), [parking.ts](../src/parking.ts), [traffic.ts](../src/traffic.ts), [scenery.ts](../src/scenery.ts) |
| [Open road](open-road.md) | [road-map.ts](../src/road-map.ts) for the shape, [road-drive.ts](../src/road-drive.ts) for the rules and the coach, [road-traffic.ts](../src/road-traffic.ts), [road-pilot.ts](../src/road-pilot.ts) for the demonstration, [road-scene.ts](../src/road-scene.ts) for the landscape, [cup.ts](../src/cup.ts) for the coffee |
| Coupling and pre-drive checks | [procedure.ts](../src/procedure.ts) for the order, [checks.ts](../src/checks.ts) and [faults.ts](../src/faults.ts) for what can be wrong, [rig-work.ts](../src/rig-work.ts) for the panels, [work-view.ts](../src/work-view.ts) for the camera and the ring |
| [Harder places](challenges.md) and [mock exam](mock-exam.md) | [challenge.ts](../src/challenge.ts), [exam.ts](../src/exam.ts) |
| [Instructor](instructor.md) | [instructor-training.ts](../src/instructor-training.ts), [instructor.ts](../src/instructor.ts), [local-cues.ts](../src/local-cues.ts) |
| [Replay](controls.md#replay-your-drive) and comparison | [replay-analysis.ts](../src/replay-analysis.ts), [replay-comparison.ts](../src/replay-comparison.ts), [clearance.ts](../src/clearance.ts) |

When you change a control, an exercise or a target, update its guide and test together. Three guides also exist in German, in [docs/de](de/reverse-left.md). Take new screenshots at the named moments of the demonstration with the default vehicle, so that the map and the mirror still match.

[Practice guide](README.md) · [Simulation and limits](simulation.md) · [Troubleshooting](troubleshooting.md)
