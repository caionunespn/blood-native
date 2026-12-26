import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

test('a checkbox is aria-checked in the browser, and goes away again', (t) => {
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
  const states = [false, true]
  const views = states.map((checked, index) => dom.createNode(index + 2, 'View', 1, { accessibilityState: { checked } }, {}))
  dom.completeRoot(1, views)
  const shown = [...root.children]
  assert.deepEqual(shown.map((child) => child.attrs.get('aria-checked')), ['false', 'true'])
  const turned = views.map((view, index) => dom.cloneNodeWithNewProps(view, { accessibilityState: { checked: !states[index] } }))
  dom.completeRoot(1, turned)
  assert.deepEqual(shown.map((child) => child.attrs.get('aria-checked')), ['true', 'false'])
  dom.completeRoot(1, turned.map((view) => dom.cloneNodeWithNewProps(view, { accessibilityState: null })))
  assert.deepEqual(shown.map((child) => child.attrs.has('aria-checked')), [false, false])
})
