import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { buildScript } from '../tools/compile.mjs'
import { openProject, repository, syncProject } from '../tools/project.mjs'
import type { FakeNode } from './fake-native.mts'
import { fake, openExample, wait } from './open.mts'

const APP = `namespace app

@derive(Eq, std.Json)
pub struct State {
    clip: u32 = 1
    zoom: u32 = 12
    said: str = ""
    missing: bool = false
    gone: bool = false
}

@derive(Eq)
pub enum Msg { Next, Zoom, Said(str), Missing, Leave, Play, Loop, Full, Fly, Typo }

pub fn on(mut s: State, move msg: Msg, mut cmds: native.Cmds<Msg>) {
    match move msg {
        .Next => { s.clip += 1 }
        .Zoom => { s.zoom += 1 }
        .Said(text) => { s.said = move text }
        .Missing => { s.missing = true }
        .Leave => { s.gone = true }
        .Play => cmds.view_call("page/clip", "player.play", "[]")
        .Loop => cmds.view_call("page/clip", "player.loop", "[true]")
        .Full => cmds.view_call("page/clip", "enterFullscreen", "[7]")
        .Fly => cmds.view_call("page/map", "animateToRegion", "[{\\"latitude\\":41},500]")
        .Typo => cmds.view_call("page/clip", "player.pley", "[]")
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    v.col("page", native.Style { flex: 1.0 }) { v =>
        if !s.gone {
            let clip = s.clip
            v.native("clip", "ExpoVideo.VideoView", "{\\"contentFit\\":\\"cover\\"}", native.Style { height: 200.0 }) { v =>
                v.prop_object("player", "ExpoVideo", "VideoPlayer", "[{\\"uri\\":\\"$clip.mp4\\"},false]")
            }
        }
        let zoom = s.zoom
        v.native("map", "RNMapsMapView", "{\\"zoom\\":$zoom,\\"region\\":{\\"latitude\\":41.5}}", native.Style { height: 200.0 }) { v =>
            v.prop_color("tint", native.rgb(0xC4122F))
            v.prop_image("pin", "asset:pin.png")
            v.on_event("onPress") { move e => .Said(e.body.clone()) }
            v.text("inside", "Inside", native.Style {})
        }
        if s.missing {
            v.text("odd", "Not in this app", native.Style {})
        } else {
            v.native("odd", "NoSuchView", "{\\"size\\":4}", native.Style { height: 20.0 }) { v => v.on_event("onMissing") { move _ => .Missing } }
        }
        v.native("raw", "ViewManagerAdapter_ExpoVideo", "", native.Style {}) { _ => () }
        v.text("said", s.said, native.Style {})
        v.button("next", "Next", .Next, native.Style {})
        v.button("zoom", "Zoom", .Zoom, native.Style {})
        v.button("leave", "Leave", .Leave, native.Style {})
        v.button("play", "Play", .Play, native.Style {})
        v.button("loop", "Loop", .Loop, native.Style {})
        v.button("full", "Full", .Full, native.Style {})
        v.button("fly", "Fly", .Fly, native.Style {})
        v.button("typo", "Typo", .Typo, native.Style {})
    }
}
`

interface Player {
  __expo_shared_object_id__: number
  source: unknown
  loop: boolean
  plays: number
  released: number
}

const players: Player[] = []
const fullscreen: unknown[] = []
const warnings: string[] = []

const expo = {
  __expo_app_identifier__: undefined as string | undefined,
  modules: {
    ExpoVideo: {
      VideoPlayer: class {
        __expo_shared_object_id__ = 100 + players.length
        loop = false
        plays = 0
        released = 0
        source: unknown
        constructor(source: unknown) {
          this.source = source
          players.push(this)
        }
        play() {
          this.plays++
        }
        release() {
          this.released++
        }
      },
      ViewPrototypes: {
        ExpoVideo_VideoView: {
          async enterFullscreen(this: { nativeTag: number }, ...args: unknown[]) {
            fullscreen.push(this.nativeTag, ...args)
          },
        },
      },
    },
  },
  getViewConfig: (module: string, view?: string) => (module === 'ExpoVideo' && (!view || view === 'VideoView') ? { validAttributes: {}, directEventTypes: {} } : null),
}

const app = await openExample('template')
const { warn } = console
let source = ''

async function start(os = 'ios') {
  fake.os = os
  fake.runnables.main({ rootTag: 1 })
  await wait(20)
}

const named = (view: string) => app.node((node: FakeNode) => node.view === view)

before(async () => {
  const root = mkdtempSync(join(tmpdir(), 'blood-native-foreign-'))
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  cpSync(join(root, 'assets/icon.png'), join(root, 'assets/pin.png'))
  writeFileSync(join(root, 'src/main.blood'), APP)
  const project = openProject(root)
  const { hash } = syncProject(project)
  await buildScript(project, { hash })
  source = readFileSync(join(project.work, 'app.js'), 'utf8')
  Object.assign(globalThis, { expo })
  fake.views = ['RNMapsMapView', 'ViewManagerAdapter_ExpoVideo']
  console.warn = (text: string) => void warnings.push(text)
  app.reload(source)
})

after(() => {
  console.warn = warn
  setTimeout(() => process.exit(), 300)
})

test('a view of another library is found by its name, with its props in the form of the system', async () => {
  await start()
  const map = named('RNMapsMapView')!
  assert.equal(map.props.height, 200)
  assert.equal(map.props.zoom, 12)
  assert.deepEqual(map.props.region, { latitude: 41.5 })
  assert.equal(map.props.tint, 0xffc4122f)
  assert.equal(map.props.pin.scale, 1)
  assert.equal(map.props.onPress, true)
  assert.equal(map.children[0].view, 'Paragraph')
  assert.equal(named('ViewManagerAdapter_ExpoVideo_VideoView')!.props.contentFit, 'cover')

  await start('android')
  assert.equal(named('RNMapsMapView')!.props.tint, 0xffc4122f | 0)
})

test('Expo Go adds the number of the app to the name of an Expo view', async () => {
  expo.__expo_app_identifier__ = '5'
  await start()
  assert.ok(named('ViewManagerAdapter_ExpoVideo_VideoView_5'))
  expo.__expo_app_identifier__ = undefined
})

test('a name the app does not have draws an empty view and says so once', async () => {
  warnings.length = 0
  await start()
  assert.equal(named('NoSuchView'), null)
  assert.equal(named('ViewManagerAdapter_ExpoVideo'), null)
  assert.ok(app.says('Not in this app'))
  app.reload(source)
  await app.tap('Zoom')
  assert.deepEqual(warnings, ['Blood Native: the view ViewManagerAdapter_ExpoVideo is not in this app.', 'Blood Native: the view NoSuchView is not in this app.'])
})

test('an event the app asked for arrives with its data, another one does not', async () => {
  await start()
  const map = named('RNMapsMapView')!
  app.fabric.send(map, 'topPress', { target: 4, coordinate: { latitude: 41.5 } })
  await wait(5)
  assert.ok(app.says('{"target":4,"coordinate":{"latitude":41.5}}'))
  const { steps } = app.stats()!
  app.fabric.send(map, 'topRegionChange', { latitude: 1 })
  app.fabric.send(map, 'topInsetsChange', {})
  await wait(5)
  assert.equal(app.stats()!.steps, steps)
  assert.ok(app.stats()!.steps > 0)
})

test('an object is made once, goes to the view as its number, and is released', async () => {
  await start()
  const first = players.at(-1)!
  const made = players.length
  const video = () => named('ViewManagerAdapter_ExpoVideo_VideoView')!
  assert.deepEqual(first.source, { uri: '1.mp4' })
  assert.equal(video().props.player, first.__expo_shared_object_id__)
  await app.tap('Zoom')
  assert.equal(players.length, made)

  await app.tap('Next')
  const second = players.at(-1)!
  assert.equal(players.length, made + 1)
  assert.equal(video().props.player, second.__expo_shared_object_id__)
  assert.equal(first.released, 1)
  assert.equal(second.released, 0)

  await app.tap('Leave')
  assert.equal(second.released, 1)
})

test('commands reach the view and the object in its prop', async () => {
  await start()
  const player = players.at(-1)!
  await app.tap('Play')
  await app.tap('Loop')
  assert.equal(player.plays, 1)
  assert.equal(player.loop, true)
  await app.tap('Full')
  assert.deepEqual(fullscreen, [named('ViewManagerAdapter_ExpoVideo_VideoView')!.tag, 7])
  await app.tap('Fly')
  assert.deepEqual(app.fabric.commands.at(-1), { tag: named('RNMapsMapView')!.tag, name: 'animateToRegion', args: [{ latitude: 41 }, 500] })
  warnings.length = 0
  await app.tap('Typo')
  assert.deepEqual(warnings, ['Blood Native: player.pley of ExpoVideo.VideoView failed: there is no such function'])
})

test('a new engine gets the names again, and the old objects are released', async () => {
  await start()
  await app.tap('Zoom')
  const player = players.at(-1)!
  app.reload(source.replace('Inside', 'Within'))
  await wait(20)
  assert.equal(player.released, 1)
  assert.equal(players.at(-1)!.released, 0)
  const map = named('RNMapsMapView')!
  assert.equal(map.props.zoom, 13)
  assert.equal(map.props.tint, 0xffc4122f)
  app.fabric.send(map, 'topPress', { x: 1 })
  await wait(5)
  assert.ok(app.says('{"x":1}'))
})

test('the browser draws a box with the name of the view', async (t) => {
  const { Browser } = await import('../web/browser.ts')
  const { DomFabric } = await import('../web/dom.ts')
  class Box {
    dataset: Record<string, string> = {}
    style = {}
    children: Box[] = []
    firstElementChild = null
    addEventListener() {}
    removeAttribute() {}
    insertBefore(child: Box) {
      this.children = [child]
    }
  }
  const page = { document: { createElement: () => new Box() }, addEventListener: () => {}, matchMedia: () => ({}) }
  const before = Object.fromEntries(Object.keys(page).map((name) => [name, (globalThis as any)[name]]))
  t.after(() => Object.assign(globalThis, before))
  Object.assign(globalThis, page)
  const root = new Box() as any
  const { view } = new Browser(root, 0, 0, []).view('ExpoVideo')
  const dom = new DomFabric(root, { top: 0, bottom: 0 })
  dom.completeRoot(1, [dom.createNode(2, view, 1, {}, {})])
  assert.equal(root.children[0].dataset.name, 'ExpoVideo')
})
