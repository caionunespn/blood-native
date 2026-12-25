# Turn a stale reply into a test

The [replay playground](../examples/replay) models a news screen. Request B finishes before A. An old handler lets yesterday's story replace today's. Both replies are buttons, so you control the order without a network connection.

## Reproduce it

From the repository root with Blood installed, run these commands.

```sh
npm ci
node packages/blood-native/bin/blood-native.mjs web --project examples/replay
```

Choose **Load failing sequence**. Back shows the newer headline. Next replays the stale reply. A new action after Back replaces the future. Copy trace puts the current prefix on the clipboard. Reset and try Start A, Refresh B, Return B, Return A with the default handler. The headline stays on Today.

The example records up to 32 logical actions. It reconstructs the screen from its initial state on each draw. It cannot capture arbitrary phone input, live network responses or native handles. The [feed model](../examples/replay/src/feed.blood) runs unchanged in a standalone desktop Blood test. The UI tests cover three simulated platform settings and all 64 three-step combinations of starring, duplicate or late replies and backgrounding.

## Keep a failing test

In a second shell, run the checked-in trace or substitute the JSON you copied.

```sh
node packages/blood-native/bin/blood-native.mjs replay examples/replay/late.json \
  --project examples/replay --minimize --out examples/replay/src/late_tests.blood
node packages/blood-native/bin/blood-native.mjs test --project examples/replay -k 'recorded mobile regression'
```

Both commands should fail. The first drops two star taps, preserves the observed mismatch and writes a five-action test. In the example's feed.blood, remove ` || f.broken` from the late reply guard and rerun the exported test. To keep the intentionally broken demo available, try the fix in a disposable checkout. The demo's rewind test expects the old behavior.

The CLI prints JSON. A passing assertion exits 0. A reproduced failure exits 1. An absent view or unmet prerequisite exits 2 and produces no test file. Command errors write to stderr and exit 1. Output files must be new. Reduction tries removing chunks, then single actions, up to 128 probes. Check `limited` in the result. This search does not guarantee the globally shortest sequence.

Each exported test name ends in an ID based on the steps, platform and assertions. Use the full name with `-k` to select one recording. Export each distinct trace once. Replaying the same trace generates the same name.

## Check different reply orders

Does the latest request win regardless of when the replies arrive? Start with a passing trace. The first three taps enable the old handler and start both requests. The last two return A before B.

```sh
cat > order.json <<'EOF'
{"version":1,"steps":[["tap","lab/bug"],["tap","lab/start"],["tap","lab/refresh"],["tap","lab/late"],["tap","lab/latest"]],"require":["lab/status","Complete"],"expect":["lab/title","Today"]}
EOF
node packages/blood-native/bin/blood-native.mjs replay order.json \
  --project examples/replay --prefix 3 --explore 2 --seed 7
```

The original order passes. Swapping the last two replies fails. The command automatically reduces the first failure and returns its trace and test. Add `--out` to save that test.

`--explore` sets a budget of 1 to 64 distinct orders including the original. The search alternates random pair swaps with shuffles of the suffix. Use the same unsigned 32-bit seed (default 1) to repeat a search. The prefix defaults to zero and only fixes setup during exploration. Reduction may remove unnecessary setup. Sampling may stop early and cannot prove every order works.

Read `exploration` for the seed, prefix, budget, orders tried, passes and invalid orders. Invalid orders count toward the budget. If an order times out or exceeds the compiler output limit, exploration stops with status `error`, exit 2, the affected trace and the counts so far. It writes no test file. If none fail, replay returns a passing order if one exists and exits 2 if all are invalid. Use `require` to rule out incomplete runs that reach the wrong headline for an unrelated reason.

## Write a trace

```json
{"version":1,"platform":"Android","steps":[["tap","lab/start"]],"expect":["lab/status","Started A"]}
```

Use a trusted project with a self-contained src directory, State, Msg, draw and on. Replay copies Blood sources into a temporary workspace and runs the local compiler. The default platform is Ios. Android and Web are also available. A UTF-8 trace holds up to 64 actions and must fit in 32 KiB. Give tap, press, release, cancel, pull, swipe_back and open_tab a stable view path. Give wait an integer from 0 through 5000 milliseconds. Use back, leave, come_back and settle alone. An optional `require` pair checks a path and its text before the final `expect` pair. The demo requires both replies to complete so a missing reply cannot masquerade as the bug.

## Inspect from an agent

Configure a local stdio MCP client with node as the command and absolute paths for the CLI, trace and project. For example, launch this process from the checkout.

```sh
node packages/blood-native/bin/blood-native.mjs replay examples/replay/late.json --project examples/replay --mcp
```

Call `inspect_trace` to see the actions or `replay_trace` to get the result and generated test. Both take an empty object. The client cannot select paths or export tests through these tools. Anyone with access to the client can see the trace, expected and actual text and generated test. Use synthetic data and review it before sharing.
