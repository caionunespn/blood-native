# Blood Native

Write iOS and Android apps in [Blood](https://blood-lang.org), the new compiled language by [Anomaly](https://github.com/anomalyco/blood). You get real native views, built and run with [Expo](https://docs.expo.dev).

[Coralogix’s ng-native](https://github.com/coralogix/ng-native) showed how Angular could render native views through React Native’s Fabric renderer. That example inspired Blood Native’s approach to rendering.

Blood Native is an independent project and is not affiliated with Anomaly, Expo, Coralogix or Meta.

This is an early alpha. Names can change, and Blood itself is pre-alpha.

## Start

You need [Node](https://nodejs.org) 22.13 or newer, [Blood](https://blood-lang.org) 0.0.23, and a clang that can write WebAssembly (`brew install llvm lld`, or the NDK from Android Studio).

```sh
npx blood-native doctor
npx blood-native new my-app
cd my-app
npx expo start
```

If you have another version of Blood, it downloads 0.0.23 the first time you build an app.

`doctor` checks your tools and says what is missing. `new` writes the app and installs its packages. Then scan the QR code with Expo Go, or press `i` or `a` for a simulator. The app is `src/main.blood`, and it reloads when you save.

To build your own copy of the app instead of using Expo Go, you also need Xcode or Android Studio: `npx expo run:ios` or `npx expo run:android`.

On Windows, install Blood 0.0.23 yourself, because it isn't downloaded there. [Some other things are different too](https://github.com/erkamyaman/blood-native#on-windows).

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

`State` is what the app remembers, `Msg` is what can happen, `on` changes the state and `draw` describes the screen.

Its test runs on your computer, without a phone, with `npx blood-native test`:

```blood
test "a tap counts" {
    let t = native.Test.open<State, Msg>(State {}, draw, on)
    t.tap("page/tap")
    assert t.text("page/count") == "1"
    assert t.called("haptics", "play") == "[\"success\"]"
}
```

A new app comes with an `AGENTS.md` that explains all of this to a coding agent.

## How it runs

| | Your Blood code is |
| --- | --- |
| Expo Go, development and hot reload | JavaScript |
| Release builds for iOS and Android | machine code |
| `npx blood-native web`, the browser preview | WebAssembly |

In a release build, the new screen is there up to 13 times faster than in React Native with `memo`:

| | Blood Native | React Native |
| --- | --- | --- |
| Type a letter in a search of 50,000 names | **7.2 ms** | 93.7 ms |
| Select a row in a list of 10,000 | **2.1 ms** | 16.7 ms |
| Swap two rows | **4.1 ms** | 21.7 ms |
| Create the list | 28.5 ms | **28.1 ms** |
| Clear it | 6.1 ms | **3.8 ms** |

The numbers are the middle of 5 runs on an iPhone simulator. [All results, and how to run them yourself](https://github.com/erkamyaman/blood-native/tree/main/examples/bench). While you develop, your code runs as JavaScript, and that is slower than React Native.

## Limits

- It was tried on the iOS simulator and the Android emulator, not on a real phone yet.
- Compiled code on Android needs a 64-bit ARM phone. Others run the slower JavaScript copy. Android 9 and iOS 17 are the oldest versions.
- A drag doesn't work inside something that scrolls.

## License

MIT. Blood Native is not affiliated with, made or endorsed by Anomaly, who make Blood, or by Expo, Meta or the authors of ng-native.

### No crypto token

Blood Native has no coin or token and never will. A token using its name or mine is not ours. Please don't buy it.
