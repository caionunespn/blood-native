import './hooks.mts'
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

const WIDTH = 393
const HEIGHT = 852

class FakeElement {
  static zoom = 1
  children: FakeElement[] = []
  parentElement: FakeElement | null = null
  style: Record<string, string> = {}
  classList = { toggle() {} }
  scrollTop = 0
  offsetWidth = WIDTH
  offsetHeight = HEIGHT
  frames: { translate: string }[] = []
  listeners: Record<string, (event: unknown) => void> = {}
  get isConnected(): boolean {
    return this.parentElement !== null
  }
  get firstElementChild(): FakeElement | undefined {
    return this.children[0]
  }
  get lastElementChild(): FakeElement | undefined {
    return this.children.at(-1)
  }
  get nextElementSibling(): FakeElement | undefined {
    return this.parentElement?.children[this.parentElement.children.indexOf(this) + 1]
  }
  get height(): number {
    if (!this.parentElement) return HEIGHT
    return parseFloat(this.style.height) || this.children.reduce((sum, child) => sum + child.height, 0)
  }
  get top(): number {
    if (!this.parentElement) return 0
    const above = this.parentElement.children.slice(0, this.parentElement.children.indexOf(this))
    return above.reduce((sum, child) => sum + child.height, this.parentElement.top - this.parentElement.scrollTop)
  }
  getBoundingClientRect() {
    const { zoom } = FakeElement
    const y = 20 + this.top * zoom
    const height = this.height * zoom
    return { x: 10, y, top: y, bottom: y + height, width: WIDTH * zoom, height }
  }
  querySelectorAll(): FakeElement[] {
    return this.children.flatMap((child) => [child, ...child.querySelectorAll()])
  }
  insertBefore(child: FakeElement, before?: FakeElement) {
    child.parentElement = this
    this.children.splice(before ? this.children.indexOf(before) : this.children.length, 0, child)
  }
  animate(frames: { translate: string }[]) {
    this.frames = frames
  }
  removeAttribute() {}
  addEventListener(type: string, run: (event: unknown) => void) {
    this.listeners[type] = run
  }
}

function open(t: TestContext, zoom: number, tags = [6, 8]) {
  const before = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => Object.assign(globalThis, before))
  Object.assign(globalThis, { document: { createElement: () => new FakeElement() }, addEventListener: () => {} })
  FakeElement.zoom = zoom
  const root = new FakeElement()
  const dom = new DomFabric(root as any, { top: 0, bottom: 0 })
  const rows = tags.map((tag) => dom.createNode(tag, 'View', 1, { height: 100 }, {}))
  const content = dom.createNode(4, 'View', 1, {}, {})
  const list = dom.createNode(2, 'ScrollView', 1, { maintainVisibleContentPosition: { minIndexForVisible: 0 } }, {})
  const show = (heights: number[]) => {
    const sized = rows.map((row, at) => dom.cloneNodeWithNewProps(row, { height: heights[at] }))
    dom.completeRoot(1, [dom.cloneNodeWithNewChildren(list, [dom.cloneNodeWithNewChildren(content, sized)])])
  }
  show(tags.map(() => 100))
  return { dom, root, rows, show, list: root.children[0] }
}

for (const zoom of [1, 0.8, 0.5]) {
  const near = (value: number, wanted: number) => assert.ok(Math.abs(value - wanted) < 1e-6, `${value} is not ${wanted}`)

  test(`a phone drawn at ${zoom} measures views in its own points`, (t) => {
    const { dom, rows } = open(t, zoom)
    dom.getBoundingClientRect(rows[1]).forEach((value, at) => near(value, [0, 100, WIDTH, 100][at]))
  })

  test(`a phone drawn at ${zoom} gets presses in its own points`, (t) => {
    const { dom, root, list } = open(t, zoom)
    const pages: number[][] = []
    dom.registerEventHandler((_, type, event) => {
      if (type === 'topTouchStart') pages.push([event.pageX, event.pageY])
    })
    root.listeners.pointerdown({ target: list, pointerId: 1, clientX: 10 + 60 * zoom, clientY: 20 + 150 * zoom })
    near(pages[0][0], 60)
    near(pages[0][1], 150)
  })

  test(`a phone drawn at ${zoom} keeps its rows in place when one above them grows`, (t) => {
    const { list, show } = open(t, zoom)
    list.scrollTop = 120
    show([160, 100])
    near(list.scrollTop, 180)
  })

  test(`a phone drawn at ${zoom} moves a view from where it was`, (t) => {
    const { dom, list, show } = open(t, zoom)
    dom.configureNextLayoutAnimation({ duration: 0, update: { type: 'easeInEaseOut' } }, () => {})
    show([140, 100])
    const [x, y] = list.children[0].children[1].frames[0].translate.split(' ').map(parseFloat)
    near(x, 0)
    near(y, -40)
  })
}

test('the next row is measured before the previous row starts moving', (t) => {
  const { dom, list, show } = open(t, 0.8, [6, 8, 10])
  const [, first, second] = list.children[0].children
  const rect = second.getBoundingClientRect.bind(second)
  second.getBoundingClientRect = () => {
    assert.equal(first.frames.length, 0)
    return rect()
  }
  dom.configureNextLayoutAnimation({ duration: 100, update: { type: 'easeInEaseOut' } }, () => {})
  show([140, 100, 100])
})

test('fractional border box widths preserve touch and layout coordinates', (t) => {
  const { dom, root, rows } = open(t, 0.8)
  const rect = root.getBoundingClientRect.bind(root)
  root.getBoundingClientRect = () => ({ ...rect(), width: 393.375 * 0.8 })
  Object.assign(root, { ownerDocument: { defaultView: { getComputedStyle: () => ({ width: '393.375px', boxSizing: 'border-box' }) } } })
  assert.ok(Math.abs(dom.getBoundingClientRect(rows[1])[1] - 100) < 1e-6)
})
