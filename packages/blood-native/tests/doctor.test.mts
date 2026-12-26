import assert from 'node:assert/strict'
import childProcess from 'node:child_process'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { syncBuiltinESMExports } from 'node:module'
import { tmpdir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { test } from 'node:test'
import { examine } from '../tools/doctor.mjs'
import { findJdk, jdkVersion } from '../tools/toolchain.mjs'

const folder = () => mkdtempSync(join(tmpdir(), 'blood-native-doctor-'))

const JAVA = process.platform === 'win32' ? 'java.exe' : 'java'

const scripts = new Set<string>()

function runScriptsWithNode() {
  const { spawnSync, execFileSync } = childProcess
  const withNode = (run: Function) => (command: string, args: string[], options: object) =>
    scripts.has(command) ? run(process.execPath, [command, ...args], options) : run(command, args, options)
  Object.assign(childProcess, { spawnSync: withNode(spawnSync), execFileSync: withNode(execFileSync) })
  syncBuiltinESMExports()
}

if (process.platform === 'win32') runScriptsWithNode()

const script = (path: string, body: string) => {
  scripts.add(path)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `#!${process.execPath}\n${body}\n`)
  chmodSync(path, 0o755)
}

const clean = (text: string) => text.replace(/\x1b\[\d+m/g, '')

const setEnv = (values: Record<string, string | undefined>) => {
  const saved: Record<string, string | undefined> = {}
  for (const [key, value] of Object.entries(values)) {
    saved[key] = process.env[key]
    if (value === undefined) delete process.env[key]
    else process.env[key] = value
  }
  return () => {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]
      else process.env[key] = value
    }
  }
}

const java = (root: string, folderName: string, version: string) => {
  const path = join(root, folderName, 'bin', JAVA)
  script(path, `if (process.argv[2] === '--version') console.log('${version}')\nelse process.exit(1)`)
  return path
}

const fakeTools = (root: string) => {
  const blood = join(root, 'blood')
  script(blood, 'console.log("blood 0.0.23 test")')
  const clang = join(root, 'clang')
  script(clang, 'console.log("wasm32")')
  const linker = join(root, 'wasm-ld')
  script(linker, '')
  const wasm2js = join(root, 'wasm2js')
  script(wasm2js, '')
  return { BLOOD: blood, BLOOD_CC: clang, BLOOD_WASM_LD: linker, BLOOD_WASM2JS: wasm2js }
}

test('findJdk prefers JAVA_HOME over java on PATH', () => {
  const root = folder()
  const home = java(root, 'jdk', 'openjdk 21.0.1 2025-10-21')
  const path = join(root, 'bin')
  script(join(path, JAVA), 'console.log("openjdk 17.0.1")')
  const restore = setEnv({ JAVA_HOME: join(root, 'jdk'), PATH: path })
  try {
    assert.equal(findJdk(), home)
  } finally {
    restore()
  }
})

test('findJdk falls back to java on PATH', () => {
  const root = folder()
  const path = join(root, 'bin')
  const bin = join(path, JAVA)
  script(bin, 'console.log("openjdk 17.0.1")')
  const restore = setEnv({ JAVA_HOME: undefined, PATH: path })
  try {
    assert.equal(findJdk(), bin)
  } finally {
    restore()
  }
})

test('findJdk skips a non-runnable java earlier on PATH', () => {
  const root = folder()
  const first = join(root, 'first')
  mkdirSync(first)
  writeFileSync(join(first, JAVA), 'not executable')
  const second = join(root, 'second')
  const bin = join(second, JAVA)
  script(bin, 'console.log("openjdk 17.0.1")')
  const restore = setEnv({ JAVA_HOME: undefined, PATH: `${first}${delimiter}${second}` })
  try {
    assert.equal(findJdk(), bin)
  } finally {
    restore()
  }
})

test('findJdk reads a legacy java version from stderr', () => {
  const root = folder()
  const path = join(root, 'bin')
  const bin = join(path, JAVA)
  script(bin, `if (process.argv[2] === '-version') console.error('openjdk version "1.8.0_402"')
else process.exit(1)`)
  const restore = setEnv({ JAVA_HOME: undefined, PATH: path })
  try {
    assert.equal(findJdk(), bin)
  } finally {
    restore()
  }
})

test('findJdk skips a java stub that does not run', () => {
  const root = folder()
  const path = join(root, 'bin')
  script(join(path, JAVA), 'console.error("Unable to locate a Java Runtime.")\nprocess.exitCode = 1')
  const restore = setEnv({ JAVA_HOME: join(root, 'missing'), PATH: path })
  try {
    assert.equal(findJdk(), null)
  } finally {
    restore()
  }
})

test('doctor reports a JDK and does not fail without one', () => {
  const root = folder()
  const tools = fakeTools(root)
  const empty = join(root, 'empty')
  mkdirSync(empty)
  const restoreMissing = setEnv({ ...tools, JAVA_HOME: undefined, PATH: empty })
  const missing: string[] = []
  try {
    assert.equal(examine((line: string) => void missing.push(line)), true)
  } finally {
    restoreMissing()
  }
  assert.match(clean(missing.join('\n')), /^later\s+JDK\s+needed for `npx expo run:android`/m)

  const home = java(root, 'jdk', 'openjdk 21.0.1 2025-10-21')
  const restoreFound = setEnv({ ...tools, JAVA_HOME: join(root, 'jdk'), PATH: empty })
  const found: string[] = []
  try {
    assert.equal(examine((line: string) => void found.push(line)), true)
  } finally {
    restoreFound()
  }
  assert.ok(clean(found.join('\n')).split('\n').some((line) => /^ok\s+JDK\s+/.test(line) && line.includes(`openjdk 21.0.1 2025-10-21, ${home}`)))
})

test('jdkVersion skips diagnostic lines before the version', () => {
  const root = folder()
  const path = join(root, 'bin')
  const bin = join(path, JAVA)
  script(bin, `if (process.argv[2] !== '--version') process.exit(1)
console.log('Picked up JAVA_TOOL_OPTIONS: -Xmx1g')
console.log('Listening for transport dt_socket at address: 1234')
console.log('openjdk 21.0.1 2025-10-21')`)
  assert.equal(jdkVersion(bin), 'openjdk 21.0.1 2025-10-21')
})

test('findJdk skips a java probe that hangs', () => {
  const root = folder()
  const path = join(root, 'bin')
  script(join(path, JAVA), 'setTimeout(() => {}, 15000)')
  const restore = setEnv({ JAVA_HOME: undefined, PATH: path })
  const started = Date.now()
  try {
    assert.equal(findJdk(), null)
  } finally {
    restore()
  }
  assert.ok(Date.now() - started < 10000)
})

test('doctor treats a java probe failure as missing', () => {
  const root = folder()
  const tools = fakeTools(root)
  const home = join(root, 'jdk')
  const path = join(home, 'bin', JAVA)
  const state = join(root, 'probed')
  script(path, `const { existsSync, writeFileSync } = require('node:fs')
if (process.argv[2] !== '--version' || existsSync(${JSON.stringify(state)})) process.exit(1)
writeFileSync(${JSON.stringify(state)}, '')
console.log('openjdk 21.0.1 2025-10-21')`)
  const empty = join(root, 'empty')
  mkdirSync(empty)
  const restore = setEnv({ ...tools, JAVA_HOME: home, PATH: empty })
  const lines: string[] = []
  try {
    assert.equal(examine((line: string) => void lines.push(line)), true)
  } finally {
    restore()
  }
  assert.ok(existsSync(state))
  assert.match(clean(lines.join('\n')), /^later\s+JDK\s+needed for `npx expo run:android`/m)
})
