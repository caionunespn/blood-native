import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { generateModule } from '../tools/module.mjs'
import { repository } from '../tools/project.mjs'

const sample = join(repository, 'docs/modules')
const command = join(repository, 'packages/blood-native/bin/blood-native.mjs')
const binding = { method: 'getBatteryLevelAsync', as: 'battery_level', returns: 'f64' }

test('rejects malformed contracts and conflicting generated names', () => {
  for (const invalid of [
    { module: 'x"\n' },
    { namespace: 'x y' },
    { bindings: [] },
    { bindings: [binding, binding] },
    { bindings: [{ ...binding, event: 'change' }] },
    { bindings: [{ ...binding, method: 'constructor' }] },
    { bindings: [{ ...binding, method: '${bad}' }] },
    { bindings: [{ ...binding, args: ['a,b'] }] },
    { bindings: [{ ...binding, returns: 'Text{}' }] },
    { bindings: [{ ...binding, as: 'mut' }] },
    { bindings: [{ ...binding, arg: ['str'] }] },
  ]) assert.throws(() => generateModule({ module: 'ExpoBattery', bindings: [binding], ...invalid }))
})

test('generated calls and subscriptions run on the Blood test host', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'blood-bindings-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const src = join(root, 'src')
  mkdirSync(src)
  writeFileSync(join(root, 'package.json'), '{}')
  copyFileSync(join(repository, 'template/src/package.blood'), join(src, 'package.blood'))
  copyFileSync(join(sample, 'main.blood'), join(src, 'main.blood'))
  const contract = join(sample, 'battery.json')
  const cli = spawnSync(process.execPath, [command, 'module', contract], { cwd: root, encoding: 'utf8' })
  assert.equal(cli.status, 0, cli.stderr)
  assert.equal(cli.stdout, generateModule(JSON.parse(readFileSync(contract, 'utf8'))))
  writeFileSync(join(src, 'battery.blood'), cli.stdout)
  writeFileSync(join(src, 'echo.blood'), generateModule({
    module: 'Echo',
    bindings: [{ method: 'run', as: 'echo', args: ['str', 'i32', 'bool'], returns: 'str' }],
  }))
  writeFileSync(join(src, 'echo_tests.blood'), String.raw`namespace app

priv fn echo_draw(s: State, mut v: native.View<Msg>) {
    echo(mut v, "task", "x\"y", 42, true) { move r =>
        if r is .Ok(text) && text == "received" { return .Power(.Ok(0.5)) }
        .Power(.Invalid)
    }
    v.text("label", s.label, native.Style {})
}

test "escaped positional args and a raw reply" {
    let t = native.Test.open<State, Msg>(State {}, echo_draw, on)
    assert t.called("Echo", "run") == "[\"x\\\"y\",42,true]"
    t.reply("Echo", 200, "received")
    assert t.text("label") == "50%"
}
`)
  const result = spawnSync(process.execPath, [command, 'test'], { cwd: root, encoding: 'utf8' })
  assert.equal(result.status, 0, result.stdout + result.stderr)
  assert.match(result.stdout, /4 passed/)
})

test('generated generics cannot shadow a contract record', () => {
  const code = generateModule({ module: 'Echo', bindings: [
    { method: 'run', as: 'echo', args: ['Msg', 'Msg1'], returns: 'Msg' },
  ] })
  assert.match(code, /echo<Msg2>\(mut v: native.View<Msg2>, key: str, arg0: Msg, arg1: Msg1, send: \|move EchoResult\| -> Msg2\)/)
  assert.match(code, /decode<Msg>/)
})
