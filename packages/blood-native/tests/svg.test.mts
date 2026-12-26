import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createRequire } from 'node:module'
import { after, test } from 'node:test'
import { buildScript } from '../tools/compile.mjs'
import { openProject, repository, syncProject } from '../tools/project.mjs'
import { exportWeb } from '../tools/web.mjs'
import { fake, openExample, wait } from './open.mts'

const require = createRequire(import.meta.url)

const folder = () => mkdtempSync(join(tmpdir(), 'blood-native-svg-'))

const SVG_APP = `namespace app

@derive(Eq, std.Json)
pub struct State { active: bool = false }

@derive(Eq)
pub enum Msg { Toggle }

pub fn on(mut s: State, move msg: Msg, mut _: native.Cmds<Msg>) {
    match move msg {
        .Toggle => { s.active = !s.active }
    }
}

pub fn draw(s: State, mut v: native.View<Msg>) {
    let tint = if s.active { native.rgb(0xC4122F) } else { native.rgb(0x112233) }
    v.col("page", native.Style { flex: 1.0 }) { v =>
        v.svg("icon", native.Svg { width: 32.0, height: 32.0, vb_width: 24.0, vb_height: 24.0, color: tint }, native.Style {}) { v =>
            v.svg_group("g", native.Shape { stroke: .Current, stroke_width: 2.0 }) { v =>
                v.path("heart", "M12 21s-7-4.5-7-10", native.Shape {
                    fill: if s.active { .Solid(native.rgb(0xC4122F)) } else { .None }
                })
                v.circle("dot", 18.0, 6.0, 3.0, native.Shape { fill: .Solid(native.WHITE), stroke: .None })
            }
        }
        v.button("toggle", "Toggle", .Toggle, native.Style {})
    }
}
`

const app = await openExample('template')
after(() => setTimeout(() => process.exit(), 300))

test('host decodes SVG views and Fabric brush structs for iOS and Android', async () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || path.startsWith(join(repository, 'template/src')) })
  writeFileSync(join(root, 'src/main.blood'), SVG_APP)
  const project = openProject(root)
  const { hash } = syncProject(project)
  await buildScript(project, { hash })
  const source = readFileSync(join(project.work, 'app.js'), 'utf8')

  fake.os = 'ios'
  app.reload(source)
  fake.runnables.main({ rootTag: 1 })
  await wait(20)

  const svg = app.node((node) => node.view === 'RNSVGSvgView')!
  assert.ok(svg)
  assert.equal(svg.props.vbWidth, 24)
  assert.equal(svg.props.bbWidth, 32)
  assert.equal(svg.props.color, 0xff112233)

  const group = app.node((node) => node.view === 'RNSVGGroup')!
  assert.deepEqual(group.props.stroke, { type: 2 })
  assert.deepEqual(group.props.propList, ['stroke', 'strokeWidth'])

  const path = app.node((node) => node.view === 'RNSVGPath')!
  assert.deepEqual(path.props.fill, { type: 0, payload: 0 })

  await app.tap('Toggle')
  const updated = app.node((node) => node.view === 'RNSVGPath')!
  assert.deepEqual(updated.props.fill, { type: 0, payload: 0xffc4122f })

  fake.os = 'android'
  app.reload(source)
  fake.runnables.main({ rootTag: 1 })
  await wait(20)
  assert.ok(app.node((node) => node.view === 'RNSVGSvgViewAndroid'))
  await app.tap('Toggle')
  const androidPath = app.node((node) => node.view === 'RNSVGPath')!
  assert.deepEqual(androidPath.props.fill, { type: 0, payload: 0xffc4122f | 0 })
})

test('web DomFabric renders SVG nodes with XML namespace and attributes', () => {
  const created: FakeElement[] = []
  class FakeElement {
    namespaceURI: string
    tagName: string
    attrs = new Map<string, string>()
    style: Record<string, string> = {}
    children: FakeElement[] = []
    parentElement: FakeElement | null = null
    isConnected = false
    offsetWidth = 393
    offsetHeight = 852
    className = ''
    inert = false
    tabIndex = -1
    textContent = ''
    constructor(ns: string, tag: string) {
      this.namespaceURI = ns
      this.tagName = tag
      created.push(this)
    }
    get firstElementChild(): FakeElement | null {
      return this.children[0] ?? null
    }
    get nextElementSibling(): FakeElement | null {
      if (!this.parentElement) return null
      const at = this.parentElement.children.indexOf(this)
      return this.parentElement.children[at + 1] ?? null
    }
    setAttribute(name: string, value: string) {
      this.attrs.set(name, value)
    }
    removeAttribute(name: string) {
      this.attrs.delete(name)
    }
    addEventListener() {}
    remove() {
      if (!this.parentElement) return
      const at = this.parentElement.children.indexOf(this)
      if (at >= 0) this.parentElement.children.splice(at, 1)
      this.parentElement = null
      this.isConnected = false
    }
    insertBefore(child: FakeElement, before: FakeElement | null) {
      child.remove()
      child.parentElement = this
      child.isConnected = true
      if (!before) this.children.push(child)
      else this.children.splice(this.children.indexOf(before), 0, child)
    }
    getBoundingClientRect() {
      return { x: 0, y: 0, width: 32, height: 32 }
    }
  }
  const previous = { document: (globalThis as any).document, addEventListener: (globalThis as any).addEventListener }
  Object.assign(globalThis, {
    document: {
      createElement: (tag: string) => new FakeElement('http://www.w3.org/1999/xhtml', tag),
      createElementNS: (ns: string, tag: string) => new FakeElement(ns, tag),
    },
    addEventListener: () => {},
  })
  try {
    const { buildSync } = require('esbuild')
    const { outputFiles } = buildSync({
      entryPoints: [join(repository, 'packages/blood-native/web/dom.ts')],
      bundle: true,
      write: false,
      format: 'cjs',
      target: 'es2022',
    })
    const mod = { exports: {} as Record<string, any> }
    new Function('module', 'exports', outputFiles[0].text)(mod, mod.exports)
    const { DomFabric } = mod.exports
    const root = new FakeElement('http://www.w3.org/1999/xhtml', 'div')
    const dom = new DomFabric(root, { top: 0, bottom: 0 })
    const svg = dom.createNode(2, 'RNSVGSvgView', 1, { width: 32, height: 32, minX: 0, minY: 0, vbWidth: 24, vbHeight: 24, align: 'xMidYMid', meetOrSlice: 0, color: 0xff112233 }, {})
    const path = dom.createNode(4, 'RNSVGPath', 1, { d: 'M0 0L24 24', fill: { type: 0, payload: 0 }, stroke: { type: 2 }, strokeWidth: 2, strokeLinecap: 1 }, {})
    dom.appendChild(svg, path)
    const set = dom.createChildSet()
    dom.appendChildToSet(set, svg)
    dom.completeRoot(1, set)

    const svgEl = created.find((el) => el.tagName === 'svg')!
    const pathEl = created.find((el) => el.tagName === 'path')!
    assert.equal(svgEl.namespaceURI, 'http://www.w3.org/2000/svg')
    assert.equal(svgEl.attrs.get('viewBox'), '0 0 24 24')
    assert.equal(svgEl.attrs.get('preserveAspectRatio'), 'xMidYMid meet')
    assert.equal(svgEl.attrs.get('fill'), 'none')
    assert.equal(pathEl.namespaceURI, 'http://www.w3.org/2000/svg')
    assert.equal(pathEl.attrs.get('d'), 'M0 0L24 24')
    assert.equal(pathEl.attrs.get('fill'), 'none')
    assert.equal(pathEl.attrs.get('stroke'), 'currentColor')
    assert.equal(pathEl.attrs.get('stroke-width'), '2')
    assert.equal(pathEl.attrs.get('stroke-linecap'), 'round')

    const noFit = dom.cloneNodeWithNewProps(svg, { meetOrSlice: 2 })
    const set2 = dom.createChildSet()
    dom.appendChildToSet(set2, noFit)
    dom.completeRoot(1, set2)
    assert.equal(svgEl.attrs.get('preserveAspectRatio'), 'none')
  } finally {
    Object.assign(globalThis, previous)
  }
})

test('exportWeb bundles SVG runtime support into runtime.js', async () => {
  const out = folder()
  await exportWeb(openProject(join(repository, 'template')), out)
  const runtime = readFileSync(join(out, 'runtime.js'), 'utf8')
  assert.ok(runtime.includes('RNSVGSvgView'))
  assert.ok(runtime.includes('http://www.w3.org/2000/svg'))
})
