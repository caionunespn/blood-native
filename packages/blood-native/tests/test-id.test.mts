import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

test('a test id is data-testid in the browser, and goes away again', (t) => {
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
  Object.assign(globalThis, { document: { createElement: element, createElementNS: (_: string, tagName: string) => element(tagName) }, addEventListener: () => {} })
  const dom = new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 })
  const views = ['View', 'RNSVGGroup'].map((name, index) => dom.createNode(index + 2, name, 1, { testID: name }, {}))
  dom.completeRoot(1, views)
  const shown = [...root.children]
  assert.deepEqual(shown.map((child) => child.attrs.get('data-testid')), ['View', 'RNSVGGroup'])
  dom.completeRoot(1, views.map((view) => dom.cloneNodeWithNewProps(view, { testID: null })))
  assert.deepEqual(shown.map((child) => child.attrs.has('data-testid')), [false, false])
})
