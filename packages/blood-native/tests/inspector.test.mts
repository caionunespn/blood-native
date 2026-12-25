import assert from 'node:assert/strict'
import { test } from 'node:test'
import { timeline } from '../web/inspector.ts'

test('the timeline uses one scale, newest first, without reordering history', () => {
  const step = { step: 1, engineMs: 3, hostMs: 1, commits: 1, operations: 1, counts: { Root: 1 } }
  const samples = [step, { ...step, step: 2, engineMs: 0 }]
  const view = timeline(samples, 1)
  assert.equal(view.current, step)
  assert.deepEqual(view.rows.map(r => [r.step, r.engine, r.host]), [[2, 0, 25], [1, 75, 25]])
  assert.equal(samples[0], step)
  assert.equal(timeline(samples, 0).current?.step, 2)
  assert.equal(timeline([]).current, undefined)
  assert.equal(timeline([{ ...step, engineMs: 0, hostMs: 0 }]).rows[0].host, 0)
})
