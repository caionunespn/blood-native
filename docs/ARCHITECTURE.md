# Architecture

React Native's renderer is not tied to React. Fabric offers a small API on `global.nativeFabricUIManager`: create a node, clone it with other props or children, commit a tree. React's reconciler is one client of that API. [ng-native](https://github.com/coralogix/ng-native) showed that Angular can be another. Here the client is a Blood program. `react-native` and `expo` stay normal, unmodified dependencies.

```
your app          State, Msg, on, draw                      src/*.blood
      ↓  views, commands
native            tree, diff, presses, springs, timers      blood/native
      ↓  a list of operations, 32-bit words
host              decodes them, calls Fabric                packages/blood-native/src
      ↓  global.nativeFabricUIManager
Fabric, Yoga, iOS and Android views
```

## One step

Everything that happens reaches Blood through one function, `bn_step(input) -> output`. Both sides are lists of 32-bit words.

1. The phone reports something: a touch, a scroll, typed text, a timer, an answer from a module. The host writes it into the input with the time and the time zone.
2. Blood finds the view it belongs to and the message that view declared, and calls `on`. Commands from `on` are kept for step 5.
3. If anything changed, Blood calls `draw`, which fills a new tree of views.
4. The new tree is compared with the last one. Views match by path and native type. The result is a list of creates, clones and drops, children before parents, with one commit at the end. No change means no commit.
5. The operations, the commands and the changes to timers and requests go out. The host runs them in order.

The host keeps an array of Fabric nodes by number and knows nothing about the app. It has no diff and no layout of its own.

### Text and answers

A tap sends a message that was already made while drawing. A typed text can't be made ahead, so `v.field` takes a closure. When text arrives, `draw` runs once more in a mode where it only looks for that field and calls its closure. Branches that don't lead to the field are skipped. Answers from `v.fetch` and `v.call`, the events of `v.listen` and the links of `v.on_link` work the same way. This is why `draw` must only read.

### Fields and switches

Native text fields own their text. Blood counts the field's edits, as React Native does, and sends its own text only when the state holds something else than what was typed. Switches and pull to refresh are set back the same way when `on` refuses a change.

## Three engines, one host

The same Blood sources are compiled in three ways, and all of them speak the words above.

| Engine | Made by | Used for |
| --- | --- | --- |
| JavaScript | `blood build` to WebAssembly, then `wasm2js` | Expo Go, development, hot reload, and updates sent over the air |
| Native | `blood build` to a static library (iOS) or a shared library (Android) | Release builds |
| WebAssembly | `blood build`, with a small DOM renderer as the host | `blood-native web`, the browser preview |

**Why JavaScript at all.** Hermes doesn't run WebAssembly, and Expo Go can't load your machine code. `wasm2js` turns the module into plain JavaScript, which runs in both. It is slower, and fine for writing an app.

**Which one runs.** The bundle and the native library both carry a hash of the Blood sources. In a release build the native library runs if the two hashes are equal. After an update over the air they are not, and the JavaScript copy in the bundle runs. `"engine"` in `package.json` can leave one of them out.

## Building

- `metro.js` wraps the Metro config. It compiles `src/` when a `.blood` file is saved and writes `.blood-native/app.js`. Metro sees one changed module and sends it to the phone.
- **React's event handler.** React registers its Fabric event handler once while it loads. `metro.js` lists `src/react-events-preload.ts` in `getModulesRunBeforeMainModule`, so the preload catches that registration before React starts, whether React or Blood Native loads first.
- `app.plugin.js` is the Expo config plugin. It raises the minimum versions to iOS 17 and Android 9, because Blood's libraries need them. With `"engine": "native"` it also limits an Android build to `arm64-v8a`, the one processor the library is built for, because there is no JavaScript copy for the others.
- On iOS a CocoaPods script phase builds the static library before the app is compiled. On Android a Gradle task does the same before the native libraries are merged.
- `.blood-native/` in an app holds a copy of the library's Blood sources and a small generated package, `bn_host`, which exports the C functions. `workspace.blood` ties them to `src/`, so `blood check` and editors work.

**Hot reload.** The new module calls `run` again. The host asks the old engine for its state as JSON, starts the new engine, gives it the state and draws. The root view, the screen edges and the keyboard state are kept, so nothing blinks. If the state no longer fits, the app starts fresh. If the code doesn't compile, the phone shows the compiler's message until it does.

## What iOS and Android need

The app says the same thing for both. These differences are handled in Blood, so the tests see them.

- **The bar's color.** Without a color, iOS draws its own opaque bar. So the bar always gets the color of the page. When the page slides under it on iOS 26 and later, it is clear, and the system makes it glass.
- **The top of a page.** iOS pushes a page down below its bar and then calls that place minus the bar's height, not zero. The bar reports its height, and Blood adds it to every `scroll_to`.
- **After the keyboard.** When the keyboard goes away, React Native moves an iOS page to zero, which is under the bar. `scrollToOverflowEnabled` stops that while the page is at its top. Blood looks again a moment after a field loses the keyboard, and brings the page back if it was left past its end.
- **The bottom of a page.** iOS adds the home indicator's height to a page by itself. The library takes `v.env.bottom` off the page's own bottom padding there, so it isn't counted twice.
- **The tab bar.** The phone opens a tapped tab first and tells the app after. It counts these changes and ignores a request that names an older count. So Blood keeps the count, and every tap ends in a request: for the new tab, or for the old one if the state refuses. The bar's height differs by phone, iOS version and rotation. So on iOS an empty view in the open tab measures it, and the page is drawn again if the guess was wrong. Android's bar can't gain or lose a tab once it is shown, so there it is made new. The library keeps Android's bar behind the keyboard unless you ask, but in Expo Go it moves up anyway. Blood asks for it, so that every build does the same and the page ends above the keyboard.
- **The status bar.** On Android every screen says if its icons are light or dark, because each new screen sets them again. On iOS a screen may do that only if `Info.plist` allows it. Expo Go's doesn't, and shows an error. So there the host sets the icons for the whole app.
- **Rows of different heights.** `v.feed` measures new rows right after the commit and corrects their places before the phone shows them. When a row above the screen gets its height, everything below it moves. On iOS `maintainVisibleContentPosition` moves the offset by the same amount, also while the page glides. Android has the prop too, but there every correction starts the glide again, and a fling runs several times as far. So on Android the space above the rows takes the difference, and the prop is only set near the top, where that space would run out. It works from the commit after the one that sets it. To know that the phone has it, the page is one point wider for as long as it is set, and Blood waits for a scroll event with that width. While a feed rests at its top, the prop is off on both, so that the rows move down when the padding above them grows.
- **Far jumps.** An animated scroll over thousands of rows passes places where no rows exist. So a far jump is two commands: one goes to a screen before the target at once, the other animates the rest. iOS runs commands after it has mounted the new views, Android before. So the rows at the old place and those at the target are both in the tree until the jump has landed. If the rows at the target come in the same step as the jump, the page on an Android phone is still too short for it, and Blood sends the two commands one frame later.
- **Screen readers.** VoiceOver skips a text whose paragraph isn't marked `accessible`. React Native's `Text` does that in JavaScript, so here Blood does.
- **Views of other libraries.** Before the host creates one, it asks Expo or React Native if the app has it. A name that is not there fills the screen with an error in development and ends a released Android app, so the host creates an empty view instead and sends `onMissing`. Fabric knows an Expo view as `ViewManagerAdapter_` and its module, and Expo Go on iOS adds the number of the running app. Without that number the check still says yes and Expo Go ends, so the host builds that name itself and refuses one that is written by hand.
- **Events of other libraries.** Fabric calls the event of `onPress` `topPress` on both systems, whatever the library calls it inside. A view made for the old architecture sends it only if the prop `onPress` is `true`, so `on_event` sets that too.
- **`cmds.animate()` and screens.** React Native's layout animation also fades out whatever leaves the tree, and holds it back until it is gone. A sheet that closes in that step would turn blank first and slide away after. So the step tells the host if a screen comes or goes, and the host leaves that part of the animation out.
- **Leaving the app.** iOS says `inactive` while something lies over the app, such as Control Center, and `background` when the app is out of sight. That includes the notification center, once it covers the screen. Android has no `inactive`. It says `background` as soon as another activity is in front, such as the share sheet, and nothing for the notifications. Blood counts only `background`, and remembers that the app is away. So it subscribes the first time a view asks and stays subscribed.
- **Saving on the way out.** In the background a `setTimeout` stands still on Android, and iOS may stop the whole app. So the host writes a waiting save when the app changes its state, and a save that comes in the background at once. `write` of `expo-file-system` is asynchronous and would be too late, so the host uses `writeSync`.
- **Links in Expo Go.** Expo Go is opened by a link itself, `exp://host:port`, and the app's part comes after `/--/`. Blood hands over that part in the form a real build has, and nothing when there is none.

## Speed

A step has three costs: Blood's own work, the host's calls, and Fabric with its layout. In a release build with 500 rows, Blood's part is about 0.4 ms. The rest is Fabric, and React Native pays that too. So the difference to React Native is React's own work: running components and comparing elements.

After a change in one of 500 rows, most of the time goes to Fabric, which clones the other 499 and usually lays them out again. `v.list` and `v.feed` avoid that, because only the rows on screen exist.

The JavaScript copy does the same work about 60 times slower. That is why it is only for development and for updates over the air.

`examples/speed` and `examples/bench` compare the two.

## Rules

Breaking one of these breaks the design.

- **React never renders.** The app registers itself with `AppRegistry.registerRunnable`. React components can't be used. Native modules and native views of other libraries can. `v.native` takes the name and the props from the app, so a library needs no code here.
- **At most one commit per step, and none without a change.** A scroll reports many times per second and most of those reports change nothing.
- **`draw` only reads.** It runs more often than the screen changes.
- **The host decides nothing.** A new behaviour goes into Blood, where all three engines and the tests get it.
- **The words are a contract.** `blood/native/wire.blood` and `src/host.ts` list the same operations with the same numbers. `testing.blood` reads them too.
- **View and prop names are React Native's.** They live in `names.blood`, which `npm run names` writes from one list in `scripts/names.mts`.
- **Versions follow the Expo SDK.** `npx expo install --check` is the authority.
- **What Node runs inside an app is JavaScript:** `bin`, `tools`, `metro.js` and `app.plugin.js`. Node refuses TypeScript in `node_modules`, and nothing here would show it, because in this repository the package is a link. Tests and scripts are never shipped, so they are TypeScript.
- **An event handle must be held.** Fabric keeps a view's handle weakly. The host holds one per node, or taps stop after a garbage collection.

## What Blood means here

- A trap in a native library doesn't throw. The function returns zero and `blood_last_trap_msg()` has the reason. The host turns that into an error. In development it is shown on the phone, in release it is logged and the last screen stays.
- Blood is young and changes without notice. Pin the version you ship with.
