import { requireOptionalNativeModule } from 'expo'
import { Alert, Appearance, AppState, Linking, Platform, Share, StatusBar, Vibration } from 'react-native'
import { Modules, text, type Method, type Module } from './modules'
import { loadSaved } from './storage'

const STORE = 'blood-native.json'

class Store {
  private values: Record<string, string> | null = null
  private pending: ReturnType<typeof setTimeout> | null = null
  private dirty = false

  constructor() {
    AppState.addEventListener('change', () => this.flush())
  }

  private file(name = STORE): any {
    const { File, Paths } = require('expo-file-system')
    return new File(Paths.document, name)
  }

  private read(file: any): Record<string, string> | null {
    if (!file.exists) return null
    const data = file.textSync()
    try {
      const value = JSON.parse(data)
      if (value && typeof value === 'object' && !Array.isArray(value) && Object.values(value).every((item) => typeof item === 'string')) return value
    } catch {}
    return null
  }

  private keepUnreadable(file: any, name: string): void {
    if (!file.exists || this.read(file)) return
    const prefix = `${name}.corrupt-${Date.now()}`
    let destination = this.file(prefix)
    for (let i = 1; destination.exists; i++) destination = this.file(`${prefix}-${i}`)
    file.moveSync(destination)
  }

  private open(): Record<string, string> {
    if (this.values) return this.values
    const values = this.read(this.file()) ?? this.read(this.file(`${STORE}.pending`))
    return this.values = Object.assign(Object.create(null), values)
  }

  private save(): void {
    const pendingName = `${STORE}.pending`
    this.keepUnreadable(this.file(), STORE)
    this.keepUnreadable(this.file(pendingName), pendingName)
    const main = this.file()
    if (!main.exists && this.file(pendingName).exists) this.file(pendingName).moveSync(main)
    const pending = this.file(pendingName)
    const data = JSON.stringify(this.values)
    pending.writeSync(data)
    if (pending.textSync() !== data) throw new Error('Incomplete save')
    pending.moveSync(main, { overwrite: true })
  }

  get(name: string): string | undefined {
    return this.open()[name]
  }

  set(name: string, value: string): void {
    this.open()[name] = value
    this.schedule()
  }

  remove(name: string): void {
    const values = this.open()
    if (!Object.hasOwn(values, name) && !this.dirty) return
    delete values[name]
    this.schedule()
  }

  private schedule(): void {
    this.dirty = true
    this.pending ??= setTimeout(() => this.flush(), 100)
    if (AppState.currentState === 'background') this.flush()
  }

  private flush(): void {
    if (!this.pending) return
    clearTimeout(this.pending)
    this.pending = null
    try {
      this.save()
      this.dirty = false
    } catch (error) {
      console.warn(`Blood Native could not save: ${(error as Error).message}`)
    }
  }
}

export const store = new Store()

const builtIn: Record<string, Record<string, Method>> = {
  http: {
    fetch([url, options], answer) {
      const abort = new AbortController()
      fetch(url, { ...options, signal: abort.signal })
        .then(async (response) => answer(response.ok, response.status, await response.text()))
        .catch((error) => answer(false, 0, text(error)))
      return () => abort.abort()
    },
  },
  storage: {
    load: loadSaved((name) => store.get(name)),
    set([name, value]) {
      store.set(name, value)
    },
    remove([name]) {
      store.remove(name)
    },
    get([name], answer) {
      const value = store.get(name)
      setTimeout(() => answer(value !== undefined, value === undefined ? 404 : 200, value ?? ''), 0)
    },
  },
  haptics: {
    play([kind]) {
      const haptics = requireOptionalNativeModule<any>('ExpoHaptics')
      if (!haptics) Vibration.vibrate(10)
      else if (kind === 'select') haptics.selectionAsync()
      else if (kind === 'success' || kind === 'warning' || kind === 'error') haptics.notificationAsync(kind)
      else haptics.impactAsync(kind)
    },
  },
  linking: {
    openURL([url], answer) {
      Linking.openURL(url).then(
        () => answer(true, 200, ''),
        (error) => answer(false, 0, text(error)),
      )
    },
  },
  share: {
    text([message], answer) {
      Share.share({ message }).then(
        (result) => answer(result.action === Share.sharedAction, 200, result.action),
        (error) => answer(false, 0, text(error)),
      )
    },
  },
  clipboard: {
    copy([value]) {
      const clipboard = requireOptionalNativeModule<any>('ExpoClipboard')
      if (clipboard) clipboard.setStringAsync(value, {})
      else console.warn('Blood Native: copy_text needs expo-clipboard. Add it with: npx expo install expo-clipboard')
    },
  },
  console: {
    log([line]) {
      console.log(line)
    },
  },
  statusbar: {
    style([style]) {
      const dark = Appearance.getColorScheme() === 'dark'
      if (style === 'auto' && Platform.OS === 'ios') StatusBar.setBarStyle('default', true)
      else StatusBar.setBarStyle(style === 'light' || (style === 'auto' && dark) ? 'light-content' : 'dark-content', true)
    },
  },
  alert: {
    ask([title, message, choices], answer) {
      const buttons = choices.map(([label, style]: [string, 'default' | 'cancel' | 'destructive'], index: number) => ({
        text: label,
        style,
        onPress: () => answer(true, index, label),
      }))
      if (Platform.OS === 'android' && buttons.length > 3) {
        const missing = buttons.slice(3).map((button: { text: string }) => button.text)
        console.warn(`Blood Native: a question on Android has room for three choices. Missing: ${missing.join(', ')}`)
      }
      Alert.alert(title, message, buttons.length > 0 ? buttons : undefined)
    },
  },
}

const events: Record<string, Module> = {
  app: {
    addListener: (_: string, run: (state: string) => void) => AppState.addEventListener('change', run),
  },
  linking: {
    addListener(_: string, run: (url: string) => void, first: boolean) {
      if (first) Linking.getInitialURL().then((url) => url && run(url), () => {})
      return Linking.addEventListener('url', ({ url }) => run(url))
    },
  },
}

export class Services extends Modules {
  constructor() {
    super({
      name: 'this app',
      builtIn: (module, method) => builtIn[module]?.[method],
      find: (module) => events[module] ?? requireOptionalNativeModule<any>(module),
    })
  }
}
