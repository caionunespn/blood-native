export type FabricNode = object

export type EventHandler = (handle: unknown, type: string, event: Record<string, unknown>) => void

export interface Fabric {
  createNode(tag: number, view: string, rootTag: number, props: object, handle: object): FabricNode
  cloneNodeWithNewProps(node: FabricNode, props: object): FabricNode
  cloneNodeWithNewChildren(node: FabricNode, children: FabricNode[]): FabricNode
  cloneNodeWithNewChildrenAndProps(node: FabricNode, children: FabricNode[], props: object): FabricNode
  appendChild(parent: FabricNode, child: FabricNode): void
  createChildSet(rootTag: number): object
  appendChildToSet(set: object, child: FabricNode): void
  completeRoot(rootTag: number, set: object): void
  registerEventHandler(handler: EventHandler): void
  dispatchCommand(node: FabricNode, command: string, args: unknown[]): void
  getBoundingClientRect(node: FabricNode, transforms: boolean): [number, number, number, number]
  configureNextLayoutAnimation(config: object, done: () => void, failed: () => void): void
}

const METHODS = [
  'createNode',
  'cloneNodeWithNewProps',
  'cloneNodeWithNewChildren',
  'cloneNodeWithNewChildrenAndProps',
  'appendChild',
  'createChildSet',
  'appendChildToSet',
  'completeRoot',
  'dispatchCommand',
  'getBoundingClientRect',
  'configureNextLayoutAnimation',
] as const

export class Handle {
  alive = true

  constructor(
    public slot: number,
    public receive: (slot: number, type: string, event: Record<string, unknown>) => void,
  ) {}
}

let lastTag = 2 ** 30

export function nextTag(): number {
  lastTag += 2
  return lastTag
}

let shared: Fabric | null = null
let reactEvents: EventHandler | null = null

export type ShareEvents = (keep: (handler: EventHandler) => void) => void

export function rememberEventHandler(handler: EventHandler): void {
  reactEvents = handler
}

export function openFabric(share?: ShareEvents): Fabric {
  if (shared) return shared
  const raw = (globalThis as unknown as { nativeFabricUIManager?: Record<string, unknown> }).nativeFabricUIManager
  if (!raw) throw new Error('Blood Native needs the New Architecture: nativeFabricUIManager is missing.')
  const fabric: Record<string, unknown> = {}
  for (const name of METHODS) {
    const method = raw[name]
    if (typeof method === 'function') fabric[name] = method.bind(raw)
  }
  share?.((handler) => {
    reactEvents = handler
  })
  const register = (raw.registerEventHandler as (handler: EventHandler) => void).bind(raw)
  register((handle, type, event) => {
    try {
      if (handle instanceof Handle) {
        if (handle.alive) handle.receive(handle.slot, type, event)
      } else {
        reactEvents?.(handle, type, event)
      }
    } catch (error) {
      console.error(error)
    }
  })
  shared = fabric as unknown as Fabric
  return shared
}
