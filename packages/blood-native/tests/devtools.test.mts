import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { test } from 'node:test'
import { openExample } from './open.mts'
import { repository } from '../tools/project.mjs'

const { ReloadState } = await import('../src/reload.ts')
const { history, profile } = await import('../src/index.ts')

test('reload distinguishes missing, incompatible and failed state', () => {
  const reload = new ReloadState()
  const fresh = () => ({
    kind: 'javascript' as const,
    step(): never { throw new Error('unexpected step') },
    save: (): string | null => 'old state',
    load: (state: string) => state === 'old state',
    close() {},
  })
  const engine = reload.open(fresh)
  assert.equal(reload.outcome, 'initial')
  reload.capture(engine)
  reload.open(fresh)
  assert.equal(reload.outcome, 'restored')
  reload.open(() => ({ ...fresh(), load: () => false }))
  assert.equal(reload.outcome, 'incompatible')
  let closed = false
  const bad = { ...fresh(), load(): never { throw new Error('bad state') }, close() { closed = true } }
  assert.equal(reload.open(() => closed ? engine : bad), engine)
  assert.equal(closed, true)
  assert.equal(reload.outcome, 'load-failed')
  const mustNotLoad = () => ({ ...fresh(), load(): never { throw new Error('stale state') } })
  reload.capture({ ...engine, save() { throw new Error('bad save') } })
  reload.open(mustNotLoad)
  assert.equal(reload.outcome, 'save-failed')
  reload.capture({ ...engine, save: () => null })
  reload.open(mustNotLoad)
  assert.equal(reload.outcome, 'unavailable')
})

test('the phone records bounded step counts without contents and restarts after a compile error', async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'bn-devtools-'))
  t.after(() => {
    profile(0)
    ;(globalThis as unknown as { RN$stopSurface: (surface: number) => void }).RN$stopSurface(1)
    rmSync(root, { recursive: true, force: true })
  })
  const source = join(repository, 'examples/counter')
  cpSync(join(source, 'src'), join(root, 'src'), { recursive: true })
  cpSync(join(source, 'package.json'), join(root, 'package.json'))
  const app = await openExample(relative(repository, root))
  assert.equal(app.stats()?.reload, 'initial')
  assert.deepEqual(history(), [])
  for (const invalid of [-1, NaN, 1.5, 1025]) assert.throws(() => profile(invalid), RangeError)
  profile(2)
  await app.tap('More')
  await app.tap('More')
  assert.ok(app.says('2'))
  const samples = history()
  assert.equal(samples.length, 2)
  const step = app.stats()!.steps
  assert.deepEqual(samples.map((entry) => entry.step), [step - 1, step])
  for (const entry of samples) {
    assert.equal(entry.operations, Object.values(entry.counts).reduce((sum, n) => sum + n, 0))
    assert.equal(entry.commits, entry.counts.Root ?? 0)
    assert.ok(entry.engineMs >= 0 && entry.hostMs >= 0)
  }
  samples[0].counts.Root = 99
  assert.notEqual(history()[0].counts.Root, 99)
  app.breakWith('bad compilation')
  app.breakWith('another error')
  app.reload()
  assert.equal(app.stats()?.reload, 'restored')
  assert.ok(app.says('2'))
  assert.ok(history().some((sample) => sample.counts.Create > 0))
  assert.doesNotMatch(JSON.stringify(history()), /Less|More|screen|button/i)
  profile(0)
  await app.tap('Less')
  assert.deepEqual(history(), [])
  assert.ok(app.says('1'))
})
