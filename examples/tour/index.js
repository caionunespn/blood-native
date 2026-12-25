import { Linking, StatusBar, TurboModuleRegistry } from 'react-native'
import { services } from 'blood-native'
import 'blood-native/entry'

StatusBar.setBarStyle('light-content')

services.add('cameraSettings', { open: () => Linking.openSettings() })
services.add('fonts', { async load() {
  await require('expo-font').loadAsync({ Anton: require('./assets/Anton.ttf') })
  return ['HostView', 'Button', 'PickerView', 'SlotView', 'TextView'].every(view => !!globalThis.expo?.getViewConfig?.('ExpoUI', view))
} })
services.add('heart', {
  addListener(_, run) {
    let beats = 0
    const timer = setInterval(() => run(++beats), 800)
    return { remove: () => clearInterval(timer) }
  },
})

services.add('liquid', {
  navigate: ({ url, lockIdentifier }) => {
    const allow = url === 'about:blank' || url.startsWith('data:text/html')
    TurboModuleRegistry.get('RNCWebViewModule')?.shouldStartLoadWithLockIdentifier(allow, lockIdentifier)
  },
  load: () => {
    const html = require('./fluid/.build/module.js')
    return { newSource: { html }, javaScriptEnabled: true, scrollEnabled: false, bounces: false, opaque: false }
  },
})

services.add('intro', {
  load: async (part) => {
    const { Asset } = require('expo-asset')
    const clip = await Asset.fromModule(part === 'drip' ? require('./assets/drip.mp4') : require('./assets/intro.mp4')).downloadAsync()
    return [{ uri: clip.localUri || clip.uri }, false]
  },
})
