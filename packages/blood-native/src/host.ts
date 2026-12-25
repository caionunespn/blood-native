import type { Device, Stop, Subscription } from './device'
import type { Engine } from './engine'
import { Handle, nextTag, openFabric, type Fabric, type FabricNode } from './fabric'
import { Foreign } from './foreign'
import { StepHistory, checkedLimit, type StepSample } from './profile'
import { Output, Writer } from './wire'

enum Op {
  Names = 1,
  Create,
  Props,
  Children,
  Both,
  Root,
  Drop,
  Listen,
  Command,
  Timer,
  ClearTimer,
  Frame,
  Animate,
  Call,
  Cancel,
  Measure,
  Back,
  Foreign = 19,
  ViewCall,
  Subscribe = 23,
}

const REORDER = 256
const BOUNCY = 1
const SCREEN_COMES = 2
const SCREEN_GOES = 4
const FADE = { type: 'easeInEaseOut', property: 'opacity' }
const ROOT_VIEW = 'RNCSafeAreaProvider'

enum Kind {
  Null,
  Num,
  True,
  False,
  Str,
  Color,
  Json,
  Name,
  Percent,
  Auto,
  Transform,
  Shadow,
  Gradient,
  NameList,
  Asset,
  Colors,
  BrushNone,
  BrushCurrent,
  Brush,
  Picture = 20,
  Object,
}

enum Ev {
  Start = 1,
  Env,
  Native,
  Timer,
  Frame,
  Rect,
  Reply,
  Redraw,
  Back,
  Foreign = 11,
}

export interface Stats {
  steps: number
  operations: number
  commits: number
  engineMs: number
  hostMs: number
}

export interface Root {
  node: FabricNode
  handle: Handle
}

export class Host {
  readonly stats: Stats = { steps: 0, operations: 0, commits: 0, engineMs: 0, hostMs: 0 }
  private samples: StepHistory | null = null
  private readonly fabric: Fabric = openFabric()
  private readonly input = new Writer()
  private output = new Output(128 * 1024)
  private names: string[] = []
  private nodes: (FabricNode | undefined)[] = []
  private handles: (Handle | undefined)[] = []
  private foreign = new Map<number, Foreign>()
  private listening = new Map<string, { name: number; fields: string[][] }>()
  private timers = new Map<number, ReturnType<typeof setTimeout>>()
  private calls = new Map<number, Stop | null>()
  private queued = false
  private running = false
  private stopped = false
  private lastFrame = 0
  private back: Subscription | null = null
  private shown: Root | null = null

  constructor(
    private readonly rootTag: number,
    private readonly engine: Engine,
    private readonly device: Device,
    private readonly fail: (error: Error) => void,
    private kept: Root | null = null,
  ) {}

  profile(limit = 120): void {
    this.samples = checkedLimit(limit) ? new StepHistory(limit) : null
  }

  history(): StepSample[] {
    return this.samples?.read() ?? []
  }

  get root(): Root | null {
    return this.shown
  }

  start(): void {
    this.input.word(Ev.Start)
    this.device.write(this.input)
    this.flush()
    this.device.watch(() => {
      this.input.word(Ev.Env)
      this.device.write(this.input)
      this.flush()
    })
  }

  stop(): void {
    this.stopped = true
    for (const timer of this.timers.values()) clearTimeout(timer)
    this.timers.clear()
    for (const stop of this.calls.values()) stop?.()
    this.calls.clear()
    for (const foreign of this.foreign.values()) foreign.close()
    this.back?.remove()
    this.back = null
    this.device.unwatch()
    this.engine.close()
  }

  redraw(): void {
    this.input.word(Ev.Redraw)
    this.flush()
  }

  private flush(): void {
    if (this.running) {
      this.queued = true
      return
    }
    this.running = true
    try {
      do {
        this.queued = false
        const from = now()
        this.input.stamp()
        this.output = this.engine.step(this.input, this.output)
        const mid = now()
        this.input.clear()
        const samples = this.samples
        const counts: Record<string, number> | null = samples ? {} : null
        const { commits, operations } = this.stats
        this.run(this.output, counts)
        const hostMs = now() - mid
        this.stats.steps++
        this.stats.engineMs += mid - from
        this.stats.hostMs += hostMs
        if (samples && counts) {
          samples.record({
            step: this.stats.steps,
            engineMs: mid - from,
            hostMs,
            commits: this.stats.commits - commits,
            operations: this.stats.operations - operations,
            counts,
          })
        }
      } while ((this.queued || !this.input.empty) && !this.stopped)
    } catch (error) {
      this.input.clear()
      this.fail(error as Error)
    } finally {
      this.running = false
    }
  }

  private readonly receive = (slot: number, type: string, event: Record<string, unknown>): void => {
    if (this.stopped) return
    const foreign = this.foreign.get(slot)
    if (foreign) {
      const name = foreign.event(type)
      if (name !== undefined) this.tell(name, slot, event)
      if (!type.startsWith('topTouch')) return
    }
    if (type === 'topInsetsChange') this.device.measured(event as never)
    const listener = this.listening.get(type)
    if (!listener) return
    const input = this.input
    input.word(Ev.Native)
    input.word(listener.name)
    input.word(slot)
    input.word(listener.fields.length)
    for (const path of listener.fields) {
      let value: unknown = event
      for (const step of path) value = (value as Record<string, unknown> | undefined)?.[step]
      if (typeof value === 'number') {
        input.word(1)
        input.num(value)
      } else if (typeof value === 'boolean') {
        input.word(1)
        input.num(value ? 1 : 0)
      } else if (typeof value === 'string') {
        input.word(2)
        input.str(value)
      } else {
        input.word(0)
      }
    }
    this.flush()
  }

  private tell(name: number, slot: number, event: Record<string, unknown>): void {
    this.input.word(Ev.Foreign)
    this.input.word(name)
    this.input.word(slot)
    this.input.str(JSON.stringify(event))
    this.flush()
  }

  private readonly frame = (): void => {
    if (this.stopped) return
    const time = now()
    this.input.word(Ev.Frame)
    this.input.num(Math.min(time - this.lastFrame, 64))
    this.lastFrame = time
    this.flush()
  }

  private reply(token: number, ok: boolean, status: number, body: string, more = false): void {
    if (this.stopped || !this.calls.has(token)) return
    if (!more) this.calls.delete(token)
    this.input.word(Ev.Reply)
    this.input.word(token)
    this.input.word(ok ? 1 : 0)
    this.input.word(status)
    this.input.str(body)
    this.flush()
  }

  private color(argb: number): number {
    return this.device.android ? argb | 0 : argb >>> 0
  }

  private props(out: Output, foreign?: Foreign): Record<string, unknown> {
    const props: Record<string, unknown> = {}
    const count = out.word()
    for (let i = 0; i < count; i++) {
      const head = out.word()
      const key = this.names[head & 0xffff]
      const kind = head >>> 16
      const value = this.value(out, kind)
      props[key] = foreign ? foreign.prop(key, head & 0xffff, value, kind === Kind.Object) : value
    }
    return props
  }

  private value(out: Output, kind: number): unknown {
    switch (kind) {
      case Kind.Num:
        return out.num()
      case Kind.True:
        return true
      case Kind.False:
        return false
      case Kind.Str:
      case Kind.Object:
        return out.str()
      case Kind.Color:
        return this.color(out.word())
      case Kind.Json:
        return JSON.parse(out.str())
      case Kind.Name:
        return this.names[out.word()]
      case Kind.Percent:
        return `${out.num()}%`
      case Kind.Auto:
        return 'auto'
      case Kind.Transform: {
        const x = out.num()
        const y = out.num()
        const scale = out.num()
        const turn = out.num()
        const list: object[] = []
        if (x) list.push({ translateX: x })
        if (y) list.push({ translateY: y })
        if (turn) list.push({ rotate: `${turn}deg` })
        if (scale !== 1) list.push({ scale })
        return list
      }
      case Kind.Shadow: {
        const offsetY = out.num()
        const blurRadius = out.num()
        return [{ offsetX: 0, offsetY, blurRadius, spreadDistance: 0, color: this.color(out.word()), inset: false }]
      }
      case Kind.Gradient: {
        const from = this.color(out.word())
        const to = this.color(out.word())
        return [
          {
            type: 'linear-gradient',
            direction: { type: 'angle', value: out.num() },
            colorStops: [
              { color: from, position: null },
              { color: to, position: null },
            ],
          },
        ]
      }
      case Kind.NameList: {
        const list: string[] = []
        for (let n = out.word(); n > 0; n--) list.push(this.names[out.word()])
        return list
      }
      case Kind.Asset:
        return this.device.asset(out.str())
      case Kind.Picture:
        return (this.device.asset(out.str()) as object[])[0] ?? null
      case Kind.Colors:
        return [this.color(out.word())]
      case Kind.BrushNone:
        return { type: 0, payload: 0 }
      case Kind.BrushCurrent:
        return { type: 2 }
      case Kind.Brush:
        return { type: 0, payload: this.color(out.word()) }
      default:
        return null
    }
  }

  private children(out: Output): FabricNode[] {
    const count = out.word()
    const list: FabricNode[] = new Array(count)
    for (let i = 0; i < count; i++) list[i] = this.nodes[out.word()]!
    return list
  }

  private run(out: Output, counts: Record<string, number> | null): void {
    const { fabric, nodes } = this
    while (out.at < out.length) {
      const head = out.word()
      const op = head & 255
      this.stats.operations++
      if (counts) {
        const name = Op[op]
        counts[name] = (counts[name] ?? 0) + 1
      }
      switch (op) {
        case Op.Names: {
          const base = out.word()
          const list = out.str().split('\n')
          for (let i = 0; i < list.length; i++) this.names[base + i] = list[i]
          break
        }
        case Op.Create: {
          const slot = out.word()
          const view = this.names[out.word()]
          const props = this.props(out)
          const kept = this.kept
          if (kept && view === ROOT_VIEW) {
            this.kept = null
            kept.handle.slot = slot
            kept.handle.receive = this.receive
            this.handles[slot] = kept.handle
            nodes[slot] = fabric.cloneNodeWithNewChildrenAndProps(kept.node, this.children(out), props)
            break
          }
          const handle = new Handle(slot, this.receive)
          this.handles[slot] = handle
          const node = fabric.createNode(nextTag(), view, this.rootTag, props, handle)
          const count = out.word()
          for (let i = 0; i < count; i++) fabric.appendChild(node, nodes[out.word()]!)
          nodes[slot] = node
          break
        }
        case Op.Props: {
          const slot = out.word()
          nodes[slot] = fabric.cloneNodeWithNewProps(nodes[slot]!, this.props(out, this.foreign.get(slot)))
          break
        }
        case Op.Children: {
          const slot = out.word()
          const children = this.children(out)
          if (head & REORDER) {
            const node = fabric.cloneNodeWithNewChildren(nodes[slot]!, [])
            for (const child of children) fabric.appendChild(node, child)
            nodes[slot] = node
          } else {
            nodes[slot] = fabric.cloneNodeWithNewChildren(nodes[slot]!, children)
          }
          break
        }
        case Op.Both: {
          const slot = out.word()
          const props = this.props(out, this.foreign.get(slot))
          const children = this.children(out)
          if (head & REORDER) {
            const node = fabric.cloneNodeWithNewChildrenAndProps(nodes[slot]!, [], props)
            for (const child of children) fabric.appendChild(node, child)
            nodes[slot] = node
          } else {
            nodes[slot] = fabric.cloneNodeWithNewChildrenAndProps(nodes[slot]!, children, props)
          }
          break
        }
        case Op.Root: {
          const set = fabric.createChildSet(this.rootTag)
          const slot = out.word()
          this.shown = { node: nodes[slot]!, handle: this.handles[slot]! }
          fabric.appendChildToSet(set, this.shown.node)
          fabric.completeRoot(this.rootTag, set)
          this.stats.commits++
          break
        }
        case Op.Drop: {
          const slot = out.word()
          nodes[slot] = undefined
          if (this.handles[slot]) this.handles[slot].alive = false
          this.handles[slot] = undefined
          this.foreign.get(slot)?.close()
          this.foreign.delete(slot)
          break
        }
        case Op.Listen: {
          const name = out.word()
          const fields = out.str()
          this.listening.set(this.names[name], {
            name,
            fields: fields ? fields.split(' ').map((path) => path.split('.')) : [],
          })
          break
        }
        case Op.Command: {
          const node = nodes[out.word()]
          const name = this.names[out.word()]
          const args = JSON.parse(out.str())
          if (node) fabric.dispatchCommand(node, name, args)
          break
        }
        case Op.Timer: {
          const token = out.word()
          const wait = out.num()
          this.timers.set(
            token,
            setTimeout(() => {
              this.timers.delete(token)
              if (this.stopped) return
              this.input.word(Ev.Timer)
              this.input.word(token)
              this.flush()
            }, wait),
          )
          break
        }
        case Op.ClearTimer: {
          const token = out.word()
          clearTimeout(this.timers.get(token))
          this.timers.delete(token)
          break
        }
        case Op.Frame:
          if (now() - this.lastFrame > 64) this.lastFrame = now()
          requestAnimationFrame(this.frame)
          break
        case Op.Animate: {
          const duration = out.num()
          const kind = out.word()
          const config: Record<string, unknown> = { duration }
          config.update = kind & BOUNCY ? { type: 'spring', springDamping: 0.7 } : { type: 'easeInEaseOut' }
          if (!(kind & SCREEN_COMES)) config.create = FADE
          if (!(kind & SCREEN_GOES)) config.delete = FADE
          fabric.configureNextLayoutAnimation?.(
            config,
            () => {},
            () => {},
          )
          break
        }
        case Op.Call: {
          const token = out.word()
          const module = out.str()
          const method = out.str()
          const args = out.str()
          if (token) this.calls.set(token, null)
          const stop = this.device.call(module, method, args, (ok, status, body) => {
            if (token) this.reply(token, ok, status, body)
            else if (!this.stopped && !ok && status !== 200) console.warn(`Blood Native: ${module}.${method} failed: ${body}`)
          })
          if (stop && this.calls.has(token)) this.calls.set(token, stop)
          break
        }
        case Op.Subscribe: {
          const token = out.word()
          this.calls.set(token, null)
          const stop = this.device.listen(out.str(), out.str(), out.str(), (ok, status, body) => this.reply(token, ok, status, body, ok))
          if (stop) this.calls.set(token, stop)
          break
        }
        case Op.Cancel: {
          const token = out.word()
          const stop = this.calls.get(token)
          this.calls.delete(token)
          stop?.()
          break
        }
        case Op.Measure: {
          const slot = out.word()
          const node = nodes[slot]
          if (!node) break
          const [x, y, width, height] = fabric.getBoundingClientRect(node, true)
          this.input.word(Ev.Rect)
          this.input.word(slot)
          this.input.num(x)
          this.input.num(y)
          this.input.num(width)
          this.input.num(height)
          break
        }
        case Op.Back:
          this.back?.remove()
          this.back = out.word()
            ? this.device.onBack(() => {
                this.input.word(Ev.Back)
                this.flush()
              })
            : null
          break
        case Op.Foreign: {
          const slot = out.word()
          const tag = nextTag()
          const foreign = new Foreign(this.names[out.word()], tag, this.device)
          const handle = new Handle(slot, this.receive)
          this.foreign.set(slot, foreign)
          this.handles[slot] = handle
          const node = fabric.createNode(tag, foreign.view, this.rootTag, this.props(out, foreign), handle)
          for (const child of this.children(out)) fabric.appendChild(node, child)
          nodes[slot] = node
          if (foreign.missing) this.receive(slot, 'topMissing', {})
          break
        }
        case Op.ViewCall: {
          const slot = out.word()
          const name = out.str()
          const args = out.str()
          void this.foreign.get(slot)?.call(name, args, (list) => fabric.dispatchCommand(nodes[slot]!, name, list))
          break
        }
        default:
          throw new Error(`Blood Native: unknown operation ${op} at word ${out.at}.`)
      }
    }
  }
}

function now(): number {
  return performance.now()
}
