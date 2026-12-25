import { findBlood } from '../tools/toolchain.mjs'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { openProject, repository, syncProject } from '../tools/project.mjs'
import { readTrace, regression, replay } from '../tools/replay.mjs'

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
