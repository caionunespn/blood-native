import assert from 'node:assert/strict'
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync, statSync } from 'node:fs'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import type { AddressInfo } from 'node:net'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as wait } from 'node:timers/promises'
import { assetFiles, openProject, repository, webAssetFiles } from '../tools/project.mjs'
import { serveWeb } from '../tools/web.mjs'

test('the web server follows pictures without compiling the app again', { timeout: 30000 }, async (t) => {
  const root = mkdtempSync(join(tmpdir(), 'blood-pictures-'))
  cpSync(join(repository, 'examples/counter/src'), join(root, 'src'), { recursive: true })
  writeFileSync(join(root, 'package.json'), '{"name":"pictures"}')
  writeFileSync(join(root, 'build'), "require('node:fs').writeFileSync(process.argv.at(-1), 'compiled')")
  for (const name of ['BLOOD', 'BLOOD_CC', 'BLOOD_WASM_LD']) {
    const before = process.env[name]
    process.env[name] = process.execPath
    t.after(() => {
      if (before === undefined) delete process.env[name]
      else process.env[name] = before
    })
  }
  const project = openProject(root)
  const logs: string[] = []
  const server = await serveWeb(project, 0, (line: string) => logs.push(line))
  const controller = new AbortController()
  t.after(async () => {
    controller.abort()
    server.closeAllConnections()
    server.close()
    await once(server, 'close')
    rmSync(root, { recursive: true, force: true })
  })
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`
  const response = await fetch(url + '/app.wasm')
  assert.equal(response.status, 200)
  await response.arrayBuffer()
  const binary = join(project.work, 'app.wasm')
  const builtAt = statSync(binary).mtimeMs
  const builds = logs.length
  assert.equal(builds, 1)
  const stream = (await fetch(url + '/events', { signal: controller.signal })).body!.getReader()
  const decoder = new TextDecoder()
  let pending = ''
  async function pictures(files: string[]) {
    const deadline = AbortSignal.timeout(5000)
    while (true) {
      const at = pending.indexOf('\n\n')
      if (at >= 0) {
        const event = pending.slice(0, at)
        pending = pending.slice(at + 2)
        if (!event.startsWith('event: pictures\n')) continue
        const data = JSON.parse(event.split('\ndata: ')[1])
        if (JSON.stringify(data.files) === JSON.stringify(files)) return data.version
        continue
      }
      const next = await Promise.race([
        stream.read(),
        once(deadline, 'abort').then(() => { throw new Error('Did not receive pictures: ' + files.join(', ')) }),
      ])
      assert.ok(!next.done)
      pending += decoder.decode(next.value, { stream: true })
    }
  }
  const store = join(root, 'assets')
  const a = join(store, 'a.png')
  const first = await pictures([])
  mkdirSync(store)
  writeFileSync(a, 'first')
  const added = await pictures(['a.png'])
  assert.notEqual(added, first)
  assert.equal(await (await fetch(url + '/assets/a.png')).text(), 'first')
  writeFileSync(a, 'second')
  const edited = await pictures(['a.png'])
  assert.notEqual(edited, added)
  assert.equal(await (await fetch(url + '/assets/a.png')).text(), 'second')
  writeFileSync(join(store, 'notes.txt'), 'not a picture')
  await wait(200)
  const current = (await (await fetch(url)).text()).match(/data-picture-version="(\d+)"/)![1]
  assert.equal(Number(current), edited)
  const reconnect = new AbortController()
  const connection = (await fetch(url + '/events', { signal: reconnect.signal })).body!.getReader()
  let initial = ''
  while (!initial.includes('event: pictures\n') || !initial.endsWith('\n\n')) {
    const chunk = await connection.read()
    assert.ok(!chunk.done)
    initial += decoder.decode(chunk.value)
  }
  reconnect.abort()
  assert.deepEqual(JSON.parse(initial.split('\ndata: ')[1]), { files: ['a.png'], version: edited })
  mkdirSync(join(root, 'app.json'))
  writeFileSync(a, 'temporarily unreadable inventory')
  await wait(200)
  assert.throws(() => webAssetFiles(project))
  assert.ok(logs.some((line) => /EISDIR/.test(line)))
  const page = await fetch(url)
  assert.equal(page.status, 200)
  assert.match(await page.text(), new RegExp(`data-picture-version="${edited}"`))
  rmSync(join(root, 'app.json'), { recursive: true })
  writeFileSync(a, 'recovered')
  const recovered = await pictures(['a.png'])
  assert.notEqual(recovered, edited)
  assert.equal(await (await fetch(url + '/assets/a.png')).text(), 'recovered')
  rmSync(store, { recursive: true })
  await pictures([])
  mkdirSync(store)
  writeFileSync(a, 'third')
  await pictures(['a.png'])
  assert.equal(await (await fetch(url + '/assets/a.png')).text(), 'third')
  writeFileSync(join(store, 'my dog.png'), 'encoded name')
  await pictures(['a.png', 'my dog.png'])
  assert.equal(await (await fetch(url + '/assets/my%20dog.png?rev=1')).text(), 'encoded name')
  await wait(100)
  assert.equal(logs.filter(line => line.startsWith('built in ')).length, builds)
  assert.equal(statSync(binary).mtimeMs, builtAt)
})

test('an invalid asset directory is not an empty build inventory', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'blood-bad-pictures-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  writeFileSync(join(root, 'assets'), 'not a directory')
  assert.throws(() => assetFiles({ root }), { code: 'ENOTDIR' })
  assert.throws(() => webAssetFiles({ root }), { code: 'ENOTDIR' })
  rmSync(join(root, 'assets'))
  assert.deepEqual(assetFiles({ root }), [])
  assert.deepEqual(webAssetFiles({ root }), [])
})

test('a literal backslash does not create a missing subfolder in the preview', { skip: process.platform === 'win32' }, (t) => {
  const root = mkdtempSync(join(tmpdir(), 'blood-picture-path-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  mkdirSync(join(root, 'assets'))
  writeFileSync(join(root, 'assets', 'a\\b.png'), 'picture')
  writeFileSync(join(root, 'assets', 'c.png'), 'picture')
  assert.deepEqual(webAssetFiles({ root }), ['c.png'])
})
