const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
require('./build.cjs')
const html = require('./.build/module.js')
assert.match(html, /function exhibit\(/)
assert.doesNotMatch(html, /__RENDERER__|__WASM__/)
const bytes = Buffer.from(html.match(/atob\('([^']+)'\)/)[1], 'base64')
assert.deepEqual(bytes, readFileSync(__dirname + '/airlock.wasm'))
const wasm = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports
const n = 1024
const stride = wasm.airlock_particle_size()
const drops = wasm.blood_alloc(n * stride, 16)
const data = new Float32Array(wasm.memory.buffer, drops, n * stride / 4)
wasm.airlock_pour(drops, n)
const before = data.slice()
wasm.airlock_splash(drops, n, 448, 208, 18)
assert.notDeepEqual(data, before)
function center(pull) {
  data.set(before)
  for (let i = 0; i < 60; i++) wasm.airlock_flow(drops, n, 695, 205, 0, 0, pull, i / 60, 1)
  let x = 0
  for (let i = 0; i < n; i++) x += data[i * stride / 4]
  return x / n
}
assert.ok(center(1) > center(0) + 30)
