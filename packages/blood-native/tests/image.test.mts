import './hooks.mts'
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

const page = (t: TestContext) => {
  const element = (tagName: string) => ({
    tagName,
    style: {} as Record<string, string>,
    children: [],
    attrs: new Map<string, string>(),
    setAttribute(name: string, value: string) { this.attrs.set(name, value) },
    removeAttribute(name: string) { this.attrs.delete(name) },
  })
  const root = {
    addEventListener() {},
    children: [] as ReturnType<typeof element>[],
    get firstElementChild() { return this.children[0] },
    insertBefore(child: ReturnType<typeof element>) { this.children.push(child) },
  }
  const previous = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => { Object.assign(globalThis, previous) })
  Object.assign(globalThis, { document: { createElement: element }, addEventListener: () => {} })
  return { root, dom: new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 }) }
}

test('a picture can change to center and back without changing its source', (t) => {
  const { root, dom } = page(t)
  let picture = dom.createNode(2, 'Image', 1, { source: [{ uri: 'photo.jpg' }] }, {})
  dom.completeRoot(1, [picture])
  const image = root.children[0]
  for (const [resizeMode, fit] of [['center', 'scale-down'], ['cover', 'cover'], ['stretch', 'fill'], ['contain', 'contain']]) {
    picture = dom.cloneNodeWithNewProps(picture, { resizeMode })
    dom.completeRoot(1, [picture])
    assert.equal(image.style.objectFit, fit)
    assert.equal(image.tagName, 'img')
    assert.equal(image.attrs.get('src'), 'photo.jpg')
  }
  dom.completeRoot(1, [dom.cloneNodeWithNewProps(picture, { source: null })])
  assert.equal(image.attrs.has('src'), false)
})

test('a tinted picture is a mask over its color, and a picture again without it', (t) => {
  const { root, dom } = page(t)
  const source = [{ uri: 'assets/home.png', scale: 1 }, { uri: 'assets/home@2x.png', scale: 2 }]
  let picture = dom.createNode(2, 'Image', 1, { source, resizeMode: 'contain', tintColor: 0xffc4122f }, {})
  dom.completeRoot(1, [picture])
  const image = root.children[0]
  assert.equal(image.attrs.has('src'), false)
  assert.equal(image.attrs.has('srcset'), false)
  assert.equal(image.style.maskImage, 'image-set(url("assets/home.png") 1x, url("assets/home@2x.png") 2x)')
  assert.equal(image.style.maskSize, 'contain')
  assert.equal(image.style.backgroundColor, 'rgba(196,18,47,1)')

  picture = dom.cloneNodeWithNewProps(picture, { tintColor: 0xffffffff })
  dom.completeRoot(1, [picture])
  assert.equal(image.style.backgroundColor, 'rgba(255,255,255,1)')
  assert.equal(image.attrs.has('src'), false)

  dom.completeRoot(1, [dom.cloneNodeWithNewProps(picture, { tintColor: null })])
  assert.equal(image.attrs.get('src'), 'assets/home.png')
  assert.equal(image.attrs.get('srcset'), 'assets/home.png 1x, assets/home@2x.png 2x')
  assert.equal(image.style.maskImage, '')
  assert.equal(image.style.backgroundColor, '')
})

test('icon URIs stay inside the CSS string', (t) => {
  const { root, dom } = page(t)
  const source = [{ uri: 'assets/a"b\\c\nd.png' }]
  dom.completeRoot(1, [dom.createNode(2, 'Image', 1, { source, tintColor: 0xffc4122f }, {})])
  assert.equal(root.children[0].style.maskImage, 'image-set(url("assets/a\\"b\\\\c\\a d.png") 1x)')
})
