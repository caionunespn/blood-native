import './hooks.mts'
import assert from 'node:assert/strict'
import { test } from 'node:test'

const { css } = await import('../web/css.ts')

const changed = (before: Record<string, unknown>, after: Record<string, unknown>) => {
  const old = css(before, false)
  return Object.fromEntries(Object.entries(css(after, false)).filter(([key, value]) => old[key] !== value))
}

test('a side keeps its own value when the short name changes', () => {
  assert.deepEqual(changed({ padding: 16, paddingTop: 60 }, { padding: 24, paddingTop: 60 }), {
    paddingRight: '24px',
    paddingBottom: '24px',
    paddingLeft: '24px',
  })
  assert.deepEqual(changed({ margin: 1, marginLeft: 9 }, { margin: 2, marginLeft: 9 }), {
    marginTop: '2px',
    marginRight: '2px',
    marginBottom: '2px',
  })
  assert.deepEqual(changed({ borderRadius: 4, borderTopLeftRadius: 0 }, { borderRadius: 8, borderTopLeftRadius: 0 }), {
    borderTopRightRadius: '8px',
    borderBottomRightRadius: '8px',
    borderBottomLeftRadius: '8px',
  })
  assert.deepEqual(changed({ borderWidth: 1, borderBottomWidth: 3 }, { borderWidth: 2, borderBottomWidth: 3 }), {
    borderTopWidth: '2px',
    borderRightWidth: '2px',
    borderLeftWidth: '2px',
  })
  assert.deepEqual(changed({ gap: 4, rowGap: 10 }, { gap: 8, rowGap: 10 }), { columnGap: '8px' })
})

test('the more exact name wins, in any order', () => {
  const sides = { paddingTop: '3px', paddingRight: '2px', paddingBottom: '1px', paddingLeft: '2px' }
  assert.deepEqual(css({ padding: 2, paddingVertical: 1, paddingTop: 3 }, false), sides)
  assert.deepEqual(css({ paddingTop: 3, paddingVertical: 1, padding: 2 }, false), sides)
})

test('a side falls back to the short name when its own goes away', () => {
  assert.deepEqual(changed({ padding: 16, paddingTop: 60 }, { padding: 16 }), { paddingTop: '16px' })
})

test('only a text that asks for it can be selected', () => {
  assert.deepEqual(css({ selectable: true }, true), { userSelect: 'text', webkitUserSelect: 'text' })
  assert.deepEqual(css({ selectable: null }, true), {})
  assert.deepEqual(css({ selectable: true }, false), {})
})
