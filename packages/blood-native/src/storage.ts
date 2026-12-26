import { text, type Method } from './modules'

export function loadSaved(get: (name: string) => string | null | undefined): Method {
  return ([name], answer) => {
    queueMicrotask(() => {
      let value: string | null | undefined
      try {
        value = get(name)
      } catch (error) {
        answer(false, 0, text(error))
        return
      }
      answer(value != null, value == null ? 404 : 200, value ?? '')
    })
  }
}
