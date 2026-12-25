# Typed Expo modules

Turn the methods and events your app uses into Blood functions. The compiler checks argument order, message constructors and result handling. The host keeps its existing [module contract](GUIDE.md#expo-modules). No extra JavaScript runs in the app.

## Try the battery example

Start in a checkout with dependencies installed. Use a fresh folder for the generated app. These commands replace its sample screen.

```sh
cli=packages/blood-native/bin/blood-native.mjs
node "$cli" new ../power --no-install
mv ../power/src/main_tests.blood ../power/starter-tests.txt
cp docs/modules/main.blood ../power/src/main.blood
node "$cli" module docs/modules/battery.json > ../power/src/battery.blood
node "$cli" test --project ../power
```

The [sample screen](modules/main.blood) tests the initial reading, a newer event arriving before an old answer, an unavailable module, a failed read and a malformed result. Tests use a fake screen and simulated replies. To try it on a phone, run these commands in the new app.

```sh
npm install
npx expo install expo-battery
npx expo start
```

A device that reports a negative battery level shows **Unknown**. If a module isn't included in Expo Go, make a development build with the module installed.

## Write a contract

[The sample](modules/battery.json) uses the native module name from [ExpoBattery](https://github.com/expo/expo/blob/main/packages/expo-battery/src/ExpoBattery.ts) and the event name from [Expo’s battery library](https://github.com/expo/expo/blob/main/packages/expo-battery/src/Battery.ts). Check these names against your installed version. The command reads JSON locally. It does not inspect installed packages or add native permissions.

Each binding has a Blood name in `as`, one native `method` or `event`, an optional array of positional `args` types and a `returns` type. Use `namespace` at the top level if your app uses a namespace other than `app`. Choose names unique across your app.

```json
{
  "module": "ExpoBattery",
  "bindings": [
    { "method": "getBatteryLevelAsync", "as": "battery_level", "returns": "f64" },
    { "event": "Expo.batteryLevelDidChange", "as": "battery_changes", "returns": "BatteryReading" }
  ]
}
```

Run `npx blood-native module battery.json > src/battery.blood` after changing the contract. Give the output its own file. Shell redirection truncates an existing file even if generation fails.

Declare the record in your app. Blood derives the JSON codec at compile time. Match field names to the native payload.

```blood
@derive(Eq, std.Json)
pub struct BatteryReading { pub batteryLevel: f64 }
```

Inside `draw`, pass the view, a stable task key, any positional arguments and a closure that turns the result into a message.

```blood
battery_level(mut v, "power") { move result => .Power(move result) }
battery_changes(mut v, "changes") { move result => .Changed(move result) }
```

The generated `BatteryLevelResult` and `BatteryChangesResult` each have four cases.

| Case | Meaning |
| --- | --- |
| `.Ok(value)` | A typed value. Check domain constraints such as the range of a battery reading in the app. |
| `.Missing` | The host reported status 404, for example when the module is absent. |
| `.Failed(reason)` | The host reported another failure. Avoid displaying sensitive details. |
| `.Invalid` | An otherwise successful response could not be decoded. |

Supported types are `bool`, `i32`, `u32`, `f64`, `str` and named records deriving `Eq` and `std.Json`. Arguments use JSON encoding. The existing host sends strings as raw text and other values as JSON. A `str` return therefore accepts any successful body as text. Use a record when the distinction matters. Keep using `v.call` for other shapes and `cmds.call` for commands that need no answer.

Removing a task ignores its late answers and removes an event listener. A native promise already running may finish. Grant permissions through the module’s own API, and handle denial in the app.
