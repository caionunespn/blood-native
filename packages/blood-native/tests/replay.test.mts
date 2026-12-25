import { findBlood } from '../tools/toolchain.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openProject, repository, syncProject } from '../tools/project.mjs'
import { explore, readTrace, regression, replay } from '../tools/replay.mjs'

const root = join(repository, 'examples/replay')
const file = join(root, 'late.json')
const trace = readTrace(file)
const cli = join(repository, 'packages/blood-native/bin/blood-native.mjs')

test('rejects unrecognized steps, source interpolation and ambiguous traces', () => {
  for (const invalid of [
    { version: 2 }, { steps: Array(65).fill(['back']) }, { steps: [['wait', -1]] },
    { steps: [['type', 'password']] }, { expect: ['lab/title', '${call()}'] },
    { require: ['a"b', ''] }, { platform: 'ios' }, { init: 'call()' },
  ]) assert.throws(() => regression({ ...trace, ...invalid }))
})

test('reduces a stale reply and reruns the same test against corrected code', t => {
  const folder = mkdtempSync(join(tmpdir(), 'bn-fix-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const out = join(folder, 'test.blood')
  const result = spawnSync(process.execPath, [cli, 'replay', file, '--project', root, '--minimize', '--out', out], { encoding: 'utf8' })
  assert.equal(result.status, 1, result.stderr)
  const reduced = JSON.parse(result.stdout)
  assert.equal(reduced.status, 'failed')
  assert.equal(reduced.trace.steps.length, 5)
  assert.equal(readFileSync(out, 'utf8'), reduced.test)
  assert.doesNotMatch(reduced.test, /lab\/star"/)
  cpSync(join(root, 'src'), join(folder, 'src'), { recursive: true })
  writeFileSync(join(folder, 'package.json'), '{}')
  const feed = join(folder, 'src/feed.blood')
  writeFileSync(feed, readFileSync(feed, 'utf8').replace(' || f.broken', ''))
  assert.equal(replay(folder, reduced.trace).status, 'passed')
  assert.equal(replay(folder, { ...trace, steps: [] }).status, 'invalid')
})

test('stdio MCP inspects and replays only the configured trace', () => {
  const input = [
    ['initialize', { protocolVersion: '2025-06-18' }], ['tools/list'],
    ['tools/call', { name: 'inspect_trace' }], ['tools/call', { name: 'replay_trace', arguments: { path: '..' } }],
    ['tools/call', { name: 'replay_trace' }],
  ].map(([method, params], id) => JSON.stringify({ jsonrpc: '2.0', id, method, params })).join('\n') + '\n'
  const result = spawnSync(process.execPath, [cli, 'replay', file, '--project', root, '--mcp'], { input, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  const messages = result.stdout.trim().split('\n').map(line => JSON.parse(line))
  assert.equal(messages[0].result.protocolVersion, '2025-06-18')
  assert.equal(messages[1].result.tools.length, 2)
  assert.deepEqual(JSON.parse(messages[2].result.content[0].text), trace)
  assert.equal(messages[3].error.code, -32602)
  assert.equal(JSON.parse(messages[4].result.content[0].text).status, 'failed')
})

test('entry detection ignores commented initializers and tracks compiler pins', t => {
  const folder = mkdtempSync(join(tmpdir(), 'bn-init-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  cpSync(join(root, 'src'), join(folder, 'src'), { recursive: true })
  writeFileSync(join(folder, 'package.json'), '{}')
  const project = openProject(folder)
  const path = join(folder, 'src/init.blood')
  writeFileSync(path, '// pub fn init() -> State')
  const first = syncProject(project)
  assert.equal(first.starts, false)
  writeFileSync(path, '@inline(always) pub fn init() -> State { State {} }')
  assert.equal(syncProject(project).starts, true)
  writeFileSync(path, '// pub fn init() -> State')
  project.options.blood = '1.2.3'
  assert.notEqual(syncProject(project).hash, first.hash)
  writeFileSync(path, 'pub fn init() -> State { State {} }')
  assert.equal(syncProject(project).starts, true)
})

test('the desktop Blood runner can reuse the feed without Expo or native', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'bn-domain-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  cpSync(join(root, 'src/feed.blood'), join(cwd, 'feed.blood'))
  writeFileSync(join(cwd, 'package.blood'), 'Package { name: "app" }\n')
  writeFileSync(join(cwd, 'feed_tests.blood'), `namespace app
test "late reply" {
    let f = Feed {}
    for key in ["start", "refresh", "latest", "late"] { f.apply(key) }
    assert f.title == "Today"
}
`)
  const result = spawnSync(findBlood(), ['test'], { cwd, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stdout + result.stderr)
})

test('limits trace input by bytes, including multibyte strings', t => {
  const dir = mkdtempSync(join(tmpdir(), 'bn-size-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const path = join(dir, 'trace.json')
  const json = JSON.stringify({ ...trace, expect: ['lab/title', 'Çağrı'] })
  const full = json.padEnd(json.length + 32768 - Buffer.byteLength(json))
  writeFileSync(path, full)
  assert.deepEqual(readTrace(path), JSON.parse(json))
  writeFileSync(path, full + ' ')
  assert.throws(() => readTrace(path), /32 KiB/)
})

test('distinct exports can be run together or selected by a stable name', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'bn-exports-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  cpSync(join(root, 'src'), join(cwd, 'src'), { recursive: true })
  writeFileSync(join(cwd, 'package.json'), '{}')
  const initial = { version: 1, steps: [], expect: ['lab/status', 'Ready'] }
  const started = { ...initial, steps: [['tap', 'lab/start']], expect: ['lab/status', 'Started A'] }
  const a = regression(initial)
  const b = regression(started)
  assert.equal(a, regression({ expect: initial.expect, steps: [], version: 1, platform: 'Ios' }))
  assert.notEqual(a.split('\n')[2], b.split('\n')[2])
  writeFileSync(join(cwd, 'src/a_tests.blood'), a)
  writeFileSync(join(cwd, 'src/b_tests.blood'), b)
  syncProject(openProject(cwd))
  for (const [filter, count] of [['recorded mobile regression', 2], [a.split('"')[1], 1]] as const) {
    const result = spawnSync(findBlood(), ['test', '--json', '-k', filter], { cwd, encoding: 'utf8' })
    assert.equal(result.status, 0, result.stdout + result.stderr)
    assert.equal(JSON.parse(result.stdout.trim().split('\n').at(-1)!).passed, count)
  }
})

test('exploration finds and reduces a late reply starting from a passing order', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'bn-order-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const input = join(cwd, 'order.json')
  const out = join(cwd, 'late_tests.blood')
  const steps = [...trace.steps]
  steps[4] = trace.steps[6]
  steps[6] = trace.steps[4]
  writeFileSync(input, JSON.stringify({ ...trace, steps }))
  const result = spawnSync(process.execPath, [cli, 'replay', input, '--project', root, '--explore', '6', '--prefix', '4', '--seed', '7', '--out', out], { encoding: 'utf8' })
  assert.equal(result.status, 1, result.stderr)
  assert.ok(result.stdout, result.stderr)
  const report = JSON.parse(result.stdout)
  assert.equal(report.status, 'failed')
  assert.equal(report.exploration.seed, 7)
  assert.ok(report.exploration.passed >= 1)
  assert.equal(report.trace.steps.length, 5)
  assert.match(report.mismatch, /Yesterday/)
  assert.equal(readFileSync(out, 'utf8'), report.test)
})

test('seeded orders preserve setup, skip duplicates and count invalid cases separately', () => {
  const sample = (seed: number, valid = false) => {
    const orders: string[] = []
    const result = explore(trace, (candidate: typeof trace) => {
      assert.deepEqual(candidate.steps.slice(0, 2), trace.steps.slice(0, 2))
      assert.deepEqual([...candidate.steps].sort(), [...trace.steps].sort())
      orders.push(JSON.stringify(candidate.steps))
      return { status: valid && orders.length === 2 ? 'passed' : 'invalid' }
    }, { seed, limit: 8, prefix: 2 })
    assert.equal(new Set(orders).size, 8)
    assert.equal(result.outcome.status, valid ? 'passed' : 'invalid')
    assert.equal(result.exploration.invalid, valid ? 7 : 8)
    return orders
  }
  assert.deepEqual(sample(21), sample(21, true))
  assert.notDeepEqual(sample(21), sample(22))
  for (const config of [{ limit: 0 }, { limit: 65 }, { limit: 1, prefix: 8 }, { limit: 2, seed: 4294967296 }]) {
    assert.throws(() => explore(trace, () => assert.fail('invalid search reached execution'), config), /Expected/)
  }
})

test('only the app namespace supplies the host initializer and snapshot codec', t => {
  const cwd = mkdtempSync(join(tmpdir(), 'bn-namespace-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  cpSync(join(repository, 'examples/counter/src'), join(cwd, 'src'), { recursive: true })
  writeFileSync(join(cwd, 'package.json'), '{}')
  writeFileSync(join(cwd, 'src/extra.blood'), 'namespace app.other\npub struct State { value: u64 = 1 }\npub fn init() -> State { State {} }\n')
  const project = openProject(cwd)
  for (const starts of [false, true]) {
    if (starts) writeFileSync(join(cwd, 'src/init.blood'), 'namespace app\npub fn init() -> State { State {} }\n')
    const host = syncProject(project)
    const check = spawnSync(findBlood(), ['check', 'bn_host'], { cwd, encoding: 'utf8' })
    assert.equal(check.status, 0, check.stdout + check.stderr)
    assert.equal(host.starts, starts)
    assert.equal(host.keeps, true)
  }
})

test('a stalled probe returns its seed and partial counts without claiming a pass', () => {
  for (const code of ['ETIMEDOUT', 'ENOBUFS']) {
    let calls = 0
    const found = explore(trace, () => {
      if (++calls === 1) return { status: 'passed' }
      throw Object.assign(new Error('probe failed'), { code })
    }, { limit: 4, seed: 98 })
    assert.equal(found.outcome.status, 'error')
    assert.equal(found.exploration.seed, 98)
    assert.equal(found.exploration.tried, 2)
    assert.equal(found.exploration.passed, 1)
    assert.equal(found.exploration.invalid, 0)
    assert.notDeepEqual(found.sample.steps, trace.steps)
  }
})
