const {readFileSync, mkdirSync, writeFileSync} = require('node:fs')
const {join} = require('node:path')
const {createHash} = require('node:crypto')
const {stripTypeScriptTypes} = require('node:module')
const read = name => readFileSync(join(__dirname, name))
const wasm = read('airlock.wasm')
if (createHash('sha256').update(wasm).digest('hex') !== '8ad666363942db4773267d183b9c12ec6dc11fbb2f6ef12dc2409477f06a8423') {
  throw Error('Unexpected Airlock build')
}
const voice = read('blood_sfx.wasm')
if (createHash('sha256').update(voice).digest('hex') !== 'eff336fd79c0bf405e78be751fc9ea9fb724d97b426a050f1f0774118f5ba6ba') {
  throw Error('Unexpected Blood sound build')
}
const source = read('Finale.tsx.txt').toString()
const start = source.indexOf('const width = 896')
const end = source.indexOf('export function Finale()')
if (start < 0 || end <= start) throw Error('Missing Blood exhibit')
const renderer = stripTypeScriptTypes(source.slice(start, end))
const input = 'const u = (e.clientX-box.left)*width/box.width\n    const v = (e.clientY-box.top)*height/box.height'
if (!renderer.includes(input)) throw Error('Unexpected Liquid touch mapping')
const mobile = renderer.replace(input, `const portrait = box.height >= box.width
    const xRatio = (e.clientX-box.left)/box.width
    const yRatio = (e.clientY-box.top)/box.height
    const u = width * (portrait ? yRatio : xRatio)
    const v = height * (portrait ? 1 - xRatio : yRatio)`)
const html = read('surface.html').toString()
  .replace('__VOICE__', voice.toString('base64'))
  .replace('__BUFFER__', () => stripTypeScriptTypes(read('drop.ts.txt').toString()))
  .replace('__WASM__', wasm.toString('base64'))
  .replace('__RENDERER__', () => mobile)
mkdirSync(join(__dirname, '.build'), {recursive: true})
writeFileSync(join(__dirname, '.build/module.js'), 'module.exports = ' + JSON.stringify(html))
