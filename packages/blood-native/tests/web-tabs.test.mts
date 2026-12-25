import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

class FakeElement {
  children: FakeElement[] = []
  className = ''
  parent: FakeElement | null = null
  textContent = ''
  inert = false
  isConnected = false
  onclick = () => {}
  attrs = new Map<string, string>()
  style = { setProperty() {} }
  get firstElementChild(): FakeElement { return this.children[0] }
  get lastElementChild(): FakeElement { return this.children[this.children.length - 1] }
  get nextElementSibling(): FakeElement | null { return this.parent!.children[this.parent!.children.indexOf(this) + 1] ?? null }
  setAttribute(name: string, value: string) { this.attrs.set(name, value) }
  removeAttribute(name: string) { this.attrs.delete(name) }
  append(...added: FakeElement[]) { this.children.push(...added) }
  appendChild(added: FakeElement) { this.children.push(added); return added }
  insertBefore(added: FakeElement) { this.appendChild(added).parent = this }
  replaceChildren(...children: FakeElement[]) { this.children = children }
  remove() {}
  addEventListener() {}
  querySelectorAll(selector: string) {
    return this.children.filter((element) => element.className === selector.slice(1))
  }
}

test('the bar in the browser shows the tab of the state and only asks for another', (t) => {
  const previous = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => { Object.assign(globalThis, previous) })
  Object.assign(globalThis, { document: { createElement: () => new FakeElement() }, addEventListener: () => {} })
  const root = new FakeElement()
  const dom = new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 })
  const sent: object[] = []
  dom.registerEventHandler((_, type, event) => { if (type === 'topTabSelected') sent.push(event) })
  const tab = (tag: number, screenKey: string, props = {}) => dom.createNode(tag, 'RNSTabsScreenIOS', 1, { screenKey, title: screenKey.toUpperCase(), ...props }, {})
  const host = dom.createNode(2, 'RNSTabsHostIOS', 1, {}, {})
  const show = (selectedScreenKey: string, ...tabs: ReturnType<typeof tab>[]) =>
    dom.completeRoot(1, [dom.cloneNodeWithNewChildrenAndProps(host, tabs, { navStateRequest: { selectedScreenKey, baseProvenance: 0 } })])
  const home = tab(4, 'home', { source: [{ uri: 'home.png', scale: 1 }], badgeValue: '3' })
  const me = tab(6, 'me')
  show('home', home, me)
  const [pages, bar] = root.children[0].children
  const closed = () => pages.children.map((page) => page.inert)
  const current = () => bar.children.map((button) => button.attrs.get('aria-current'))
  assert.deepEqual(bar.children.map((button) => button.children.map((part) => part.textContent)), [['', 'HOME', '3'], ['ME']])
  assert.deepEqual(closed(), [false, true])
  assert.deepEqual(current(), ['page', undefined])
  const [, button] = bar.children
  button.onclick()
  assert.deepEqual(sent, [{ selectedScreenKey: 'me', provenance: 1, actionOrigin: 'user' }])
  assert.deepEqual(closed(), [false, true])
  show('me', dom.cloneNodeWithNewProps(home, { badgeValue: null }), me)
  assert.deepEqual(closed(), [true, false])
  assert.deepEqual(current(), [undefined, 'page'])
  assert.equal(bar.children[1], button)
  assert.deepEqual(bar.children[0].children.map((part) => part.textContent), ['', 'HOME'])
  button.onclick()
  assert.deepEqual(sent[1], { selectedScreenKey: 'me', provenance: 2, actionOrigin: 'user' })
  show('me', dom.cloneNodeWithNewProps(home, { badgeValue: null }), me)
  dom.completeRoot(1, [dom.cloneNodeWithNewChildrenAndProps(host, [home, me], { navStateRequest: { selectedScreenKey: 'me', baseProvenance: 2 }, colorScheme: 'dark' })])
  assert.equal((bar.style as any).colorScheme, 'dark')
  dom.completeRoot(1, [dom.cloneNodeWithNewChildrenAndProps(host, [home, me], { navStateRequest: { selectedScreenKey: 'me', baseProvenance: 2 }, colorScheme: 'light' })])
  assert.equal((bar.style as any).colorScheme, 'light')
  dom.completeRoot(1, [dom.cloneNodeWithNewChildrenAndProps(host, [home, me], { navStateRequest: { selectedScreenKey: 'me', baseProvenance: 2 }, colorScheme: 'inherit' })])
  assert.equal((bar.style as any).colorScheme, '')
})

test('the open tab and its button stay when a picture file changes', (t) => {
  const before = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => { Object.assign(globalThis, before) })
  Object.assign(globalThis, { document: { createElement: () => new FakeElement() }, addEventListener: () => {} })
  const root = new FakeElement()
  const dom = new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 }, { files: ['home.png'], version: 1 })
  const home = dom.createNode(4, 'RNSTabsScreenIOS', 1, { screenKey: 'home', title: 'HOME', source: [{ uri: 'assets/home.png', scale: 1 }] }, {})
  const me = dom.createNode(6, 'RNSTabsScreenIOS', 1, { screenKey: 'me', title: 'ME', source: [{ uri: 'https://example.com/me.png' }] }, {})
  const host = dom.createNode(2, 'RNSTabsHostIOS', 1, {}, {})
  dom.completeRoot(1, [dom.cloneNodeWithNewChildrenAndProps(host, [home, me], { navStateRequest: { selectedScreenKey: 'me' } })])
  const [pages, bar] = root.children[0].children
  const [homeButton, meButton] = bar.children
  const icon = homeButton.firstElementChild
  assert.equal((icon.style as any).maskImage, 'image-set(url("assets/home.png?1") 1x)')
  dom.refreshPictures(['home.png', 'home@2x.png'], 2)
  assert.equal(homeButton.firstElementChild, icon)
  assert.equal(bar.children[0], homeButton)
  assert.equal(bar.children[1], meButton)
  assert.equal((icon.style as any).maskImage, 'image-set(url("assets/home.png?2") 1x, url("assets/home%402x.png?2") 2x)')
  assert.equal((meButton.firstElementChild.style as any).maskImage, 'image-set(url("https://example.com/me.png") 1x)')
  assert.equal(meButton.attrs.get('aria-current'), 'page')
  assert.deepEqual(pages.children.map(page => page.inert), [true, false])
})
