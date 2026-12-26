import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { bundleRuntime } from '../packages/blood-native/tools/web.mjs'

const root = fileURLToPath(new URL('..', import.meta.url))
const own = join(root, 'packages/blood-native')
const copies = ['blood', 'template', 'web/runtime.js', 'LICENSE']

if (process.argv[2] === 'clean') {
  for (const name of copies) rmSync(join(own, name), { recursive: true, force: true })
} else {
  const skip = /^(node_modules|\.blood|\.blood-native|\.expo|workspace\.blood|package-lock\.json)$/
  mkdirSync(join(own, 'blood'), { recursive: true })
  cpSync(join(root, 'blood/native'), join(own, 'blood/native'), { recursive: true, filter: (path) => !path.endsWith('_tests.blood') })
  cpSync(join(root, 'template'), join(own, 'template'), { recursive: true, filter: (path) => !skip.test(basename(path)) })
  cpSync(join(root, 'LICENSE'), join(own, 'LICENSE'))
  writeFileSync(join(own, 'web/runtime.js'), bundleRuntime())
}
