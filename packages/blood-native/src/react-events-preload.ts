import { getFabricUIManager } from 'blood-native/react-events'
import { rememberEventHandler, type EventHandler } from './fabric'

const scope = globalThis as unknown as { nativeFabricUIManager?: Record<string, unknown> }
const raw = scope.nativeFabricUIManager
const register =
  typeof raw?.registerEventHandler === 'function'
    ? (raw.registerEventHandler as (handler: EventHandler) => void).bind(raw)
    : null
const manager = getFabricUIManager() as Record<string, unknown> | null

if (manager) {
  Object.defineProperty(manager, 'registerEventHandler', {
    configurable: true,
    value(handler: EventHandler) {
      rememberEventHandler(handler)
      register?.(handler)
    },
  })
}
