# Optional Mac steering wheel host

The standard [offline simulator](../README.md) runs in the browser. This additional Mac window lets a compatible physical steering wheel pull gently toward centre as you move. The [spring](WheelHost.m) acts on the wheel's own position. It does not model tyre forces, impacts or a measured steering rack.

## Requirements

- macOS 12 or later and the Apple command line developer tools.
- One physical steering wheel visible to WebKit as a game controller. The simulator must be able to learn the steering axis.
- A macOS driver that exposes a single X axis with native kinesthetic spring support through [Apple ForceFeedback](https://developer.apple.com/documentation/forcefeedback/ffdevicecreateeffect%28_%3A_%3A_%3A%29). The device must identify itself as an automobile simulation device, or as a joystick, gamepad or multi-axis controller with “wheel” in its product name. Vibration support alone is insufficient.

## Use

From the project directory, with dependencies installed as described in the [development guide](../docs/development.md), run

```sh
npm run build
sh native/build.sh
dist/Rangierplatz-mac
```

The native launcher reads the adjacent `dist/Rangierplatz.html` file. Keep those two files together. There is no local server, network connection or driver installation. The app contains a single WebKit view and a native spring switch. WebKit preferences may differ from the browser where you normally practise.

1. With the spring **off**, open **Practice settings → Steering and hardware** and [learn the steering axis](../docs/driving-controls.md). Check that the selected wheel turns the simulated steering wheel in the expected direction.
2. With the physical wheel centred, choose **Enable wheel spring** at the top of the Mac window. Leave room for the wheel to turn. If **Unavailable** appears, the device or driver did not meet the compatibility checks.
3. Drive slowly. The return effect varies with speed and the self-centring slider. It is weaker in reverse. The requested spring coefficient and saturation are limited to 5% of the driver's nominal range. Actual torque depends on the wheel and its own configuration.
4. Choose **Disable wheel spring** or leave the window to switch it off. A pause or stop also stops the effect. Each update expires on the device after 160 ms, with a second timeout in the launcher. If the wheel behaves unexpectedly, disable the spring.

The host accepts only a numeric spring strength through a dedicated WebKit message. It never writes raw HID reports or changes device-wide settings. The build runs `dist/Rangierplatz-mac --self-test` to check bounds, rejected messages and device filters without opening the GUI or accessing hardware. Physical wheel behaviour still needs validation with the intended device.
