# Mac app with steering spring

This app shows the same simulator as the browser. It can also let a steering wheel with force feedback pull gently towards the centre while the car rolls.

You need the app only for this spring. Every other function of a [steering wheel](../docs/driving-controls.md#set-up-a-steering-wheel) works in the browser too.

[Install](#install-it) · [First start](#open-it-for-the-first-time) · [Check your wheel](#check-your-wheel) · [Use the spring](#use-the-spring) · [Build it yourself](#build-it-yourself)

## Install it

You need macOS 12 or later. Use Homebrew:

```sh
brew install --cask NicolasSchuler/tap/rangierplatz
```

Or download `Rangierplatz-macOS-universal.dmg` from [GitHub Releases](https://github.com/NicolasSchuler/trailer-simulator/releases) and drag `Rangierplatz.app` to **Applications**.

The app needs no network. It does not see the settings and stars from your browser.

## Open it for the first time

The app has no certificate from Apple, so macOS blocks it at first.

1. Open Rangierplatz once and close the warning.
2. Open **System Settings → Privacy & Security** and scroll to **Security**.
3. Click **Open Anyway** and confirm.

macOS may ask again after an update.

## Check your wheel

The spring works only if all of this is true:

- Exactly one steering wheel is connected.
- Its driver for macOS offers a centring spring on a single axis through [Apple's ForceFeedback](https://developer.apple.com/documentation/forcefeedback/ffdevicecreateeffect%28_%3A_%3A_%3A%29). Vibration alone is not enough.
- The device calls itself a driving wheel. A joystick, gamepad or multi-axis controller also counts if "wheel" is part of its name.

The spring has only been tested without a real wheel so far. Try yours with care.

## Use the spring

1. Leave the spring off. Open **Settings → Driving → Steering wheel and pedals** and [set up your wheel](../docs/driving-controls.md#set-up-a-steering-wheel). Check that the wheel in the car follows yours.
2. Hold your wheel in the centre and leave room for it to turn. Click **Enable wheel spring** at the top of the window.
3. Drive slowly. The line beside the button tells you what happens:

| Message | Meaning |
| --- | --- |
| **Off** | The spring is switched off. |
| **Unavailable** | The app has found no suitable wheel, or more than one. |
| **Armed** | The spring is ready and waits until you drive. |
| **Active** | The spring pulls your wheel towards the centre. |

Click **Disable wheel spring** to switch it off. It also goes off when you click into another window. **If the wheel moves in a way you do not expect, hold it and switch the spring off.**

The pull grows with your speed and is weaker in reverse. On the open road it also grows in bends, and it goes light when the tyres are about to slide. **Self-centring** in **Settings → Driving** makes it stronger or weaker. You do not feel kerbs, bumps or a collision.

### What keeps it gentle

- The app uses at most 5 % of the strength that the driver offers. The force you feel depends on your wheel and its own settings.
- Each command ends by itself after 160 ms. A timer in the app also stops the spring if nothing new has arrived for 140 ms.
- The spring stops when the car stands and when a window opens.
- The simulator can only send one number to the app: the strength. The app never changes the settings of your wheel.

## Build it yourself

You need the Apple command line tools and the packages from the [development guide](../docs/development.md#set-up).

```sh
npm run build:mac
open dist/Rangierplatz.app
```

This builds the offline file and wraps it in [a small app](WheelHost.m) for Apple and Intel processors. `npm run package:mac` builds the public version, without your own voice clips, and adds a `.dmg` and a `.zip`. All of it goes to `dist`.

The build ends with a self-test of the limits and of the device check. It opens no window and touches no device. To repeat it:

```sh
dist/Rangierplatz.app/Contents/MacOS/Rangierplatz --self-test
```

[Practice guide](../docs/README.md) · [Gears, pedals and steering wheels](../docs/driving-controls.md) · [Troubleshooting](../docs/troubleshooting.md)
