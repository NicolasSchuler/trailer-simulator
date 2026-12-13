# Build and develop Rangierplatz

Already have `Rangierplatz.html`? Open it directly in a WebGL 2 browser and [try the simulator](getting-started.md). The steps below are for working with the source.

## Build the offline file

Use Node.js 24 or newer and npm. In a terminal, open the project folder containing [package.json](../package.json). Install the locked dependencies and run the build.

```sh
npm ci
npm run build
```

The initial install needs access to the packages. `npm ci` replaces any existing `node_modules` in this folder. After source edits, run `npm run build` again. Repeat the install if the locked dependencies change.

Look for **Simulator written to dist/Rangierplatz.html**. Open `dist/Rangierplatz.html` in your browser. You can copy that one file to another folder and open it offline. The `index.html` in the project root is the development entry point.

[The build script](../scripts/build.mjs) runs after TypeScript checking. Vite bundles the simulator in memory. The script inlines the JavaScript, stylesheet and assets, includes the Three.js and Inter licence notices and checks for unexpected output files. The [practice guide](README.md) and [LLM guide](../llm.txt) live alongside the source.

### Optional Mac builds

- **Spoken cues.** The [instructor](instructor.md) can use a local English voice exposed by the browser. If none appears, a personal macOS build can include short, fixed phrases. With the Samantha voice installed, run `npm run voice` followed by `npm run build`. The [voice script](../scripts/prepare-voice.mjs) uses `say` and `afconvert` to prepare `output/coach-voice/local.json`. Further personal builds from the same folder include the clips while that file exists. Dynamic distances remain in the written advice.
- **Physical steering spring.** Run `npm run build:mac` on macOS with the Apple command line tools. This builds the HTML file and a WebKit launcher. Keep `dist/Rangierplatz-mac` next to the HTML file. The [Mac host guide](../native/README.md) covers compatibility, the built-in self-test and enabling the spring. The HTML file alone supports wheel input and optional rumble on compatible controllers.

## Publish the GitHub Pages build

The [public simulator](https://nicolasschuler.github.io/trailer-simulator/) uses a [separate deployment repository](https://github.com/NicolasSchuler/trailer-simulator). The source checkout stays local. The site serves one self-contained page from the root of `main`. The empty `.nojekyll` file keeps GitHub from processing the page as a template. See [GitHub’s publishing settings](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

Run `npm run build:pages` to create `dist/pages/index.html`. This build excludes personal voice clips even if you have run `npm run voice`. It includes the three-dimensional scene, browser audio, fonts and licence notices. Browser speech still requires an on-device English voice. Open the generated page and check the controls, mirrors and a replay before publishing.

For a new deployment checkout, run `gh repo clone NicolasSchuler/trailer-simulator output/pages` once. To publish an update from the source directory, run the following commands with a GitHub account that can write to the deployment repository.

```sh
npm run check
npm test
npm run build:pages
git -C output/pages pull --ff-only
cp dist/pages/index.html output/pages/index.html
git -C output/pages add index.html
git -C output/pages diff --cached --stat
git -C output/pages commit -m "Update the simulator"
git -C output/pages push origin main
```

Check the [Pages build](https://github.com/NicolasSchuler/trailer-simulator/actions) and reload the public URL. A local source commit leaves the live site unchanged.

## Run locally

After `npm ci`, start the development server.

```sh
npm run dev
```

Open the local URL printed by Vite. It listens on `127.0.0.1` and reflects source edits. Press <kbd>Ctrl</kbd> + <kbd>C</kbd> in the terminal to stop it. A running server leaves the offline file unchanged.

## Check a change

```sh
npm run check
npm test
npm run build
```

- `npm run check` checks formatting and lint rules with Biome, then runs TypeScript without emitting files.
- `npm test` runs the [TypeScript tests](../tests/) with Node’s test runner.
- `npm run build` produces the offline file for a browser check.

For a quick manual check, open the newly built file away from the project folder with the network disconnected. Leave **Assisted** selected. In **Reverse left → Guided**, open **Watch demo** and choose **Follow**. Hold <kbd>Q</kbd> for the enlarged mirror. Compare it with the [illustrated example](reverse-left.md#follow). Choose **Take the wheel**, reverse with <kbd>Shift</kbd> + <kbd>S</kbd> and try a small steering input. Release the keys, rewind with <kbd>Backspace</kbd> and restart with <kbd>R</kbd>.

### What the tests establish

The [driving tests](../tests/driving-physics.test.ts) compare the motion model with exact straight-line and constant-radius solutions. They also check that the steering suggestions can guide a simulated keyboard driver through seven exercises at normal and creep speeds. The driver makes a steering decision every 200 ms using the rounded wheel readings. The tests cover the default vehicle and all 16 combinations of the four dimension limits.

The tight street layout adds parked vehicles to the four street exercises. The town test scripts observation, signals and stopping. When investigating a missed signal, check whether steering has [cancelled it before the bay](troubleshooting.md#i-signalled-right-but-the-town-exercise-ended). The coupling run ends at the hitch. [Separate tests](../tests/simulation.test.ts) exercise the checklist and brake check.

For a focused run, pass one or more files directly to Node, for example `node --experimental-strip-types --test tests/challenge.test.ts tests/exam.test.ts`.

| Test | What to check after a change |
| --- | --- |
| [Driving controls](../tests/drivetrain.test.ts) and [input](../tests/input.test.ts) | Gear changes, creep, stall recovery, rollback, load transfer, keyboard response and simulated wheel and pedal axes. |
| [Challenges](../tests/challenge.test.ts) | Five sites, varied geometry, repeatable starts, extended mirrors and crossing contacts with a moving or stopped rig. |
| [Instructor](../tests/instructor.test.ts) | Repetition targets, fading cues, voice selection, warnings and Solo restrictions. |
| [Replay](../tests/replay-analysis.test.ts) | First departure, alternate steering and restarting from a recorded state, including rollback and coupling. |
| [Mock exam](../tests/exam.test.ts) | Stage order, retries, skips and the distinction between completed and first-try stages. |

A passing run demonstrates that the scripted inputs can reach the goal for the tested setup. It cannot establish how easily a learner will do so. Check controller mapping, vibration, physical wheel forces, local voices, audio quality and rendering on the target hardware.

To check a recording in the browser, drive a short Guided reverse with sound enabled, press **P** and choose **Replay my drive**. Pause with Space. Change from **As driven** to **Overhead** and check that speed, steering, hitch angle, clearance and time stay fixed. Try **Compare → Try different steering**. Exit and check that the live attempt is unchanged. Open the recording again and use **Drive from here** at an earlier point. Only this action should replace the later drive. In an unfinished Solo attempt only the recorded view is available.

## Follow a steering input through the code

1. [main.ts](../src/main.ts) connects the page to the simulation. [input.ts](../src/input.ts) combines keyboard, pointer and controller input into commands.
2. [session.ts](../src/session.ts) advances an attempt in fixed steps, handles demo playback and rewind, and provides coaching. [steering.ts](../src/steering.ts) updates the wheel angle. [dynamics.ts](../src/dynamics.ts) updates the speed and suspension.
3. [rig.ts](../src/rig.ts) moves the car and trailer together. The [motion model](simulation.md#the-motion-model) explains how the hitch constrains that movement.
4. [course.ts](../src/course.ts) supplies routes and collision checks. [assessment.ts](../src/assessment.ts) checks lane finishes and counts corrections. [yard.ts](../src/yard.ts) and [drive.ts](../src/drive.ts) handle the yard and town goals. [checks.ts](../src/checks.ts) and [procedure.ts](../src/procedure.ts) track inspection and hitch work.
5. [render.ts](../src/render.ts) draws the scene and mirrors. [map.ts](../src/map.ts) draws the plan view, [guides.ts](../src/guides.ts) projects wheel paths and [audio.ts](../src/audio.ts) updates the sound.
6. [recording.ts](../src/recording.ts) retains snapshots of the current attempt and restores them in a separate session. [review.ts](../src/review.ts) manages playback and the last 30 completed results. [clearance.ts](../src/clearance.ts) measures the sampled gap to obstacles, including the moving actors from [traffic.ts](../src/traffic.ts).

[profile.ts](../src/profile.ts) holds the five starting rigs. [preferences.ts](../src/preferences.ts) validates saved vehicle and view settings and computes the comparisons shown in [garage.ts](../src/garage.ts). [calibration-drill.ts](../src/calibration-drill.ts) measures keyboard timing independently of the vehicle geometry.

## Find a feature

- [drive-controls.ts](../src/drive-controls.ts) presents the [handling settings](driving-controls.md). [drivetrain.ts](../src/drivetrain.ts) handles gears and clutch. [wheel.ts](../src/wheel.ts) maps controller axes and [wheel-spring.ts](../src/wheel-spring.ts) controls the optional Mac spring.
- [challenge.ts](../src/challenge.ts) supplies the [challenge](challenges.md) geometry, traffic and targets. [challenge-scene.ts](../src/challenge-scene.ts) draws the site. [exam.ts](../src/exam.ts) sequences the [mock exam](mock-exam.md) and builds the report.
- [instructor-training.ts](../src/instructor-training.ts) defines practice stages and forecasts. [instructor.ts](../src/instructor.ts) runs drills and spoken prompts. [replay-analysis.ts](../src/replay-analysis.ts) computes departures and alternative paths for [replay-comparison.ts](../src/replay-comparison.ts).
- [hands.ts](../src/hands.ts) and [head.ts](../src/head.ts) drive cockpit movement. [illumination.ts](../src/illumination.ts) and [weather.ts](../src/weather.ts) control the changing scene. [audio-clips.ts](../src/audio-clips.ts) generates local samples.

When changing a control, exercise or target, update its guide and the relevant test together. Recheck the [README walkthrough](../README.md) against the offline build. Capture replacement screenshots at the named demo moments with the default vehicle so the map and mirror still match.

## Project icon

The [rounded icon](images/rangierplatz-icon.webp) has transparent corners. The [standalone mirror](images/rangierplatz-mirror.webp) has a transparent background. Use the [full square](images/rangierplatz-square.webp) where an app or site rounds the corners for you.

[Practice guide](README.md) · [Simulation and limits](simulation.md) · [Troubleshooting](troubleshooting.md)
