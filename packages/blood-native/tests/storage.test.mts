import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { files, fileFaults, wait } from './open.mts'
import { goTo } from './react-native.mts'

const main = 'documents/blood-native.json'
const pending = `${main}.pending`
let next = 0
const freshServices = () => import(`../src/services.ts?storage=${next++}`)
const fresh = async () => (await freshServices()).store
const setup = (t: TestContext, initial: Record<string, string> = {}) => {
  files.clear()
  for (const [path, value] of Object.entries(initial)) files.set(path, value)
  t.after(() => {
    fileFaults.read = fileFaults.write = fileFaults.move = null
    files.clear()
  })
}
const saved = (name = main) => JSON.parse(files.get(name)!)
const kept = (text: string) => [...files].some(([name, value]) => name.includes('.corrupt-') && value === text)

test('a partial write leaves the readable save untouched', async (t) => {
  setup(t, { [main]: '{"name":"Old"}' })
  const store = await fresh()
  assert.equal(store.get('name'), 'Old')
  fileFaults.write = () => true
  store.set('theme', 'dark')
  await wait(150)
  assert.deepEqual(saved(), { name: 'Old' })
  fileFaults.write = null
  const reopened = await fresh()
  reopened.set('theme', 'light')
  await wait(150)
  assert.deepEqual(saved(), { name: 'Old', theme: 'light' })
})

test('an interruption after deleting the destination recovers the pending copy', async (t) => {
  setup(t, { [main]: '{"name":"Old"}' })
  const store = await fresh()
  fileFaults.move = (src, dst) => src === pending && dst === main
  store.set('theme', 'dark')
  await wait(150)
  assert.equal(files.has(main), false)
  assert.deepEqual(saved(pending), { name: 'Old', theme: 'dark' })
  fileFaults.move = null
  const reopened = await fresh()
  assert.equal(reopened.get('theme'), 'dark')
  reopened.set('other', 'new')
  await wait(150)
  assert.deepEqual(saved(), { name: 'Old', theme: 'dark', other: 'new' })
})

test('an unreadable main file is retained before a new save', async (t) => {
  const broken = '{"name":'
  setup(t, { [main]: broken })
  const store = await fresh()
  assert.equal(store.get('name'), undefined)
  store.set('theme', 'dark')
  await wait(150)
  assert.equal(kept(broken), true)
  assert.deepEqual(saved(), { theme: 'dark' })
})

test('a valid pending copy is recovered even if the main file is unreadable', async (t) => {
  setup(t, { [main]: 'null', [pending]: '{"name":"Still here"}' })
  const store = await fresh()
  assert.equal(store.get('name'), 'Still here')
  store.set('theme', 'dark')
  await wait(150)
  assert.equal(kept('null'), true)
  assert.deepEqual(saved(), { name: 'Still here', theme: 'dark' })
})

test('failed recovery never overwrites the only readable pending copy', async (t) => {
  setup(t, { [pending]: '{"name":"Only copy"}' })
  fileFaults.move = () => true
  const store = await fresh()
  assert.equal(store.get('name'), 'Only copy')
  store.set('theme', 'dark')
  await wait(150)
  assert.deepEqual(saved(pending), { name: 'Only copy' })
  assert.equal(files.has(main), false)
})

for (const source of [main, pending]) {
  test(`transient read failure does not discard an existing ${source === main ? 'main' : 'pending'} snapshot`, async (t) => {
    setup(t, { [source]: '{"name":"Old"}' })
    const store = await fresh()
    fileFaults.read = (path) => path === source
    let readError: unknown
    try {
      store.get('name')
    } catch (error) {
      readError = error
    }
    fileFaults.read = null
    store.set('theme', 'dark')
    await wait(150)
    assert.deepEqual(saved(), { name: 'Old', theme: 'dark' })
    assert.match(String(readError), /Temporary read failure/)
  })
}

test('a failed read during startup does not replace or quarantine the saved copy', async (t) => {
  setup(t, { [main]: '{"name":"Old"}' })
  const store = await fresh()
  fileFaults.read = (path) => path === main
  let writeError: unknown
  try {
    store.set('theme', 'dark')
  } catch (error) {
    writeError = error
  }
  await wait(150)
  assert.deepEqual([...files], [[main, '{"name":"Old"}']])
  assert.match(String(writeError), /Temporary read failure/)
})

test('a failed read during save defers replacement without quarantining a valid file', async (t) => {
  setup(t, { [main]: '{"name":"Old"}' })
  const store = await fresh()
  assert.equal(store.get('name'), 'Old')
  fileFaults.read = (path) => path === main
  store.set('theme', 'dark')
  await wait(150)
  assert.deepEqual([...files], [[main, '{"name":"Old"}']])
  fileFaults.read = null
  store.set('other', 'new')
  await wait(150)
  assert.deepEqual(saved(), { name: 'Old', theme: 'dark', other: 'new' })
})

test('a save that waits is written when the app leaves', async (t) => {
  setup(t)
  const store = await fresh()
  t.after(() => goTo('active'))
  store.set('name', 'Ada')
  assert.equal(files.has(main), false)
  goTo('inactive')
  assert.deepEqual(saved(), { name: 'Ada' })
})

test('a save in the background does not wait', async (t) => {
  setup(t)
  const store = await fresh()
  t.after(() => goTo('active'))
  goTo('background')
  store.set('name', 'Ada')
  assert.deepEqual(saved(), { name: 'Ada' })
  store.set('name', 'Bo')
  assert.deepEqual(saved(), { name: 'Bo' })
})

test('leaving with nothing to save writes nothing', async (t) => {
  setup(t)
  await fresh()
  t.after(() => goTo('active'))
  goTo('background')
  assert.equal(files.size, 0)
})

test('forgetting a saved name removes it immediately and after reopening', async (t) => {
  setup(t, { [main]: JSON.stringify({ keep: 'yes', 'my"list': 'saved before' }) })
  const { Services, store } = await freshServices()
  const services = new Services()
  const read = (name: string) => new Promise((done) =>
    services.call('storage', 'load', JSON.stringify([name]), (...reply: unknown[]) => done(reply)))
  const change = (method: string, args: string[]) =>
    services.call('storage', method, JSON.stringify(args), (_ok: boolean, _status: number, why: string) => assert.fail(why))
  assert.deepEqual(await read('my"list'), [true, 200, 'saved before'])
  const rawRead = (name: string) => new Promise((done) =>
    services.call('storage', 'get', JSON.stringify([name]), (...reply: unknown[]) => done(reply)))
  for (const name of ['constructor', '__proto__']) assert.deepEqual(await rawRead(name), [false, 404, ''])
  for (const name of ['my"list', 'constructor', '__proto__']) {
    const afterSave = read(name)
    change('set', [name, ''])
    assert.deepEqual(await afterSave, [true, 200, ''])
    const afterForget = read(name)
    change('remove', [name])
    assert.deepEqual(await afterForget, [false, 404, ''])
    change('remove', [name])
  }
  const atDelivery = new Promise<[string, string | undefined]>((done) =>
    services.call('storage', 'load', '["keep"]', (_ok: boolean, _status: number, body: string) => done([body, store.get('keep')])))
  queueMicrotask(() => change('set', ['keep', 'updated']))
  const [body, current] = await atDelivery
  assert.equal(body, current)
  await wait(150)
  assert.deepEqual(saved(), { keep: 'updated' })
  const reopened = await fresh()
  assert.equal(reopened.get('my"list'), undefined)
  assert.equal(reopened.get('keep'), 'updated')
})

test('retrying a removal persists it after the first write fails', async (t) => {
  setup(t, { [main]: '{"remove":"old","keep":"yes"}' })
  const store = await fresh()
  fileFaults.write = () => true
  store.remove('remove')
  await wait(150)
  assert.deepEqual(saved(), { remove: 'old', keep: 'yes' })
  assert.equal(store.get('remove'), undefined)
  fileFaults.write = null
  store.remove('remove')
  await wait(150)
  const reopened = await fresh()
  assert.equal(reopened.get('remove'), undefined)
  assert.equal(reopened.get('keep'), 'yes')
})


test('forgetting an absent name in a clean store writes nothing', async (t) => {
  setup(t, { [main]: '{"keep":"yes"}' })
  const store = await fresh()
  let writes = 0
  fileFaults.write = () => { writes++; return false }
  store.remove('missing')
  await wait(150)
  assert.equal(writes, 0)
  assert.deepEqual(saved(), { keep: 'yes' })
})
