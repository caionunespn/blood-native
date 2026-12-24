import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { createApp } from '../tools/create.mjs'
import { TESTED_BLOOD } from '../tools/toolchain.mjs'
import { assetFiles, openProject, repository, syncProject } from '../tools/project.mjs'
import { describeTests } from '../tools/test.mjs'
import { exportWeb } from '../tools/web.mjs'

const folder = () => mkdtempSync(join(tmpdir(), 'blood-native-'))

test('new writes an app with its own names', () => {
  const root = join(folder(), 'My First App')
  createApp(root, { install: false, say() {} })
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  const { expo } = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'))
  assert.equal(manifest.name, 'my-first-app')
  assert.equal(expo.name, 'My First App')
  assert.equal(expo.ios.bundleIdentifier, 'com.example.myfirstapp')
  assert.equal(expo.android.package, 'com.example.myfirstapp')
  assert.ok(existsSync(join(root, '.gitignore')))
  assert.ok(existsSync(join(root, 'src/main.blood')))
  assert.ok(!existsSync(join(root, 'LICENSE')))
  assert.throws(() => createApp(root, { install: false, say() {} }), /is not empty/)
})

test('new writes ids that both systems allow', () => {
  for (const [name, id] of [['2048', 'app2048'], ['switch', 'appswitch']]) {
    const root = join(folder(), name)
    createApp(root, { install: false, say() {} })
    const { expo } = JSON.parse(readFileSync(join(root, 'app.json'), 'utf8'))
    assert.equal(expo.name, name)
    assert.equal(expo.slug, name)
    assert.equal(expo.scheme, id)
    assert.equal(expo.ios.bundleIdentifier, `com.example.${id}`)
    assert.equal(expo.android.package, `com.example.${id}`)
  }
})

test('the hash follows the sources, not the tests', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || /src\/.*\.blood$/.test(path) })
  const project = openProject(root)
  const first = syncProject(project)
  assert.equal(first.keeps, true)
  assert.equal(syncProject(project).hash, first.hash)
  writeFileSync(join(root, 'src/more.blood'), 'namespace app\n\npub fn more() -> u32 { 1 }\n')
  assert.notEqual(syncProject(project).hash, first.hash)
})

test('a test that does not compile shows what the compiler says', () => {
  const refusal = '[check] rejected dot_call: tapp (app.a tap counts) at src/main.blood:32:5 (expr 12)\n   |\n32 |     t.tapp("more")'
  const report = { choices: [{ name: 'app.a tap counts', refusal, observation: null }], passed: 0, failed: 0, refused: 1 }
  const text = describeTests(report).replace(/\x1b\[\d+m/g, '')
  assert.equal(text, `✗ a tap counts\n    ${refusal.replaceAll('\n', '\n    ')}\n\n0 passed, 1 failed`)
})

test('a wrong engine name is refused', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || /src\/.*\.blood$/.test(path) })
  const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
  writeFileSync(join(root, 'package.json'), JSON.stringify({ ...manifest, 'blood-native': { engine: 'wasm' } }))
  assert.throws(() => openProject(root), /auto, native or javascript/)
})

test('an app says which Blood it needs', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || /src\/.*\.blood$/.test(path) })
  const toolchain = () => {
    syncProject(openProject(root))
    return /toolchain: "([^"]+)"/.exec(readFileSync(join(root, 'workspace.blood'), 'utf8'))?.[1]
  }
  const choose = (blood: string) => {
    const path = join(root, 'package.json')
    writeFileSync(path, JSON.stringify({ ...JSON.parse(readFileSync(path, 'utf8')), 'blood-native': { blood } }))
  }
  assert.equal(toolchain(), TESTED_BLOOD)
  choose('1.2.3')
  assert.equal(toolchain(), '1.2.3')
  choose('latest')
  assert.throws(toolchain, /"blood" must be a version such as/)
})

test('pictures go into the app, its icons do not', () => {
  const root = folder()
  cpSync(join(repository, 'template'), root, { recursive: true, filter: (path) => !/\.blood(-native)?$/.test(path) || /src\/.*\.blood$/.test(path) })
  writeFileSync(join(root, 'assets/cat.png'), '')
  writeFileSync(join(root, 'assets/cat@2x.png'), '')
  assert.deepEqual(assetFiles(openProject(root)), ['cat.png'])
})

test('an exported page names the sources it was made from', async () => {
  const project = openProject(join(repository, 'template'))
  const out = folder()
  await exportWeb(project, out)
  const { hash } = syncProject(project)
  assert.ok(existsSync(join(out, 'app.wasm')))
  assert.ok(readFileSync(join(out, 'index.html'), 'utf8').includes(`<html lang="en" data-version="${hash}">`))
})

test('test results name the test, the line and what was compared', () => {
  const seen = { stop: 'Complete', detail: '', stdout: '', stderr: '' }
  const detail = 'blood failure: assert failed in app:app.a tap counts#ee26 (src/main_tests.blood:6)\n"1" != "2"\n'
  const report = {
    choices: [
      { name: 'app.zero at first', refusal: '', observation: seen },
      { name: 'app.a tap counts', refusal: '', observation: { ...seen, stop: 'Failed', detail } },
    ],
    passed: 1,
    failed: 1,
  }
  const text = describeTests(report).replace(/\x1b\[\d+m/g, '')
  assert.equal(text, '✓ zero at first\n✗ a tap counts\n    src/main_tests.blood:6\n    "1" != "2"\n\n1 passed, 1 failed')
})

const web = (port: string) => {
  const command = join(repository, 'packages/blood-native/bin/blood-native.mjs')
  return spawnSync(process.execPath, [command, 'web', '--project', join(repository, 'template'), '--port', port], { encoding: 'utf8', timeout: 10000 })
}

test('web ends when its port is in use', async () => {
  const other = createServer().listen(0, '127.0.0.1')
  await once(other, 'listening')
  const { port } = other.address() as AddressInfo
  const { status, stdout, stderr } = web(String(port))
  other.close()
  assert.equal(status, 1)
  assert.equal(stdout, '')
  assert.equal(stderr, `Port ${port} is in use. Try --port ${port + 1}.\n`)
})

test('web refuses a port that is not a port', () => {
  for (const port of ['abc', '0', '65536', '48.5']) {
    const { status, stderr } = web(port)
    assert.equal(status, 1)
    assert.equal(stderr, `--port must be a number from 1 to 65535, and is "${port}".\n`)
  }
})

const bin = join(repository, 'packages/blood-native/bin/blood-native.mjs')

const runBin = (args: string[], options?: { cwd?: string }) =>
  spawnSync(process.execPath, [bin, ...args], { encoding: 'utf8', timeout: 10000, ...options })

test('--version and -v print the version from the package', () => {
  const { version } = JSON.parse(readFileSync(join(repository, 'packages/blood-native/package.json'), 'utf8'))
  for (const flag of ['--version', '-v']) {
    const { status, stdout } = runBin([flag])
    assert.equal(status, 0)
    assert.equal(stdout.trim(), version)
  }
})

test('--help and -h print the help', () => {
  for (const flag of ['--help', '-h']) {
    const { status, stdout } = runBin([flag])
    assert.equal(status, 0)
    assert.ok(stdout.includes('blood-native new <folder>'))
  }
})

test('help after a command prints the help', () => {
  for (const args of [['web', '--help'], ['new', '-h'], ['web', '-h']]) {
    const { status, stdout } = runBin(args)
    assert.equal(status, 0)
    assert.ok(stdout.includes('blood-native new <folder>'))
  }
})

test('test keeps handing its options over', () => {
  for (const flag of ['--help', '-h', '--version', '-v']) {
    const { status, stdout } = runBin(['test', flag], { cwd: folder() })
    assert.equal(stdout, '')
    assert.notEqual(status, 0)
  }
})
