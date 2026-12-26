const { execFileSync } = require('node:child_process')
const { existsSync, mkdirSync, watch, writeFileSync } = require('node:fs')
const { join } = require('node:path')

const REACT_EVENTS = 'react-native/Libraries/ReactNative/FabricUIManager'

function withBloodNative(config, options = {}) {
  const root = config.projectRoot ?? process.cwd()
  const work = join(root, '.blood-native')
  const development = join(work, 'app.js')
  const release = join(work, 'app.release.js')
  mkdirSync(work, { recursive: true })
  for (const file of [development, release]) if (!existsSync(file)) writeFileSync(file, 'module.exports = {}\n')

  const exporting = process.argv.some((word) => /^(export|bundle)/.test(word))
  const ready = exporting ? Promise.resolve() : start(root, development, options)
  let released = false
  const buildRelease = () => {
    if (released) return
    released = true
    execFileSync(process.execPath, [join(__dirname, 'tools/build-script.mjs'), root], { stdio: 'inherit' })
  }

  const previous = config.resolver?.resolveRequest
  return {
    ...config,
    watchFolders: [...(config.watchFolders ?? []), work],
    serializer: {
      ...config.serializer,
      getModulesRunBeforeMainModule(entryPoint) {
        const modules = config.serializer?.getModulesRunBeforeMainModule?.(entryPoint) ?? []
        return [require.resolve('./src/react-events-preload.ts'), ...modules]
      },
    },
    resolver: {
      ...config.resolver,
      resolveRequest(context, name, platform) {
        if (name === 'blood-native/app') {
          const live = context.dev && !exporting
          if (!live) buildRelease()
          return { type: 'sourceFile', filePath: live ? development : release }
        }
        const target = name === 'blood-native/react-events' ? REACT_EVENTS : name
        return (previous ?? context.resolveRequest)(context, target, platform)
      },
    },
    server: {
      ...config.server,
      enhanceMiddleware(middleware, server) {
        const next = config.server?.enhanceMiddleware?.(middleware, server) ?? middleware
        return (request, response, done) => {
          if (!/\.bundle\b/.test(request.url ?? '')) return next(request, response, done)
          ready.then(() => next(request, response, done))
        }
      },
    },
  }
}

async function start(root, output, options) {
  const { paint } = await import('./tools/color.mjs')
  const { openProject, syncProject, bloodFiles, inRepository, libraryRoot } = await import('./tools/project.mjs')
  const { buildScript, errorModule, replaceFile, BloodError } = await import('./tools/compile.mjs')
  const project = openProject(root)
  const say = (line) => console.log(`${paint('red', 'blood')} ${line}`)

  let building = false
  let again = false
  async function build() {
    if (building) {
      again = true
      return
    }
    building = true
    const from = Date.now()
    try {
      const { hash } = syncProject(project)
      const { size } = await buildScript(project, { hash })
      say(`built in ${((Date.now() - from) / 1000).toFixed(1)} s (${Math.round(size / 1024)} KB)`)
    } catch (error) {
      const message = error instanceof BloodError ? error.message : String(error?.stack ?? error)
      say(`could not build\n${message}`)
      replaceFile(output, errorModule(message))
    }
    building = false
    if (again) {
      again = false
      await build()
    }
  }

  await build()
  if (process.env.CI || options.watch === false) return
  let timer
  for (const folder of inRepository ? [project.app, libraryRoot()] : [project.app]) {
    watch(folder, { recursive: true }, (_, name) => {
      if (!name || !name.endsWith('.blood')) return
      clearTimeout(timer)
      timer = setTimeout(build, 40)
    })
  }
  say(`watching ${bloodFiles(project.app).length} files in ${project.options.app}/`)
}

module.exports = { withBloodNative }
