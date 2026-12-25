import type { Engine } from './engine'

export type ReloadOutcome = 'initial' | 'restored' | 'unavailable' | 'incompatible' | 'save-failed' | 'load-failed'

export class ReloadState {
  private saved: string | null = null
  outcome: ReloadOutcome = 'initial'

  capture(engine: Engine): void {
    try {
      this.saved = engine.save()
      if (this.saved === null) this.outcome = 'unavailable'
    } catch {
      this.saved = null
      this.outcome = 'save-failed'
    }
  }

  open<T extends Engine>(create: () => T): T {
    const engine = create()
    if (this.saved === null) return engine
    try {
      this.outcome = engine.load(this.saved) ? 'restored' : 'incompatible'
      return engine
    } catch {
      this.outcome = 'load-failed'
      try {
        engine.close()
      } catch {}
      return create()
    }
  }
}
