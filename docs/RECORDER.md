# Record a sequence of actions

Use `native.Recorder` in a test screen when the order of events matters. The [replay app](../examples/replay/src/main.blood) lets you deliver two replies in either order and copy the steps that showed the wrong story.

## Choose the actions

Add a recorder to your app's State. It starts empty. Your message handler decides which actions to keep. No event listener runs in the background.

```blood
let log = native.Recorder { limit: 32 }
assert log.record(.Tap("news/refresh"))
assert log.record(.Wait(250))
log.rewind()
assert log.record(.Tap("news/retry"))
```

Here the retry replaces the wait. `rewind()` and `next()` stop at either end. A rejected action returns false and keeps the future intact. The default and maximum length is 64. When full, rewind or replace the recorder with a fresh one. Keep `steps`, `cursor` and `limit` read-only after construction.

Rebuild the screen from its initial state by applying `log.steps[i]` for `i` in `0..log.cursor`. Record synthetic replies as buttons in the test screen. Rewinding the log cannot undo a request, a purchase or a device command. Keep those effects out of the replay function.

Use Tap, Press, Release, Cancel, Pull, SwipeBack or OpenTab with a stable view path. Use Wait with 0 through 5000 milliseconds. Back, Leave, ComeBack and Settle take no arguments.

## Export the current prefix

```blood
let goal = native.TraceGoal {
    path: "news/title"
    text: "Today"
    require_path: "news/status"
    require_text: "Complete"
    platform: .Android
}
let trace = log.trace(goal)
if !trace.is_empty() { cmds.copy_text(trace) }
```

Call this from a message handler after a deliberate copy action. Paste the result into a file and [run the replay CLI](REPLAY.md). The optional prerequisite keeps incomplete requests out of a reduction. The default target is Ios, which omits the platform field. The replay app passes `v.env.platform` with its copy message so Android and Web traces target the same platform on replay.

Invalid goals or a malformed active prefix return an empty string. Paths accept 1 through 160 ASCII letters, digits, dots, slashes, underscores or hyphens. Assertion text allows up to 240 UTF-8 bytes. It excludes ASCII controls below 32, dollar signs and Unicode line and paragraph separators.

Paths and assertions are visible in the trace. Use fixed labels and synthetic data. Never put credentials, names, user input or identifying paths into the recorder. A JSON state snapshot can also include the rewound steps. Clear the recorder before saving or sharing such a snapshot.
