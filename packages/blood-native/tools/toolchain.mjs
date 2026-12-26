import { execFileSync, spawnSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { createRequire } from 'node:module'
import { homedir } from 'node:os'
import { delimiter, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const TESTED_BLOOD = '0.0.23'

const here = fileURLToPath(new URL('.', import.meta.url))
const onWindows = () => process.platform === 'win32'
const program = (path) => (onWindows() ? `${path}.exe` : path)

function onPathAll(name) {
  const folders = (process.env.PATH ?? '').split(delimiter).filter((folder) => folder && !/node_modules/.test(folder))
  return folders.map((folder) => join(folder, program(name))).filter((path) => existsSync(path))
}

export function onPath(name) {
  return onPathAll(name)[0] ?? null
}

export function findBlood() {
  const homes = ['.blood/bin/blood', '.local/bin/blood'].map((path) => program(join(homedir(), path)))
  const candidates = [process.env.BLOOD, onPath('blood'), ...homes]
  const blood = candidates.find((path) => path && existsSync(path))
  if (!blood) throw new Error('Blood is not installed. Install it from https://blood-lang.org, then run this again.')
  return blood
}

export function bloodVersion(blood = findBlood()) {
  return execFileSync(blood, ['--version'], { encoding: 'utf8' }).trim()
}

function versionLine(result) {
  const lines = `${result.stdout}\n${result.stderr}`
    .split('\n')
    .map((text) => text.trim())
    .filter(Boolean)
  return lines.find((text) => /^(?:openjdk|java|jdk)\b/i.test(text)) ?? lines.find((text) => /\bversion\b/i.test(text)) ?? lines[0] ?? null
}

function javaVersion(java) {
  for (const args of [['--version'], ['-version']]) {
    const result = spawnSync(java, args, { encoding: 'utf8', timeout: 5000 })
    if (result.error?.code === 'ETIMEDOUT') return null
    if (result.status !== 0) continue
    const line = versionLine(result)
    if (line) return line
  }
  return null
}

export function findJdk() {
  const candidates = [process.env.JAVA_HOME && program(join(process.env.JAVA_HOME, 'bin/java')), ...onPathAll('java')]
  return candidates.find((java) => java && existsSync(java) && javaVersion(java)) ?? null
}

export function jdkVersion(jdk = findJdk()) {
  const version = jdk && javaVersion(jdk)
  if (!version) throw new Error('A JDK was not found. Install one from https://adoptium.net, or set JAVA_HOME.')
  return version
}

export function findNdk() {
  if (process.env.ANDROID_NDK_HOME && existsSync(process.env.ANDROID_NDK_HOME)) return process.env.ANDROID_NDK_HOME
  const folders = ['Library/Android/sdk', 'Android/Sdk']
  if (process.platform === 'win32') folders.push('AppData/Local/Android/Sdk')
  const homes = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, ...folders.map((folder) => join(homedir(), folder))]
  for (const home of homes) {
    const root = home && join(home, 'ndk')
    if (!root || !existsSync(root)) continue
    const versions = readdirSync(root).filter((name) => /^\d/.test(name)).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    if (versions.length) return join(root, versions[versions.length - 1])
  }
  return null
}

function ndkBin(ndk) {
  const root = join(ndk, 'toolchains/llvm/prebuilt')
  if (!existsSync(root)) return null
  const host = readdirSync(root).find((name) => !name.startsWith('.'))
  return host ? join(root, host, 'bin') : null
}

function targetsWasm(clang) {
  const listed = spawnSync(clang, ['--print-targets'], { encoding: 'utf8' })
  return listed.status === 0 && /wasm32/.test(listed.stdout)
}

export function findWasmTools() {
  if (process.env.BLOOD_CC && process.env.BLOOD_WASM_LD) return { clang: process.env.BLOOD_CC, linker: process.env.BLOOD_WASM_LD }
  const ndk = findNdk()
  const pairs = [
    ['/opt/homebrew/opt/llvm/bin/clang', onPath('wasm-ld') ?? '/opt/homebrew/opt/lld/bin/wasm-ld'],
    ['/usr/local/opt/llvm/bin/clang', onPath('wasm-ld') ?? '/usr/local/opt/lld/bin/wasm-ld'],
    [onPath('clang'), onPath('wasm-ld')],
  ]
  if (ndk && ndkBin(ndk)) pairs.push([program(join(ndkBin(ndk), 'clang')), program(join(ndkBin(ndk), 'wasm-ld'))])
  for (const [clang, linker] of pairs) {
    if (clang && linker && existsSync(clang) && existsSync(linker) && targetsWasm(clang)) return { clang, linker }
  }
  throw new Error(
    'No clang that can write WebAssembly was found. Install one with `brew install llvm lld`, or install the Android NDK from Android Studio.',
  )
}

export function wasmEnvironment() {
  const { clang, linker } = findWasmTools()
  return {
    ...process.env,
    BLOOD_NATIVE_CLANG: clang,
    BLOOD_CC: onWindows() ? clang : join(here, 'wasm-cc.sh'),
    BLOOD_WASM_LD: linker,
    BLOOD_CPU: '-mno-simd128',
  }
}

export function findWasm2js() {
  const native = [process.env.BLOOD_WASM2JS, onPath('wasm2js'), '/opt/homebrew/bin/wasm2js'].find((path) => path && existsSync(path))
  if (native) return [native]
  const own = createRequire(import.meta.url).resolve('binaryen/package.json')
  return [process.execPath, join(dirname(own), 'bin/wasm2js')]
}

export function androidTools() {
  const ndk = findNdk()
  const bin = ndk && ndkBin(ndk)
  if (!bin) throw new Error('The Android NDK was not found. Install it from Android Studio, or set ANDROID_NDK_HOME.')
  return { ndk, clang: program(join(bin, 'clang')) }
}
