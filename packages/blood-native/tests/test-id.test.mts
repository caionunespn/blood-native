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
  Object.assign(globalThis, { document: { createElement: element }, addEventListener: () => {} })
  const dom = new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 })
  const view = dom.createNode(2, 'View', 1, { testID: 'save' }, {})
  dom.completeRoot(1, [view])
  assert.equal(root.children[0].attrs.get('data-testid'), 'save')
  dom.completeRoot(1, [dom.cloneNodeWithNewProps(view, { testID: null })])
  assert.equal(root.children[0].attrs.has('data-testid'), false)
})
