import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

test('a view takes a finger outside of it in the browser, until its area goes away', (t) => {
  const element = () => ({
    style: { props: new Map<string, string>(), setProperty(name: string, value: string) { this.props.set(name, value) } },
    children: [],
    attrs: new Map<string, string>(),
    setAttribute(name: string, value: string) { this.attrs.set(name, value) },
    removeAttribute(name: string) { this.attrs.delete(name) },
  })
  const root = {
    addEventListener() {},
    children: [] as ReturnType<typeof element>[],
    get firstElementChild() { return this.children[0] },
    insertBefore(child: ReturnType<typeof element>) { this.children = [child] },
  }
  const previous = { document: globalThis.document, addEventListener: globalThis.addEventListener }
  t.after(() => { Object.assign(globalThis, previous) })
  Object.assign(globalThis, { document: { createElement: element }, addEventListener: () => {} })
  const dom = new DomFabric(root as unknown as HTMLElement, { top: 0, bottom: 0 })
  let view = dom.createNode(2, 'View', 1, { hitSlop: 12 }, {})
  const shown = (props: Record<string, unknown>) => {
    view = dom.cloneNodeWithNewProps(view, props)
    dom.completeRoot(1, [view])
    const [{ attrs, style }] = root.children
    return [attrs.has('data-press-area'), style.props.get('--press-area')]
  }
  assert.deepEqual(shown({}), [true, '-12px'])
  assert.deepEqual(shown({ hitSlop: 8 }), [true, '-8px'])
  assert.deepEqual(shown({ hitSlop: null }), [false, ''])
})
