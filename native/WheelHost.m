// Optional macOS host. Web code can vary only the strength of one short,
// symmetric centring spring. Only a native button can acquire the device.
#import <Cocoa/Cocoa.h>
#import <WebKit/WebKit.h>
#import <IOKit/IOKitLib.h>
#import <IOKit/hid/IOHIDKeys.h>
#import <IOKit/hid/IOHIDUsageTables.h>
#import <ForceFeedback/ForceFeedback.h>

enum { maxSpring = FF_FFNOMINALMAX / 20, lifetimeUs = 160000 };

static LONG strength(id number) {
    if (![number isKindOfClass:NSNumber.class] ||
        CFGetTypeID((__bridge CFTypeRef)number) == CFBooleanGetTypeID()) return 0;
    double gain = [number doubleValue];
    return isfinite(gain) && gain > 0 && gain <= 1 ? lround(maxSpring * gain) : 0;
}

static BOOL isWheel(NSInteger page, NSInteger usage, NSString *name) {
    if (page == kHIDPage_Simulation && usage == kHIDUsage_Sim_AutomobileSimulationDevice)
        return YES;
    return page == kHIDPage_GenericDesktop &&
        (usage == kHIDUsage_GD_Joystick || usage == kHIDUsage_GD_GamePad ||
         usage == kHIDUsage_GD_MultiAxisController) &&
        [name isKindOfClass:NSString.class] && [name localizedCaseInsensitiveContainsString:@"wheel"];
}

static BOOL supportsSpring(FFCAPABILITIES caps) {
    return caps.subType == FFCAP_ST_KINESTHETIC &&
        caps.numFfAxes == 1 && caps.ffAxes[0] == FFJOFS_X &&
        (caps.supportedEffects & FFCAP_ET_SPRING);
}

static NSURL *simulatorFile(void) {
    NSURL *bundled = [NSBundle.mainBundle URLForResource:@"Rangierplatz" withExtension:@"html"];
    NSURL *file = bundled ?: [NSBundle.mainBundle.executableURL.URLByDeletingLastPathComponent
            URLByAppendingPathComponent:@"Rangierplatz.html"];
    return file.standardizedURL.absoluteURL;
}

static id property(io_service_t service, CFStringRef key) {
    return CFBridgingRelease(IORegistryEntryCreateCFProperty(service, key, NULL, 0));
}

static NSInteger numberProperty(io_service_t service, CFStringRef key) {
    id value = property(service, key);
    return [value isKindOfClass:NSNumber.class] ? [value integerValue] : 0;
}

static io_service_t findWheel(void) {
    io_iterator_t iter;
    if (IOServiceGetMatchingServices(kIOMainPortDefault, IOServiceMatching(kIOHIDDeviceKey),
                                     &iter) != KERN_SUCCESS) return IO_OBJECT_NULL;
    io_service_t match = IO_OBJECT_NULL, service;
    while ((service = IOIteratorNext(iter))) {
        NSInteger page = numberProperty(service, CFSTR(kIOHIDPrimaryUsagePageKey));
        NSInteger usage = numberProperty(service, CFSTR(kIOHIDPrimaryUsageKey));
        if (!isWheel(page, usage, property(service, CFSTR(kIOHIDProductKey)))) {
            IOObjectRelease(service);
            continue;
        }
        if (match) {
            IOObjectRelease(service);
            IOObjectRelease(match);
            match = IO_OBJECT_NULL;
            break;
        }
        match = service;
    }
    IOObjectRelease(iter);
    return match;
}

// Coefficients and saturations are both limited, even on drivers without
// support for separate force saturation. No global gain or device reset.
static FFCONDITION spring(LONG value) {
    return (FFCONDITION){
        .lPositiveCoefficient = value, .lNegativeCoefficient = value,
        .dwPositiveSaturation = maxSpring, .dwNegativeSaturation = maxSpring,
        .lDeadBand = 75
    };
}

@interface WheelHost : NSObject <NSApplicationDelegate, NSWindowDelegate, WKScriptMessageHandler, WKNavigationDelegate>
@end

@implementation WheelHost {
    NSWindow *_window;
    NSButton *_button;
    NSTextField *_status;
    WKWebView *_web;
    FFDeviceObjectReference _device;
    FFEffectObjectReference _effect;
    NSTimer *_watchdog;
    BOOL _active;
    BOOL _loaded;
}

- (void)stop {
    [_watchdog invalidate];
    _watchdog = nil;
    if (_effect && _active) FFEffectStop(_effect);
    _active = NO;
}

- (void)disable {
    [self stop];
    if (_effect) FFDeviceReleaseEffect(_device, _effect);
    if (_device) FFReleaseDevice(_device);
    _effect = NULL;
    _device = NULL;
    _button.title = @"Enable wheel spring";
    _status.stringValue = @"Off · Map your steering wheel in Practice settings before enabling.";
}

- (BOOL)prepareSpring {
    io_service_t wheel = findWheel();
    if (!wheel) return NO;
    BOOL ok = FFIsForceFeedback(wheel) == FF_OK && FFCreateDevice(wheel, &_device) == FF_OK;
    IOObjectRelease(wheel);
    FFCAPABILITIES caps = {0};
    if (!ok || !_device || FFDeviceGetForceFeedbackCapabilities(_device, &caps) != FF_OK ||
        !supportsSpring(caps)) return NO;
    DWORD axis = FFJOFS_X;
    LONG direction = 1;
    FFCONDITION condition = spring(0);
    FFEFFECT definition = {
        .dwSize = sizeof(FFEFFECT), .dwFlags = FFEFF_CARTESIAN | FFEFF_OBJECTOFFSETS,
        .dwDuration = lifetimeUs, .dwGain = FF_FFNOMINALMAX, .dwTriggerButton = FFEB_NOTRIGGER,
        .cAxes = 1, .rgdwAxes = &axis, .rglDirection = &direction,
        .cbTypeSpecificParams = sizeof(condition), .lpvTypeSpecificParams = &condition
    };
    return FFDeviceCreateEffect(_device, kFFEffectType_Spring_ID, &definition, &_effect) == FF_OK && _effect;
}

- (void)toggle:(id)sender {
    if (_device) { [self disable]; return; }
    if (!_window.isKeyWindow || ![self prepareSpring]) {
        [self disable];
        _status.stringValue = @"Unavailable · Requires one supported Mac force-feedback wheel.";
        return;
    }
    _button.title = @"Disable wheel spring";
    _status.stringValue = @"Armed · Waiting for mapped steering input and vehicle movement.";
    [_window makeFirstResponder:_web];
}

- (void)userContentController:(WKUserContentController *)controller
      didReceiveScriptMessage:(WKScriptMessage *)message {
    if (!_effect) return;
    if (!message.frameInfo.isMainFrame || message.webView != _web ||
        ![message.name isEqualToString:@"wheelSpring"] || !_window.isKeyWindow || !NSApp.active) {
        [self disable];
        return;
    }
    LONG amount = strength(message.body);
    if (!amount) {
        [self stop];
        _status.stringValue = @"Armed · Spring idle.";
        return;
    }
    FFCONDITION condition = spring(amount);
    FFEFFECT params = {
        .dwSize = sizeof(FFEFFECT),
        .cbTypeSpecificParams = sizeof(condition), .lpvTypeSpecificParams = &condition
    };
    _active = YES;
    if (FFEffectSetParameters(_effect, &params, FFEP_TYPESPECIFICPARAMS | FFEP_START) != FF_OK) {
        [self disable];
        _status.stringValue = @"Off · Device rejected the spring update.";
        return;
    }
    [_watchdog invalidate];
    _status.stringValue = @"Active · Return spring capped at 5%.";
    _watchdog = [NSTimer scheduledTimerWithTimeInterval:0.14 repeats:NO block:^(__unused NSTimer *timer) {
        [self stop];
        self->_status.stringValue = @"Armed · Spring idle.";
    }];
}

- (void)windowDidResignKey:(NSNotification *)note { [self disable]; }
- (void)applicationDidResignActive:(NSNotification *)note { [self disable]; }
- (void)windowWillClose:(NSNotification *)note {
    [self disable];
    [_web.configuration.userContentController removeScriptMessageHandlerForName:@"wheelSpring"];
}
- (void)applicationWillTerminate:(NSNotification *)note { [self disable]; }
- (BOOL)applicationShouldTerminateAfterLastWindowClosed:(NSApplication *)app { return YES; }
- (void)webViewWebContentProcessDidTerminate:(WKWebView *)webView { [self disable]; }

- (void)webView:(WKWebView *)webView decidePolicyForNavigationAction:(WKNavigationAction *)action
    decisionHandler:(void (^)(WKNavigationActionPolicy))handler {
    NSURL *url = action.request.URL;
    BOOL local = action.targetFrame.isMainFrame && !_loaded &&
        ([url.absoluteString isEqualToString:@"about:blank"] ||
         [url.standardizedURL.absoluteString isEqualToString:simulatorFile().absoluteString]);
    if (local) _loaded = YES;
    handler(local ? WKNavigationActionPolicyAllow : WKNavigationActionPolicyCancel);
}

- (void)applicationDidFinishLaunching:(NSNotification *)note {
    NSURL *file = simulatorFile();
    NSString *html = [NSString stringWithContentsOfURL:file encoding:NSUTF8StringEncoding error:nil];
    NSRange head = html ? [html rangeOfString:@"<head>"] : NSMakeRange(NSNotFound, 0);
    if (!html || head.location == NSNotFound) {
        fprintf(stderr, "Missing simulator. Run npm run build first.\n");
        [NSApp terminate:nil];
        return;
    }
    // A single trusted in-memory document with no external fetches or navigation.
    NSString *policy = @"<head><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; form-action 'none'; base-uri 'none'\">";
    html = [html stringByReplacingCharactersInRange:head withString:policy];
    WKWebViewConfiguration *config = [WKWebViewConfiguration new];
    [config.userContentController addScriptMessageHandler:self name:@"wheelSpring"];
    _window = [[NSWindow alloc] initWithContentRect:NSMakeRect(0,0,1240,810)
        styleMask:NSWindowStyleMaskTitled | NSWindowStyleMaskClosable | NSWindowStyleMaskResizable |
                  NSWindowStyleMaskMiniaturizable backing:NSBackingStoreBuffered defer:NO];
    _window.delegate = self;
    _window.releasedWhenClosed = NO;
    _window.title = @"Rangierplatz · Steering wheel";
    _window.contentMinSize = NSMakeSize(750, 520);
    NSView *content = _window.contentView;
    _web = [[WKWebView alloc] initWithFrame:NSMakeRect(0,0,1240,770) configuration:config];
    _web.navigationDelegate = self;
    _web.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    [content addSubview:_web];
    _button = [NSButton buttonWithTitle:@"Enable wheel spring" target:self action:@selector(toggle:)];
    _button.frame = NSMakeRect(8,775,180,30);
    _button.autoresizingMask = NSViewMinYMargin;
    [content addSubview:_button];
    _status = [NSTextField labelWithString:@""];
    _status.frame = NSMakeRect(200,783,1026,17);
    _status.autoresizingMask = NSViewWidthSizable | NSViewMinYMargin;
    [content addSubview:_status];
    [self disable];
    [_web loadHTMLString:html baseURL:file];
    [_window center];
    [_window makeKeyAndOrderFront:nil];
    if (@available(macOS 14.0, *)) [NSApp activate];
    else [NSApp activateIgnoringOtherApps:YES];
}
@end

static int test(void) {
    NSURL *file = simulatorFile();
    assert(file.isFileURL && !file.baseURL && [file isEqual:[NSURL URLWithString:file.absoluteString]]);
    assert(strength(@1) == 500 && strength(@0.5) == 250 && strength(@0) == 0);
    assert(!strength(@YES) && !strength(@(-1)) && !strength(@2) && !strength(@(NAN)));
    assert(!strength(@"1") && !strength(@[]) && !strength(NSNull.null));
    assert(isWheel(2, 2, nil) && isWheel(1, 4, @"Racing Wheel"));
    assert(!isWheel(1, 2, @"Mouse wheel") && !isWheel(1, 5, @"Gamepad"));
    FFCAPABILITIES caps = {.supportedEffects=FFCAP_ET_SPRING, .subType=FFCAP_ST_KINESTHETIC,
                           .numFfAxes=1, .ffAxes={FFJOFS_X}};
    assert(supportsSpring(caps));
    caps.numFfAxes = 2;
    assert(!supportsSpring(caps));
    caps.numFfAxes = 1;
    caps.subType = FFCAP_ST_VIBRATION;
    assert(!supportsSpring(caps));
    FFCONDITION condition = spring(strength(@1));
    assert(condition.lPositiveCoefficient == 500 && condition.lNegativeCoefficient == 500);
    puts("Wheel spring bounds and device filters passed without hardware.");
    return 0;
}

int main(int argc, const char *argv[]) {
    @autoreleasepool {
        if (argc == 2 && !strcmp(argv[1], "--self-test")) return test();
        NSApplication *app = NSApplication.sharedApplication;
        [app setActivationPolicy:NSApplicationActivationPolicyRegular];
        __attribute__((objc_precise_lifetime)) WheelHost *host = [WheelHost new];
        app.delegate = host;
        [app run];
    }
    return 0;
}
