<h1 align="center">
  <picture>
    <source media="(prefers-reduced-motion: reduce) and (prefers-color-scheme: dark)" srcset="assets/logo-drip-dark.svg#still">
    <source media="(prefers-reduced-motion: reduce)" srcset="assets/logo-drip.svg#still">
    <source media="(prefers-color-scheme: dark)" srcset="assets/logo-drip-dark.svg">
    <img src="assets/logo-drip.svg" width="460" alt="Blood Native">
  </picture>
</h1>

<p align="center"><b>Write iOS and Android apps in Blood. Real native views, run with Expo.</b></p>

<p align="center">
<a href="https://www.npmjs.com/package/blood-native"><img src="assets/badges/npm.svg" alt="Version on npm"></a>
<a href="#license"><img src="assets/badges/license.svg" alt="MIT license"></a>
<a href="https://blood-lang.org"><img src="assets/badges/blood.svg" alt="Blood 0.0.23"></a>
<a href="https://docs.expo.dev"><img src="assets/badges/expo.svg" alt="Expo SDK 58"></a>
<a href="#where-it-runs"><img src="assets/badges/platforms.svg" alt="iOS 17 and later, Android 9 and later"></a>
<a href="#limits"><img src="assets/badges/status.svg" alt="Early alpha"></a>
</p>

[Blood](https://blood-lang.org) is a new compiled language by [Anomaly](https://github.com/anomalyco/blood). That is the whole point of this project: you write a phone app in their language. The screens, the logic, the motion and the tests are all Blood.

Blood Native draws your program straight onto React Native's Fabric renderer, so your screen is made of real iOS and Android views and React is never in the render path. You create, run, hot reload and build the app with Expo.

[Coralogix’s ng-native](https://github.com/coralogix/ng-native) showed how Angular could render native views through React Native’s Fabric renderer. That example inspired Blood Native’s approach to rendering.

> Blood Native is an independent project and is not affiliated with Anomaly, Expo, Coralogix or Meta.

**[Watch Blood Native on a real iPhone 🩸](https://github.com/erkamyaman/blood-native/discussions/136)** (1 min 55 sec). I ran [Tour](examples/tour) in Expo Go, tried the native controls, dragged the liquid around and opened the camera to show the repo.

<table>
<tr>
<td width="33%" valign="top">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/tour-springs-dark.png">
<img src="docs/assets/tour-springs.png" width="250" alt="A page called Springs on an iPhone: a red ball, the curve of its jump as a line of dots, four kinds of spring and a Jump button">
</picture><br>
<b>Springs</b><br>
Motion is plain Blood. The physics runs in your compiled code, frame by frame.<br>
<a href="examples/tour/src/springs.blood">See the code</a>
</td>
<td width="33%" valign="top">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/tour-lists-dark.png">
<img src="docs/assets/tour-lists.png" width="250" alt="A page called Lists on an iPhone, at row 5000 of 10,000, with a red bar in each row">
</picture><br>
<b>Lists</b><br>
10,000 rows. Only the ones on screen exist, and row 5000 is one tap away.<br>
<a href="examples/tour/src/lists.blood">See the code</a>
</td>
<td width="33%" valign="top">
<picture>
<source media="(prefers-color-scheme: dark)" srcset="docs/assets/tour-sheets-dark.png">
<img src="docs/assets/tour-sheets.png" width="250" alt="A sheet over a page called Sheets on an iPhone, with the greeting Hello, Ada, a text field, two switches and a button">
</picture><br>
<b>Native parts</b><br>
The sheet, the text field, the switches and the alert are the phone's own.<br>
<a href="examples/tour/src/sheets.blood">See the code</a>
</td>
</tr>
</table>

<p align="center"><sub>Three pages of <a href="examples/tour">Tour</a>, the example that shows one feature per page, on an iPhone simulator.</sub></p>

[Start](#start) · [An app](#an-app) · [Hot reload](#hot-reload) · [What you get](#what-you-get) · [Where it runs](#where-it-runs) · [Speed](#speed) · [How it works](#how-it-works) · [Limits](#limits) · [Guide](docs/GUIDE.md)

## Start

You need [Node](https://nodejs.org) 22.13 or newer, [Blood](https://blood-lang.org) 0.0.23, and a clang that can write WebAssembly (`brew install llvm lld`, or the NDK from Android Studio).

```sh
npx blood-native doctor
npx blood-native new my-app
cd my-app
npx expo start
```

If you have another version of Blood, it downloads 0.0.23 the first time you build an app. [The guide](docs/GUIDE.md#the-version-of-blood) says how to choose another one.

`doctor` checks your tools and says what is missing. `new` writes the app and installs its packages. Then scan the QR code with Expo Go, or press `i` or `a` for a simulator. The app is `src/main.blood`.

To build your own copy of the app instead of using Expo Go, you also need Xcode or Android Studio: `npx expo run:ios` or `npx expo run:android`.

### On Windows

It works in PowerShell on 64-bit Windows 11, for the browser and for Android. iOS builds need a Mac. You need:

- Blood 0.0.23, from [its installer for Windows](https://github.com/anomalyco/blood/blob/v0.0.23/docs/windows-bootstrap.md#install-it). There, Blood doesn't download another version by itself.
- The NDK from Android Studio. Its clang compiles the app for the browser and for Android.
- For `npx blood-native test`: [LLVM](https://github.com/llvm/llvm-project/releases), and the Visual Studio Build Tools with the C++ desktop workload and a Windows SDK. The clang of LLVM-MinGW can't link the tests. If you have both, put `C:\Program Files\LLVM\bin` first in `PATH`.
- For `npx expo run:android`: a JDK. The build can fail because Windows limits a path to 260 characters. [Expo's guide](https://docs.expo.dev/troubleshooting/windows-long-paths/) says how to fix it.

[Guide](docs/GUIDE.md) · [For coding agents](template/AGENTS.md) · [Architecture](docs/ARCHITECTURE.md)

## An app

```blood
namespace app

@derive(Eq, std.Json)
pub struct State { taps: u64 = 0 }

@derive(Eq)
pub enum Msg { Tap }

const BUTTON: native.Style = native.Style {
    padding: 16.0, radius: 14.0, press_scale: 0.97
    background: native.rgb(0xC4122F), color: native.WHITE
}

pub fn on(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {
    match move msg {
        .Tap => {
            s.taps += 1
            cmds.haptic(.Success)
        }
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    let size = v.spring("size", 90.0 + s.taps.to_f32() * 10.0, native.BOUNCY)
    v.col("page", native.Style { flex: 1.0, justify: .Center, padding: 24.0, gap: 16.0 }) { v =>
        v.text("count", "${s.taps}", native.Style { font_size: size, weight: .Bold })
        v.text("label", "taps", native.Style { font_size: 20.0 })
        v.button("tap", "Tap me", .Tap, BUTTON)
    }
}
```

`State` is what the app remembers, `Msg` is what can happen, `on` changes the state and `draw` describes the screen. There are no hooks, no JSX and no JavaScript to write. Text without a color is black, or white in dark mode.

Its test runs on your computer, without a phone:

```blood
test "a tap counts" {
    let t = native.Test.open<State, Msg>(State {}, draw, on)
    t.tap("page/tap")
    assert t.text("page/count") == "1"
    assert t.called("haptics", "play") == "[\"success\"]"
}
```

## Debug a screen

[Record interactions automatically](docs/RECORDER.md) with one call in your draw function. Try the [tap meter](examples/automatic) to copy and replay a trace.

[Run the replay playground](docs/REPLAY.md) to reproduce a stale reply, step back through the interaction and turn seven taps into a five-step failing Blood test. You can also inspect a saved trace from an MCP client.

- [Inspect renders and recover state after an edit](docs/DEVTOOLS.md)
- [Generate typed bindings for Expo modules](docs/MODULES.md)
- [Tune variable-height feeds and interrupt springs](docs/LISTS_AND_MOTION.md)

## Hot reload

<p align="center">
  <img src="docs/assets/hot-reload.gif" width="880" alt="A title and a color are changed in the code. The phone follows after each save and the count stays at 3.">
</p>

Save a `.blood` file and the phone follows, with its state kept. In Expo Go on an Android emulator that took 0.9 to 1.5 seconds from the save to the screen. If the code doesn't compile, the phone shows the file, the line and the message until it does.

## What you get

- **Native views.** Text, images, scroll views, long lists with rows of any height, fields, switches, pull to refresh and spinners. A step sends only what changed.
- **Native screens.** Stacks, headers, modals and sheets with the system's own back gesture. A screen is open because you draw it.
- **Native tabs.** The phone's own tab bar, with icons and badges. A tab is open because your state says so.
- **Layout and style as values.** Flexbox, gradients, shadows and dark mode. A misspelled style is a compile error.
- **Requests and timers that clean up.** They live as long as you draw them. A row that scrolls away stops its request.
- **Expo modules by name.** `v.call("power", "ExpoBattery", "getBatteryLevelAsync", "[]")`, without glue code. `v.call` asks once, `v.listen` hears every event.
- **Maps, video and web pages.** `v.native` draws the native view of another library by its name, with its props and events.
- **Links and leaving.** Your app gets the link that opened it, and hears when it goes away and comes back.
- **Motion in Blood.** Springs run in your compiled code, frame by frame, and follow "Reduce motion". A dragged view stays under the finger and leaves with its speed.
- **Tests without a phone.** Tap, type, answer a request, let time pass, and read the screen.
- **A browser preview.** `npm run web` opens the same app in a browser.

| Your question | Answer |
| --- | --- |
| Do I need to know React Native? | No. Its layout documentation helps, because the style names are nearly the same. |
| Can I use React components? | No. React never runs. Expo's native modules work. |
| Which apps should I read first? | [`counter`](examples/counter) is 34 lines and [`news`](examples/news) is 160. [`tour`](examples/tour) shows one feature per page in 626, and [`pint`](examples/pint) is a whole app in 501. |
| Can my coding agent write this? | Every new app has an [`AGENTS.md`](template/AGENTS.md) that explains Blood and this library. |
| Do I need a Mac? | For iOS builds, yes. |

## Where it runs

What was tried so far, on one Mac:

| | iOS | Android |
| --- | --- | --- |
| Expo Go | Simulator, iOS 27.2: a new app, Tour, Pint, hot reload | Emulator, Android 16: a new app, Tour, Pint, hot reload |
| Release build | Simulator, iOS 27.2: Tour, Pint and News as machine code | Emulator, Android 16: Tour, Pint, News and Counter as machine code |
| A real phone | Not tried yet | Not tried yet |

On Windows 11, a new app was tried in Expo Go on an emulator with Android 17, with hot reload.

In the Android release build of Pint, the compiled app with its logic, view tree, diff and springs is a library of 384 KB. The rest of the 30 MB is React Native, Expo and the JavaScript copy.

## Speed

<p align="center">
  <img src="docs/assets/benchmark.png" width="880" alt="Type one letter in a search of 50,000 names: 7 ms in Blood Native, 94 ms in React Native. Select a row: 2.1 and 16.7 ms. Swap two rows: 4.1 and 21.7 ms. Change every 10th row: 6.0 and 19.4 ms. Redraw 3,480 cells: 59 and 26 fps.">
</p>

Both draw through the same native renderer. The difference is the code before it: in a release build yours is machine code, and React Native's runs in a JavaScript engine.

| | Blood Native | React Native, `memo` | React Native, tuned by hand |
| --- | --- | --- | --- |
| Type a letter in a search of 50,000 names | **7.2 ms** | 93.7 ms | |
| 10,000 rows: select one | **2.1 ms** | 16.7 ms | 4.2 ms |
| Swap two | **4.1 ms** | 21.7 ms | 6.7 ms |
| Change every 10th | **6.0 ms** | 19.4 ms | 9.0 ms |
| Remove one | 16.8 ms | 31.1 ms | **10.4 ms** |
| Create the list | 28.5 ms | **28.1 ms** | 33.5 ms |
| Clear it | 6.1 ms | **3.8 ms** | 7.3 ms |
| 3,480 cells change in every frame | **59 fps** | 26 fps | 29 fps |

The time goes from an update until the new views are laid out. The numbers are the middle of 5 runs of a release build with React Native 0.88.2, on an iPhone 18 Pro simulator on an M4 Mac. [All results, and how to run them yourself](examples/bench)

While you develop, your code runs as JavaScript, and an update takes two to three and a half times as long as in React Native with `memo`. [`examples/speed`](examples/speed) compares that. A real phone, the start of the app and memory have not been measured.

## How it works

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/how-it-works-dark.svg">
    <img src="docs/assets/how-it-works-light.svg" width="880" alt="Your Blood code is compiled to JavaScript for Expo Go and hot reload, to machine code for iOS and Android builds, and to WebAssembly for a browser preview. The first two draw native views through Fabric.">
  </picture>
</p>

Blood compares two versions of your screen and sends a short list of operations. A small host passes them to Fabric.

Expo Go can't load your machine code, and its JavaScript engine has no WebAssembly. So in development your code becomes JavaScript. A release build uses the machine code. [The whole story](docs/ARCHITECTURE.md)

<details>
<summary>Commands</summary>

In an app:

| Command | What it does |
| --- | --- |
| `npm start` | Expo's development server, for Expo Go or your own build |
| `npm test` | The app's tests |
| `npm run web` | The app in a browser, reloads when you save |
| `npm run doctor` | Checks what your computer needs |
| `npx expo run:ios`, `npx expo run:android` | Builds and opens your own app |
| `npx blood-native export <folder>` | Writes the browser version to a folder |

In this repository, `npm test` runs all tests and `npm run check` checks the types. [Contributing](CONTRIBUTING.md) has the rest.

</details>

## Limits

- **It is an early alpha,** made on 24 December 2026. Names can change. Blood itself is pre-alpha and says so.
- **It was tried on a simulator and an emulator,** not on a real phone yet.
- **Compiled code on Android needs a 64-bit ARM phone.** Others run the slower JavaScript copy. Android 9 and iOS 17 are the oldest versions.
- **A drag doesn't work inside something that scrolls.** The scroll view takes the finger after a few points.
- **Updates over the air** were tried by swapping the bundle by hand, not with EAS Update.

## Security and privacy

No account and no telemetry. Your code and your app's data stay on your computer and your phone. Expo's own tools send usage data unless you set `EXPO_NO_TELEMETRY=1`.

Don't build something that has to be safe on this yet: [what to know first, and how to report a problem](SECURITY.md).

## Contributing

[CONTRIBUTING.md](CONTRIBUTING.md) has the setup and the tests. Please read the [code of conduct](CODE_OF_CONDUCT.md).

## Sponsors

<p align="center">
  Made in Türkiye 🇹🇷 by <a href="https://github.com/erkamyaman">erKam Yaman</a><br>
  X: <a href="https://x.com/erkamyaman_ng">@erkamyaman_ng</a><br>
  Blood Native is free and open source. If it helps your work, sponsoring keeps it going.
</p>

<p align="center"><sub>Your safety comes first: sponsors get a logo and a link here, and a shout-out on social media. No paid recommendations and no setup guides for third-party AI API resellers, so nothing here steers your code, keys or data somewhere you didn't choose.</sub></p>

<p align="center"><sub><b>There is no Blood Native coin or token.</b> Anyone offering or selling one is not affiliated with this project or with me, so don't trust anything shady or dodgy that uses these names.</sub></p>

<p align="center">
  <a href="https://coderabbit.link/er-kam">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sponsors/coderabbit-dark.svg">
      <img src="docs/assets/sponsors/coderabbit-light.svg" width="800" alt="Company sponsor: CodeRabbit">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://www.hydralabs.ai/pricing" rel="sponsored">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sponsors/hydralabs-dark.svg">
      <img src="docs/assets/sponsors/hydralabs-light.svg" width="800" alt="Company sponsor: HydraLabs">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://www.atakdomain.com/">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sponsors/atak-domain-dark.svg">
      <img src="docs/assets/sponsors/atak-domain-light.svg" width="800" alt="Domain sponsor: Atak Domain">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/sponsors/erkamyaman">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="docs/assets/sponsors/sponsors-dark.svg">
      <img src="docs/assets/sponsors/sponsors-light.svg" width="800" alt="Sponsors: Santosh Yadav, Hakan Soytürk, Ali Yilmaz, Ashley Hunter, Fatih Uzuntaş, bugrcvi, starwish.ing, omerrgoren">
    </picture>
  </a>
</p>

<p align="center">
  <a href="https://github.com/sponsors/erkamyaman"><img src="assets/badges/sponsor.svg" alt="Become a sponsor"></a>
  <a href="https://buymeacoffee.com/erkamyaman"><img src="assets/badges/coffee.svg" alt="Buy me a coffee"></a>
</p>

<p align="center">Sponsoring as a company, or anything else? <a href="mailto:hello@rustanything.ai">hello@rustanything.ai</a></p>

## License

[MIT](LICENSE)

Blood Native is an independent project. It is not affiliated with, made or endorsed by Anomaly, who make Blood, or by Expo, Meta or the authors of ng-native.

The logo and the pictures are set in [Anton](https://github.com/googlefonts/AntonFont), the font of Blood's own wordmark, and [OpenMono](https://github.com/anomalyco/openmono), Anomaly's font for code. Both are under the SIL Open Font License.
