# Blood Native Tour

From the repository root, run `npm ci` with the pinned Blood compiler on your PATH. Run `node packages/blood-native/bin/blood-native.mjs test --project examples/tour` for the app tests.

For a development preview, change to `examples/tour` and run `npm start -- --go --lan`. Use a compatible Expo Go installation on the same Wi-Fi network and follow [Expo’s device instructions](https://docs.expo.dev/get-started/start-developing/). The Video screen depends on a separate player and a remote clip.

The first screen plays the launch title with a short chime once. The wordmark stays in place while the drop from the closing shot repeats with a soft sound from the Liquid synth. Reduce Motion and builds without Expo Video use the still mark. Tap **Explore demos** to open the menu. A link such as `tour://liquid` opens its demo directly. Going back returns to the menu.

The numbered menu groups the demos under **Motion & gestures**, **Native controls** and **More demos**. Open **Controls** to type a name, choose a blood type, toggle its visibility on the badge and in shared text, and preview the system share sheet. Reset clears both fields. On iOS, the tour uses SwiftUI buttons and a menu picker through Expo UI. Other hosts fall back to Blood Native controls.

Open **Pulse**. Slowly slide up over the drop to open the iris. Slide down to reverse. Tap the artwork or Morph to move one pose forward with a selection haptic. Back out and reopen to reset. Enable Reduce Motion for discrete poses. Try Cards for a throw gesture, Sheets for native inputs, and Lists for a jump to row 5,000.

The drop takes inspiration from [Blood’s interactive WebAssembly demo](https://blood-lang.org/). Pulse uses 24 native shapes and springs. [Its source](src/pulse.blood) shows how to drive them from a vertical scroll offset.

## Camera

Open **Camera** at the end of the list on a real phone. Grant camera access to show a live rear-camera preview. Tap **Flip camera** to switch lenses. Going back or putting the app in the background removes the preview. Returning checks permission again. If permission was denied, tap **Open Settings**, allow camera access for Expo Go or your development build, then return to Camera.

The demo uses Expo Camera for preview only. It does not request microphone access, save photos or upload frames. Start iOS Screen Recording separately if you want to capture the tour.

## Liquid

Open Liquid, tap a blob to splash it, then hold and drag to pull the fluid. The canvas fills the available space in either orientation. The upstream demo pauses animation with Reduce Motion.

[Anomaly](https://github.com/anomalyco) wrote the [Blood fluid simulation](https://github.com/anomalyco/blood/blob/8b1bc3813c07cb491d86aebfea9687aebc744663/site/airlock/ink.blood) and the [WebGL2 renderer and input handlers](https://github.com/anomalyco/blood/blob/8b1bc3813c07cb491d86aebfea9687aebc744663/site/Finale.tsx) for [blood-lang.org](https://blood-lang.org/#wasm). Tour hosts that exhibit inside an Expo WebView using Blood Native's native view bridge. The simulation runs as WebAssembly. This screen requires WebView, WebGL2 and WebAssembly.

The [upstream MIT license](fluid/LICENSE) covers the unmodified Finale source snapshot in `fluid/Finale.tsx.txt` and [airlock.wasm](https://github.com/anomalyco/blood/blob/8b1bc3813c07cb491d86aebfea9687aebc744663/site/wasm-bin/airlock.wasm). Metro extracts the renderer, embeds the binary locally and replaces the website shell with a touch surface. Tapping plays the original drop sound using Anomaly’s [sound synthesizer](https://github.com/anomalyco/blood/blob/8b1bc3813c07cb491d86aebfea9687aebc744663/site/vendor/landing-base/public/wasm/blood_sfx.wasm) and [buffer code](https://github.com/anomalyco/blood/blob/8b1bc3813c07cb491d86aebfea9687aebc744663/site/vendor/landing-base/src/landing/bloodSfx.ts) under the same MIT license. Website music and alternate colors are disabled. There are no remote script calls.

Run `node fluid/check.cjs` to verify the binary and the splash and pull behavior. Restart Metro after changing the embed.
