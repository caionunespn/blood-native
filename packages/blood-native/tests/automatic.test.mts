import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { repository } from '../tools/project.mjs'
import { replay } from '../tools/replay.mjs'

test('an automatic long press can remove its target before release', t => {
  const folder = mkdtempSync(join(tmpdir(), 'bn-hold-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  cpSync(join(repository, 'examples/automatic/src'), join(folder, 'src'), { recursive: true })
  writeFileSync(join(folder, 'package.json'), '{}')
  writeFileSync(join(folder, 'src/main.blood'), `namespace app
pub struct State { done: bool = false }
@derive(Eq)
pub enum Msg { Done }
pub fn on(mut s: State, move _: Msg, mut _: native.Cmds<Msg>) { s.done = true }
pub fn draw(s: State, mut v: native.View<Msg>) {
    v.record_interactions()
    if s.done { v.text("result", "Done", native.Style {}) }
    else {
        v.col("hold", native.Style {}) { v =>
            v.on_press(.Done)
            v.on_long_press(.Done)
        }
    }
}
`)
  const trace = { version: 1, steps: [['press', 'hold'], ['wait', 500], ['release', 'hold']], expect: ['result', 'Done'] }
  assert.equal(replay(folder, trace).status, 'passed')
  assert.equal(replay(folder, { ...trace, steps: [['release', 'missing']] }).status, 'invalid')
})
