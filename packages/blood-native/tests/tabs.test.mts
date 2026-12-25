import assert from 'node:assert/strict'
import { after, test } from 'node:test'
import { openExample, wait } from './open.mts'

const app = await openExample('examples/tour', { os: 'android' })
after(() => setTimeout(() => process.exit(), 300))
const bar = () => app.node((node) => node.view === 'RNSTabsHostAndroid')!
const asked = () => bar().props.navStateRequest
const pick = async (selectedScreenKey: string, provenance: number, actionOrigin = 'user') => {
  app.fabric.send(bar(), 'topTabSelected', { selectedScreenKey, provenance, isRepeated: false, actionOrigin })
  await wait(20)
}

test('a tab gets its picture as one object and its open page', async () => {
  await app.until(() => app.says('Explore demos'))
  await app.tap('Explore demos')
  await app.until(() => app.says('TABS'))
  await app.tap('TABS')
  const [count, rows] = bar().children
  assert.deepEqual(Object.keys(count.props.imageIconResource).sort(), ['height', 'scale', 'uri', 'width'])
  assert.equal(count.props.title, 'Count')
  assert.equal(rows.children.length, 0)
  assert.equal(bar().props.colorScheme, 'inherit')
  assert.deepEqual(asked(), { selectedScreenKey: 'count', baseProvenance: 0 })
})

test('a tap on the bar opens the tab, and the report of our own change does nothing', async () => {
  await pick('rows', 1)
  assert.deepEqual(asked(), { selectedScreenKey: 'rows', baseProvenance: 1 })
  assert.ok(app.says('12'))
  await pick('count', 2, 'programmatic-js')
  assert.equal(asked().selectedScreenKey, 'rows')
  await pick('count', 3)
  assert.deepEqual(asked(), { selectedScreenKey: 'count', baseProvenance: 3 })
})

test('a tab that the app refuses is taken back in the same step', async () => {
  const toggle = app.node((node) => /Switch$/.test(node.view))!
  app.fabric.send(toggle, 'topChange', { value: true })
  await wait(20)
  const commits = app.fabric.commits.length
  await pick('deeper', 4)
  assert.deepEqual(asked(), { selectedScreenKey: 'count', baseProvenance: 4 })
  assert.equal(app.fabric.commits.length, commits + 1)
})

test('a badge comes with the number and goes with it', async () => {
  await app.tap('Add one')
  assert.equal(bar().children[0].props.badgeValue, '1')
  for (let more = 0; more < 9; more++) await app.tap('Add one')
  assert.equal('badgeValue' in bar().children[0].props, false)
})
