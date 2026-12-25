import { inspect } from './inspector'
import { CompiledEngine, type CompiledApp } from '../src/engine'
import { Host } from '../src/host'
import { checkedLimit } from '../src/profile'
import { ReloadState } from '../src/reload'
import { Browser } from './browser'
import { DomFabric } from './dom'

export { services } from './browser'

const root = document.getElementById('app')!
const read = (name: string): number => Number(getComputedStyle(document.documentElement).getPropertyValue(name)) || 0
const version = document.documentElement.dataset.version
const pictures: string[] = JSON.parse(document.getElementById('pictures')!.textContent!)
const shape = { top: read('--inset-top'), bottom: read('--inset-bottom') }

const pictureVersion = document.documentElement.dataset.pictureVersion
const fabric = new DomFabric(root, shape, pictureVersion === undefined ? undefined : { files: pictures, version: Number(pictureVersion) })
;(globalThis as any).nativeFabricUIManager = fabric

let host: Host | null = null
let engine: CompiledEngine | null = null
let limit = 0
let revision = 0
let reload = new ReloadState()
let generation = 0

function profile(steps = 120): void {
  limit = checkedLimit(steps)
  host?.profile(limit)
  generation++
}

function history() {
  return host?.history() ?? []
}

function stats() {
  return host && engine ? { ...host.stats, engine: engine.kind, reload: reload.outcome } : undefined
}

function fail(error: Error): void {
  console.error(error)
  problem('Your app stopped', error.message)
}

function problem(title: string, message: string): void {
  const box = document.getElementById('problem')!
  box.hidden = false
  box.querySelector('b')!.textContent = title
  box.querySelector('pre')!.textContent = message
}

async function start(): Promise<void> {
  const request = ++revision
  try {
    const response = await fetch(`app.wasm?${version ?? Date.now()}`)
    if (!response.ok) {
      const message = await response.text()
      if (request === revision) problem('Your Blood code does not compile', message)
      return
    }
    const module = await WebAssembly.compile(await response.arrayBuffer())
    if (request !== revision) return
    const create = () => {
      const instance = new WebAssembly.Instance(module, { env: {} })
      return new CompiledEngine(instance.exports as unknown as CompiledApp, 'wasm')
    }
    const prepared = create()
    const attempt = new ReloadState()
    if (engine) attempt.capture(engine)
    const replacement = attempt.open(create, prepared)
    host?.stop()
    reload = attempt
    generation++
    host = null
    engine = replacement
    document.getElementById('problem')!.hidden = true
    host = new Host(1, engine, new Browser(root, shape.top, shape.bottom, pictures), fail)
    host.profile(limit)
    host.start()
  } catch (error) {
    if (request === revision) fail(error as Error)
  }
}

Object.assign(globalThis, {
  bloodNative: {
    get stats() {
      return stats()
    },
    profile,
    history,
    theme(name: string) {
      document.documentElement.dataset.theme = name
      dispatchEvent(new Event('blood-native:theme'))
    },
  },
})

start()

if (document.documentElement.dataset.live !== undefined) {
  if (new URLSearchParams(location.search).has('inspect')) inspect(history, profile, () => generation)
  const events = new EventSource('events')
  events.onmessage = () => void start()
  events.addEventListener('pictures', (event) => {
    const { files, version } = JSON.parse(event.data)
    pictures.splice(0, pictures.length, ...files)
    fabric.refreshPictures(files, version)
  })
}
