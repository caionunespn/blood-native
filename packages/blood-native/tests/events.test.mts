import { test, type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { fake, openExample, wait } from './open.mts'
import { goTo, openLink } from './react-native.mts'

const { services } = await import('../src/index.ts')

type Run = (data: unknown) => void

const heart = { runs: new Set<Run>(), started: [] as Run[] }

services.add('heart', {
  addListener(_: string, run: Run) {
    heart.runs.add(run)
    heart.started.push(run)
    return { remove: () => void heart.runs.delete(run) }
  },
})

const beat = async (count: number) => {
  for (const run of [...heart.runs]) run(count)
  await wait(5)
}

const stop = () => (globalThis as unknown as { RN$stopSurface: (surface: number) => void }).RN$stopSurface(1)

async function openTour(t: TestContext, { link = null as string | null } = {}) {
  fake.link = link
  heart.started = []
  const app = await openExample('examples/tour')
  t.after(() => {
    stop()
    fake.link = null
    goTo('active')
  })
  await app.until(() => app.says('Explore demos') || app.says('SPRINGS'))
  if (app.says('Explore demos')) await app.tap('Explore demos')
  await app.until(() => app.says('SPRINGS'))
  return app
}

const back = async () => {
  fake.listeners.back.at(-1)!()
  await wait(5)
}

test('a module is heard while its view is drawn', async (t) => {
  const app = await openTour(t)
  assert.equal(heart.runs.size, 0)
  await app.tap('EVENTS')
  assert.equal(heart.runs.size, 1)
  await beat(1)
  await beat(2)
  assert.ok(app.says('2'))
  await back()
  assert.equal(heart.runs.size, 0)
  const steps = app.stats()!.steps
  heart.started[0](3)
  assert.equal(app.stats()!.steps, steps)
  await app.tap('EVENTS')
  assert.equal(heart.runs.size, 1)
  assert.ok(app.says('2'))
})

test('a reload ends the old subscription and starts one of its own', async (t) => {
  const app = await openTour(t)
  await app.tap('EVENTS')
  await beat(1)
  app.reload()
  await wait(20)
  assert.equal(heart.started.length, 2)
  assert.deepEqual([...heart.runs], [heart.started[1]])
  heart.started[0](7)
  await wait(5)
  assert.ok(!app.says('7'))
  await beat(8)
  assert.ok(app.says('8'))
})

test('nothing stays subscribed when the app stops, or when its code no longer compiles', async (t) => {
  const quiet = fake.listeners.state.length
  const app = await openTour(t)
  await app.tap('EVENTS')
  assert.equal(heart.runs.size, 1)
  assert.equal(fake.listeners.url.length, 1)
  assert.equal(fake.listeners.state.length, quiet + 1)
  app.breakWith('src/main.blood:1: no')
  assert.equal(heart.runs.size + fake.listeners.url.length, 0)
  app.reload()
  await app.until(() => heart.runs.size === 1)
  stop()
  assert.equal(heart.runs.size + fake.listeners.url.length, 0)
  assert.equal(fake.listeners.state.length, quiet)
  heart.started.at(-1)!(1)
  await wait(5)
})

test('the link that started the app opens its page once', async (t) => {
  const app = await openTour(t, { link: 'exp://127.0.0.1:8081/--/events' })
  await app.until(() => app.says('exp://events'))
  await back()
  assert.ok(!app.says('exp://events'))
  app.reload()
  await wait(20)
  assert.ok(!app.says('exp://events'))
  openLink('tour://haptics')
  await wait(5)
  assert.ok(app.says('LIGHT'))
})

test('the address of Expo Go opens nothing', async (t) => {
  const app = await openTour(t, { link: 'exp://127.0.0.1:8081' })
  await app.tap('EVENTS')
  assert.ok(app.says('Open tour://events'))
})

test('leaving and coming back reach the app, Control Center does not', async (t) => {
  const app = await openTour(t)
  await app.tap('EVENTS')
  goTo('inactive')
  goTo('active')
  await wait(5)
  assert.ok(app.says('Go home, then come back'))
  goTo('inactive')
  goTo('background')
  goTo('active')
  await wait(5)
  assert.ok(app.says('1×, last for 0 s'))
})
