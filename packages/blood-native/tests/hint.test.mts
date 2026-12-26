import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

test('a hint describes a view in the browser until it is taken away', (t) => {
  class Element {
    children: Element[] = []
    style = {}
    attrs = new Map<string, string>()
    setAttribute(name: string, value: string) { this.attrs.set(name, value) }
    removeAttribute(name: string) { this.attrs.delete(name) }
    insertBefore(child: Element) { this.children.push(child) }
    get firstElementChild() { return this.children[0] }
    addEventListener() {}
  }
  const previous = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => { Object.assign(globalThis, previous) })
  Object.assign(globalThis, { document: { createElement: () => new Element() }, addEventListener: () => {} })
  const root = new Element()
  const dom = new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 })
  const props = { accessible: true, collapsable: false, accessibilityRole: 'button', accessibilityLabel: 'Ada', accessibilityHint: 'Opens the page of this person' }
  const person = dom.createNode(2, 'View', 1, props, {})
  dom.completeRoot(1, [person])
  const { attrs } = root.firstElementChild
  assert.equal(attrs.get('aria-label'), 'Ada')
  assert.equal(attrs.get('aria-description'), 'Opens the page of this person')
  dom.completeRoot(1, [dom.cloneNodeWithNewProps(person, { accessibilityHint: null })])
  assert.equal(attrs.get('aria-label'), 'Ada')
  assert.equal(attrs.has('aria-description'), false)
})
