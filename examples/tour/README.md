# Blood Native Tour

From the repository root, run `npm ci` with the pinned Blood compiler on your PATH. Run `node packages/blood-native/bin/blood-native.mjs test --project examples/tour` for the app tests.

For a development preview, change to `examples/tour` and run `npm start -- --go --lan`. Use a compatible Expo Go installation on the same Wi-Fi network and follow [Expo’s device instructions](https://docs.expo.dev/get-started/start-developing/). The Video screen depends on a separate player and a remote clip.

Open **Pulse**. Slowly slide up over the drop to open the iris. Slide down to reverse. Tap the artwork or Morph to move one pose forward with a selection haptic. Back out and reopen to reset. Enable Reduce Motion for discrete poses. Try Cards for a throw gesture, Sheets for native inputs, and Lists for a jump to row 5,000.

The drop takes inspiration from [Blood’s interactive WebAssembly demo](https://blood-lang.org/). Pulse uses 24 native shapes and springs. [Its source](src/pulse.blood) shows how to drive them from a vertical scroll offset.
