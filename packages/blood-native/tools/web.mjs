import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, statSync, watch, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { BloodError, buildWasm } from './compile.mjs'
import { inRepository, syncProject, webAssetFiles } from './project.mjs'

const own = fileURLToPath(new URL('..', import.meta.url))
const packed = join(own, 'web/runtime.js')

export function bundleRuntime() {
  const { buildSync } = createRequire(import.meta.url)('esbuild')
  const { outputFiles } = buildSync({ entryPoints: [join(own, 'web/index.ts')], bundle: true, write: false, format: 'esm', target: 'es2022' })
  return outputFiles[0].text
}

const runtime = () => (inRepository ? bundleRuntime() : readFileSync(packed, 'utf8'))

const describe = (project) => JSON.parse(readFileSync(join(project.root, 'package.json'), 'utf8'))

function ownModules(project) {
  const path = join(project.root, describe(project).main ?? 'index.js')
  return existsSync(path) ? readFileSync(path, 'utf8').replace(/(['"])blood-native(\/entry)?\1/g, "'./runtime.js'") : null
}

function page(project, mode, pictures = webAssetFiles(project)) {
  const title = describe(project).name ?? 'app'
  return readFileSync(join(own, 'web/page.html'), 'utf8')
    .replace('%MODE%', ` ${mode}`)
    .replace('%TITLE%', title.replace(/[<>&]/g, ''))
    .replace('%MODULES%', ownModules(project) ? '<script type="module" src="index.js"></script>\n' : '')
    .replace('%PICTURES%', () => JSON.stringify(pictures).replace(/</g, '\\u003c'))
}

export async function exportWeb(project, out) {
  const { hash } = syncProject(project)
  mkdirSync(out, { recursive: true })
  copyFileSync(await buildWasm(project), join(out, 'app.wasm'))
  writeFileSync(join(out, 'runtime.js'), runtime())
  writeFileSync(join(out, 'index.html'), page(project, `data-version="${hash}"`))
  const modules = ownModules(project)
  if (modules) writeFileSync(join(out, 'index.js'), modules)
  for (const name of webAssetFiles(project)) cpSync(join(project.root, 'assets', name), join(out, 'assets', name))
}

export async function serveWeb(project, port, say) {
  const listeners = new Set()
  let problem = null
  let building = null
  let snapshot = { files: [], marks: [], version: Date.now() }
  const report = (error) => say(String(error?.stack ?? error))
  const scan = () => {
    try {
      const files = webAssetFiles(project)
      const marks = files.map((name) => {
        const stat = statSync(join(project.root, 'assets', name), { bigint: true, throwIfNoEntry: false })
        if (!stat) return name
        return `${name}:${stat.ino}:${stat.size}:${stat.mtimeNs}:${stat.ctimeNs}`
      })
      if (marks.length === snapshot.marks.length && marks.every((mark, at) => mark === snapshot.marks[at])) return
      snapshot = { files, marks, version: Math.max(snapshot.version + 1, Date.now()) }
      for (const listener of listeners) listener.write(pictureEvent(snapshot))
    } catch (error) {
      report(error)
    }
  }

  const build = async () => {
    const from = Date.now()
    try {
      syncProject(project)
      await buildWasm(project)
      problem = null
      say(`built in ${((Date.now() - from) / 1000).toFixed(1)} s`)
    } catch (error) {
      problem = error instanceof BloodError ? error.message : String(error?.stack ?? error)
      say(problem)
    }
    for (const listener of listeners) listener.write('data: changed\n\n')
  }

  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://localhost').pathname
    const send = (type, body, status = 200) => {
      response.writeHead(status, { 'content-type': type, 'cache-control': 'no-store' })
      response.end(body)
    }
    if (path === '/') return send('text/html; charset=utf-8', page(project, `data-live data-picture-version="${snapshot.version}"`, snapshot.files))
    if (path === '/runtime.js') return send('text/javascript', runtime())
    if (path === '/index.js') return send('text/javascript', ownModules(project) ?? '')
    if (path === '/app.wasm') {
      await building
      return problem ? send('text/plain; charset=utf-8', problem, 500) : send('application/wasm', readFileSync(join(project.work, 'app.wasm')))
    }
    if (path.startsWith('/assets/')) {
      const name = decodeURIComponent(path.slice(8))
      try {
        if (webAssetFiles(project).includes(name)) {
          const kind = name.split('.').pop().toLowerCase().replace('jpg', 'jpeg')
          return send(`image/${kind}`, readFileSync(join(project.root, 'assets', name)))
        }
      } catch (error) {
        report(error)
        return send('text/plain', 'Picture is temporarily unavailable', 503)
      }
    }
    if (path === '/events') {
      response.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store' })
      response.write(': open\n\n')
      response.write(pictureEvent(snapshot))
      listeners.add(response)
      request.on('close', () => listeners.delete(response))
      return
    }
    send('text/plain', 'Not found', 404)
  })
  await listen(server, port)
  building = build()

  let timer
  const sourceWatcher = watch(project.app, { recursive: true }, (_, name) => {
    if (!name?.endsWith('.blood')) return
    clearTimeout(timer)
    timer = setTimeout(() => (building = building.then(build)), 40)
  })
  const stopPictures = watchPictures(project, scan, report)
  scan()
  server.once('close', () => {
    sourceWatcher.close()
    clearTimeout(timer)
    stopPictures()
  })
  return server
}

function pictureEvent({ files, version }) {
  return `event: pictures\ndata: ${JSON.stringify({ files, version })}\n\n`
}

function watchPictures(project, changed, report) {
  const assets = join(project.root, 'assets')
  let watcher
  let timer
  let retry
  let closed = false
  const later = () => {
    if (closed) return
    clearTimeout(timer)
    timer = setTimeout(changed, 40)
  }
  const again = () => {
    clearTimeout(retry)
    if (!closed) retry = setTimeout(() => {
      follow()
      later()
    }, 500)
  }
  const follow = () => {
    clearTimeout(retry)
    watcher?.close()
    watcher = undefined
    if (!existsSync(assets)) return
    try {
      const next = watch(assets, { recursive: true }, later)
      watcher = next
      next.on('error', (error) => {
        if (closed || watcher !== next) return
        if (!['ENOENT', 'ENOTDIR'].includes(error.code)) report(error)
        watcher.close()
        watcher = undefined
        again()
        later()
      })
    } catch (error) {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) {
        report(error)
        again()
      }
    }
  }
  const root = watch(project.root, (_, name) => {
    if (name && name !== 'assets' && !/^app\.(json|config\.(js|cjs|mjs|ts))$/.test(name)) return
    if (!name || name === 'assets') follow()
    later()
  })
  root.on('error', report)
  follow()
  return () => {
    closed = true
    root.close()
    watcher?.close()
    clearTimeout(timer)
    clearTimeout(retry)
  }
}

function listen(server, port) {
  return new Promise((done, fail) => {
    server.once('error', (error) => {
      fail(error.code === 'EADDRINUSE' ? new Error(`Port ${port} is in use. Try --port ${port + 1}.`) : error)
    })
    server.listen(port, '127.0.0.1', done)
  })
}
