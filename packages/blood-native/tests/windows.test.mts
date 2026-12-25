import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test, type TestContext } from 'node:test'
import { findBlood, findJdk, findWasmTools, wasmEnvironment } from '../tools/toolchain.mjs'

function windows(t: TestContext, env: Record<string, string | undefined>) {
  const platform = Object.getOwnPropertyDescriptor(process, 'platform')!
  const saved = { ...process.env }
  Object.defineProperty(process, 'platform', { ...platform, value: 'win32' })
  for (const [key, value] of Object.entries(env)) {
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  t.after(() => {
    Object.defineProperty(process, 'platform', platform)
    for (const key of Object.keys(env)) {
      if (saved[key] === undefined) delete process.env[key]
      else process.env[key] = saved[key]
    }
  })
}

const folder = () => mkdtempSync(join(tmpdir(), 'blood-native-windows-'))

const file = (path: string) => {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, '')
  return path
}

test('Windows finds blood.exe on PATH', (t) => {
  const root = folder()
  const blood = file(join(root, 'blood.exe'))
  windows(t, { BLOOD: undefined, PATH: root })
  assert.equal(findBlood(), blood)
})

test('Windows finds blood.exe in the home folder', (t) => {
  const home = folder()
  windows(t, { BLOOD: undefined, PATH: '', HOME: home, USERPROFILE: home })
  const second = file(join(home, '.local/bin/blood.exe'))
  assert.equal(findBlood(), second)
  const first = file(join(home, '.blood/bin/blood.exe'))
  assert.equal(findBlood(), first)
})

function answers(t: TestContext, root: string, stdout: string) {
  t.mock.method(childProcess, 'spawnSync', (command: string) => ({ status: command.startsWith(root) ? 0 : 1, stdout, stderr: '' }))
  syncBuiltinESMExports()
  t.after(() => {
    t.mock.restoreAll()
    syncBuiltinESMExports()
  })
}

test('Windows finds java.exe in JAVA_HOME and on PATH', (t) => {
  const root = folder()
  const home = file(join(root, 'jdk/bin/java.exe'))
  const onPath = file(join(root, 'path/java.exe'))
  answers(t, root, 'openjdk 21.0.1 2025-10-21')
  windows(t, { JAVA_HOME: join(root, 'jdk'), PATH: join(root, 'path') })
  assert.equal(findJdk(), home)
  delete process.env.JAVA_HOME
  assert.equal(findJdk(), onPath)
})

test('Windows finds clang.exe and wasm-ld.exe in the NDK', (t) => {
  const root = folder()
  const bin = join(root, 'toolchains/llvm/prebuilt/windows-x86_64/bin')
  const clang = file(join(bin, 'clang.exe'))
  const linker = file(join(bin, 'wasm-ld.exe'))
  answers(t, root, 'wasm32')
  windows(t, { ANDROID_NDK_HOME: root, BLOOD_CC: undefined, BLOOD_WASM_LD: undefined, PATH: '' })
  assert.deepEqual(findWasmTools(), { clang, linker })
})

test('Windows starts clang without a shell script', (t) => {
  windows(t, { BLOOD_CC: 'clang.exe', BLOOD_WASM_LD: 'wasm-ld.exe' })
  assert.equal(wasmEnvironment().BLOOD_CC, 'clang.exe')
})
