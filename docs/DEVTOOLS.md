# Inspect a running app

In the browser preview, open the console and start recording.

```js
bloodNative.profile(120)
```

Tap a button or scroll a list, then inspect the completed steps.

```js
console.table(bloodNative.history().map(({ counts, ...step }) => ({ ...step, ...counts })))
console.log(bloodNative.stats)
bloodNative.profile(0)
```

On a phone, import the same functions from the host package. Call `profile()` before the interaction and inspect `history()` afterwards.

```js
import { profile, history, stats } from 'blood-native'

profile()
const inspect = () => ({ totals: stats(), steps: history() })
```

`stats()` reads cumulative totals on the first mounted surface. It returns `undefined` when that surface has no active host. Each history entry covers one completed engine step. Compare `engineMs` with `hostMs` to see where the time went. Inspect `counts` to distinguish node creation from updates, and `commits` to see how often the host submitted a root. These timings exclude subsequent display work and cannot measure frame rate.

History starts disabled. Each call to `profile` clears history and sets a limit for all surfaces. The default is 120 steps, the maximum is 1024, and zero stops recording. The newest steps replace the oldest. Readings are copies in chronological order. Recording keeps timings and counts only. It collects no text, event payloads, or app state. Reloading keeps the recording limit and starts a fresh history.

## Check a live reload

Tap **More** in the counter, edit its label and save. The number should survive if the updated app can decode the previous state. Check `bloodNative.stats.reload` on the web or `stats()?.reload` on the phone.

| Outcome | Meaning |
| --- | --- |
| `initial` | The app started without a previous state. |
| `restored` | The new app accepted the previous state. |
| `unavailable` | The previous app provided no snapshot. |
| `incompatible` | The new decoder rejected the snapshot and kept its initial state. |
| `save-failed` | Saving threw an error. The app started fresh. |
| `load-failed` | Restoring threw an error. The host discarded that engine and opened a fresh one. |

The reload mechanism keeps a separate snapshot in memory. This can contain sensitive application data. The generated adapter uses the app's JSON support for `State`. The decoder determines compatibility, so a change in meaning can still require a manual restart even if decoding succeeds. A compile error lets you fix the code and retry. A full page refresh or process restart discards the snapshot. Native handles and pending work do not migrate.
