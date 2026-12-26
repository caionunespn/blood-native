import './hooks.mts'
import assert from 'node:assert/strict'
import { test, type TestContext } from 'node:test'

const { DomFabric } = await import('../web/dom.ts')

class FakeElement {
  attributes = new Map<string, string>()
  children: FakeElement[] = []
  firstElementChild = null
  style = {}
  set maxLength(value: number) {
    if (value < 0) throw new RangeError('maxLength is negative')
    this.setAttribute('maxlength', String(value))
  }
  setAttribute(name: string, value: string) {
    this.attributes.set(name, value)
  }
  removeAttribute(name: string) {
    this.attributes.delete(name)
  }
  insertBefore(child: FakeElement) {
    this.children = [child]
  }
  addEventListener() {}
}

const shown = (t: TestContext, name: string, given: Record<string, unknown>[]) => {
  const page = { document: { createElement: () => new FakeElement() }, addEventListener: () => {} }
  const before = Object.fromEntries(Object.keys(page).map((name) => [name, (globalThis as any)[name]]))
  Object.assign(globalThis, page)
  t.after(() => Object.assign(globalThis, before))
  const root = new FakeElement()
  const dom = new DomFabric(root as any, { top: 0, bottom: 0 })
  let field = dom.createNode(1, 'TextInput', 1, {}, {})
  return given.map((props) => {
    field = dom.cloneNodeWithNewProps(field, props)
    dom.completeRoot(1, [field])
    return root.children[0].attributes.get(name)
  })
}

const limits = (t: TestContext, given: (number | null)[]) => shown(t, 'maxlength', given.map((maxLength) => ({ maxLength })))

test('a field without a limit has none', (t) => {
  assert.deepEqual(limits(t, [null]), [undefined])
})

test('the limit of a field changes, goes away and comes back', (t) => {
  assert.deepEqual(limits(t, [3, 5, null, 4]), ['3', '5', undefined, '4'])
})

test('the browser knows what a field is for, until it is for nothing', (t) => {
  const purposes = ['username', 'password', 'newPassword', 'emailAddress', 'oneTimeCode', null]
  assert.deepEqual(shown(t, 'autocomplete', purposes.map((textContentType) => ({ textContentType }))), [
    'username', 'current-password', 'new-password', 'email', 'one-time-code', undefined,
  ])
})
