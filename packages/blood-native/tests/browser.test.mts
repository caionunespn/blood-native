import './hooks.mts'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { openProject, repository } from '../tools/project.mjs'
import { exportWeb } from '../tools/web.mjs'

const { Browser, services } = await import('../web/browser.ts')

function open(t: TestContext, hash = '') {
  const names = ['document', 'window', 'location', 'matchMedia'] as const
  const scope = globalThis as unknown as Record<string, unknown>
  const before = names.map((name) => scope[name])
  t.after(() => names.forEach((name, index) => { scope[name] = before[index] }))
  const page = Object.assign(new EventTarget(), { hidden: false })
  const view = new EventTarget()
  const address = { hash }
  Object.assign(scope, { document: page, window: view, location: address, matchMedia: () => ({}) })
  const browser = new Browser({} as HTMLElement, 0, 0, [])
  const listen = (module: string, event: string, args = '[]') => {
    const answers: unknown[][] = []
    const stop = browser.listen(module, event, args, (...answer) => void answers.push(answer))
    return { answers, stop }
  }
  return {
    browser,
    listen,
    show(shown: boolean) {
      page.hidden = !shown
      page.dispatchEvent(new Event('visibilitychange'))
    },
    go(to: string) {
      address.hash = to
      view.dispatchEvent(new Event('hashchange'))
    },
  }
}

test('hiding the tab is leaving, showing it is coming back', (t) => {
  const { listen, show } = open(t)
  const { answers, stop } = listen('app', 'state')
  show(false)
  show(true)
  assert.deepEqual(answers, [[true, 200, 'background'], [true, 200, 'active']])
  stop!()
  show(false)
  assert.equal(answers.length, 2)
})

test('the address holds a link after #/', (t) => {
  const { listen, go } = open(t, '#/people/3')
  const first = listen('linking', 'url', '[true]')
  const later = listen('linking', 'url', '[false]')
  go('#/people/4?from=mail')
  go('#top')
  go('')
  assert.deepEqual(first.answers.map((answer) => answer[2]), ['web://people/3', 'web://people/4?from=mail'])
  assert.deepEqual(later.answers.map((answer) => answer[2]), ['web://people/4?from=mail'])
  first.stop!()
  go('#/people/5')
  assert.equal(first.answers.length, 2)
  later.stop!()
})

test('a module of the app is called and heard here too', async (t) => {
  const { browser, listen } = open(t)
  let send: (data: unknown) => void = () => {}
  services.add('heart', {
    rate: () => 61,
    addListener(_: string, run: (data: unknown) => void) {
      send = run
      return { remove: () => { send = () => {} } }
    },
  })
  const { answers, stop } = listen('heart', 'beat')
  send({ rate: 61 })
  stop!()
  send({ rate: 64 })
  assert.deepEqual(answers, [[true, 200, '{"rate":61}']])
  const rate = await new Promise((done) => browser.call('heart', 'rate', '[]', (...answer) => done(answer)))
  assert.deepEqual(rate, [true, 200, '61'])
})

test('a module that is not here answers once', (t) => {
  const { browser, listen } = open(t)
  assert.deepEqual(listen('ExpoBattery', 'change').answers, [[false, 404, 'ExpoBattery.addListener is not in the browser preview']])
  const answers: unknown[][] = []
  browser.call('ExpoBattery', 'level', '[]', (...answer) => void answers.push(answer))
  assert.deepEqual(answers, [[false, 404, 'ExpoBattery.level is not in the browser preview']])
})

test('the page runs index.js, so that modules of the app are there before it starts', async () => {
  const root = mkdtempSync(join(tmpdir(), 'blood-native-'))
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  const about = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ ...about, main: 'index.js' }))
  writeFileSync(join(root, 'index.js'), `import { services } from 'blood-native'\nimport "blood-native/entry"\n\nservices.add('dice', { roll: () => 4 })\n`)
  const out = join(root, 'out')
  await exportWeb(openProject(root), out)
  assert.equal(readFileSync(join(out, 'index.js'), 'utf8'), `import { services } from './runtime.js'\nimport './runtime.js'\n\nservices.add('dice', { roll: () => 4 })\n`)
  assert.match(readFileSync(join(out, 'index.html'), 'utf8'), /src="index\.js"><\/script>\n<script type="module" src="runtime\.js">/)
  assert.match(readFileSync(join(out, 'runtime.js'), 'utf8'), /export \{\s*services\s*\}/)
})

test('forgetting a saved name in the browser leaves adjacent keys alone', async (t) => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const values = new Map([['my"list', 'other app']])
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage })
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else Reflect.deleteProperty(globalThis, 'localStorage')
  })
  const { browser } = open(t)
  const args = JSON.stringify(['my"list'])
  const read = () => new Promise((done) => browser.call('storage', 'load', args, (...reply) => done(reply)))
  const afterSave = read()
  browser.call('storage', 'set', JSON.stringify(['my"list', '']), (_ok, _status, why) => assert.fail(why))
  browser.call('storage', 'set', JSON.stringify(['keep', 'still saved']), (_ok, _status, why) => assert.fail(why))
  assert.deepEqual(await afterSave, [true, 200, ''])
  const afterForget = read()
  browser.call('storage', 'remove', args, (_ok, _status, why) => assert.fail(why))
  assert.deepEqual(await afterForget, [false, 404, ''])
  assert.deepEqual([...values], [['my"list', 'other app'], ['blood-native:keep', 'still saved']])
  storage.getItem = () => { throw new Error('Storage unavailable') }
  assert.deepEqual(await read(), [false, 0, 'Storage unavailable'])
})
