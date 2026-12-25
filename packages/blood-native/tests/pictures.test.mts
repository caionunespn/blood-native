import './hooks.mts'
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'

const { Browser } = await import('../web/browser.ts')
const { DomFabric } = await import('../web/dom.ts')

class FakeElement {
  children: FakeElement[] = []
  className = ''
  firstElementChild = null
  style: Record<string, string> = {}
  attrs: Record<string, string> = {}
  setAttribute(name: string, value: string) {
    this.attrs[name] = value
  }
  removeAttribute(name: string) {
    delete this.attrs[name]
  }
  insertBefore(child: FakeElement) {
    this.children = [child]
  }
  addEventListener() {}
  querySelectorAll(selector: string): FakeElement[] {
    return this.children.flatMap((element) => [ ...(selector === '*' || element.className === selector.slice(1) ? [element] : []), ...element.querySelectorAll(selector) ])
  }
}

const shown = (t: TestContext, name: string, pictures: string[], resizeMode?: string) => {
  const page = { document: { createElement: () => new FakeElement() }, addEventListener: () => {}, matchMedia: () => ({}) }
  const before = Object.fromEntries(Object.keys(page).map((key) => [key, (globalThis as any)[key]]))
  Object.assign(globalThis, page)
  t.after(() => Object.assign(globalThis, before))
  const root = new FakeElement()
  const dom = new DomFabric(root as any, { top: 0, bottom: 0 })
  const source = new Browser(root as any, 0, 0, pictures).asset(name)
  dom.completeRoot(1, [dom.createNode(1, 'Image', 1, { source, resizeMode }, {})])
  return root.children[0].attrs
}

test('the browser chooses between the sharper files of a picture', (t) => {
  const pictures = ['map.png', 'map@2x.png', 'map@3x.png', 'pets/v1.dog.jpg', 'pets/v1.dog@3x.jpg', 'my dog.png', 'my dog@2x.png']
  assert.deepEqual(shown(t, 'map.png', pictures), { src: 'assets/map.png', srcset: 'assets/map.png 1x, assets/map@2x.png 2x, assets/map@3x.png 3x' })
  assert.deepEqual(shown(t, 'pets/v1.dog.jpg', pictures), { src: 'assets/pets/v1.dog.jpg', srcset: 'assets/pets/v1.dog.jpg 1x, assets/pets/v1.dog@3x.jpg 3x' })
  assert.deepEqual(shown(t, 'my dog.png', pictures), { src: 'assets/my dog.png', srcset: 'assets/my%20dog.png 1x, assets/my%20dog@2x.png 2x' })
})

test('a picture without a sharper file is shown as it is', (t) => {
  assert.deepEqual(shown(t, 'map.png', ['map.png', 'bigmap@2x.png']), { src: 'assets/map.png' })
})

test('a centered picture is drawn from the file that has its size', (t) => {
  assert.deepEqual(shown(t, 'map.png', ['map.png', 'map@2x.png'], 'center'), { src: 'assets/map.png' })
})

test('a live picture updates its files and keeps the same mounted view', (t) => {
  const page = { document: { createElement: () => new FakeElement() }, addEventListener: () => {}, matchMedia: () => ({}) }
  const before = Object.fromEntries(Object.keys(page).map((key) => [key, (globalThis as any)[key]]))
  Object.assign(globalThis, page)
  t.after(() => Object.assign(globalThis, before))
  const root = new FakeElement()
  const files = ['my dog.png']
  const dom = new DomFabric(root as any, { top: 0, bottom: 0 }, { files, version: 1 })
  const source = new Browser(root as any, 0, 0, files).asset('my dog.png')
  const picture = dom.createNode(1, 'Image', 1, { source }, {})
  dom.completeRoot(1, [picture])
  const element = root.children[0]
  assert.equal(element.attrs.src, 'assets/my%20dog.png?1')
  dom.refreshPictures(['my dog.png', 'my dog@2x.png'], 2)
  assert.equal(root.children[0], element)
  assert.deepEqual(element.attrs, { src: 'assets/my%20dog.png?2', srcset: 'assets/my%20dog.png?2 1x, assets/my%20dog%402x.png?2 2x' })
  dom.refreshPictures(['my dog.png'], 3)
  assert.deepEqual(element.attrs, { src: 'assets/my%20dog.png?3' })
  const icon = dom.cloneNodeWithNewProps(picture, { tintColor: 0xffc4122f })
  dom.completeRoot(1, [icon])
  assert.equal(element.style.maskImage, 'image-set(url("assets/my%20dog.png?3") 1x)')
  dom.refreshPictures(['my dog.png'], 4)
  assert.equal(element.style.maskImage, 'image-set(url("assets/my%20dog.png?4") 1x)')
  const remote = dom.cloneNodeWithNewProps(icon, { tintColor: null, source: [{ uri: 'https://example.com/photo.png' }] })
  dom.completeRoot(1, [remote])
  dom.refreshPictures(['my dog.png'], 5)
  assert.deepEqual(element.attrs, { src: 'https://example.com/photo.png' })
})

test('live pictures preserve direct URLs and explicit sources, including header pictures', (t) => {
  const page = { document: { createElement: () => new FakeElement() }, addEventListener: () => {}, matchMedia: () => ({}) }
  const before = Object.fromEntries(Object.keys(page).map((key) => [key, (globalThis as any)[key]]))
  Object.assign(globalThis, page)
  t.after(() => Object.assign(globalThis, before))
  const root = new FakeElement()
  const files = ['my dog.png']
  const dom = new DomFabric(root as any, { top: 0, bottom: 0 }, { files, version: 1 })
  const browser = new Browser(root as any, 0, 0, files)
  const bundled = dom.createNode(1, 'Image', 1, { source: browser.asset('my dog.png') }, {})
  dom.completeRoot(1, [bundled])
  const element = root.children[0]
  element.className = 'bn-part bn-right'
  dom.refreshPictures(['my dog.png', 'my dog@2x.png'], 1)
  assert.equal(element.attrs.srcset, 'assets/my%20dog.png?1 1x, assets/my%20dog%402x.png?1 2x')
  dom.refreshPictures(['my dog.png'], 2)
  assert.deepEqual(element.attrs, { src: 'assets/my%20dog.png?2' })
  const sources = [{ uri: 'assets/my%20dog.png?rev=1', scale: 1 }, { uri: 'assets/custom.png?rev=1', scale: 2 }]
  dom.completeRoot(1, [dom.cloneNodeWithNewProps(bundled, { source: sources })])
  assert.deepEqual(element.attrs, { src: sources[0].uri, srcset: 'assets/my%20dog.png?rev=1 1x, assets/custom.png?rev=1 2x' })
  dom.refreshPictures(['my dog.png', 'my dog@2x.png'], 3)
  assert.deepEqual(element.attrs, { src: sources[0].uri, srcset: 'assets/my%20dog.png?rev=1 1x, assets/custom.png?rev=1 2x' })
  dom.completeRoot(1, [dom.cloneNodeWithNewProps(bundled, { source: [{ uri: 'assets/my%20dog.png' }] })])
  assert.deepEqual(element.attrs, { src: 'assets/my%20dog.png' })
})
