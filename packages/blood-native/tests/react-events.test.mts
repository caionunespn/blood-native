import './hooks.mts'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { FakeFabric } from './fake-native.mts'

const fabric = new FakeFabric()
const scope = globalThis as unknown as Record<string, unknown>
scope.__DEV__ = true
scope.nativeFabricUIManager = fabric
scope.requestAnimationFrame = (frame: () => void) => setTimeout(frame, 4)

const { getFabricUIManager } = await import('./react-native.mts')
await import('../src/react-events-preload.ts')

const heard: string[] = []
const reactHandler = (handle: unknown, type: string) => {
  heard.push(`react:${(handle as { name?: string }).name ?? 'view'}:${type}`)
}

const manager = getFabricUIManager() as { registerEventHandler: (handler: typeof reactHandler) => void }
manager.registerEventHandler(reactHandler)
assert.equal(fabric.handler, reactHandler)

const { Handle } = await import('../src/fabric.ts')
await import('../src/index.ts')

test('React events still arrive when React loads before Blood Native', () => {
  const blood = new Handle(12, (slot, type) => heard.push(`blood:${slot}:${type}`))
  fabric.handler!({ name: 'list' }, 'topScroll', {})
  fabric.handler!(blood, 'topTouchEnd', {})
  assert.deepEqual(heard, ['react:list:topScroll', 'blood:12:topTouchEnd'])
})

test('a React handler registered after Blood Native still receives its events', () => {
  const next = (handle: unknown, type: string) => heard.push(`next:${(handle as { name?: string }).name}:${type}`)
  manager.registerEventHandler(next)
  fabric.handler!({ name: 'button' }, 'topPress', {})
  assert.deepEqual(heard.at(-1), 'next:button:topPress')
})

test('Metro runs the preload before the existing pre-main modules', () => {
  const folder = mkdtempSync(join(tmpdir(), 'blood-native-metro-'))
  try {
    const require = createRequire(import.meta.url)
    const { withBloodNative } = require('../metro.js')
    process.argv.push('bundle')
    let config
    try {
      config = withBloodNative({
        projectRoot: folder,
        serializer: { getModulesRunBeforeMainModule: () => ['existing-module'] },
      })
    } finally {
      process.argv.pop()
    }
    const modules = config.serializer.getModulesRunBeforeMainModule('index.js')
    assert.equal(modules[0], require.resolve('../src/react-events-preload.ts'))
    assert.ok(existsSync(modules[0]))
    assert.deepEqual(modules.slice(1), ['existing-module'])
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
})
