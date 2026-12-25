const assert = require('node:assert/strict')
const {readFileSync} = require('node:fs')
require('./build.cjs')
const html = require('./.build/module.js')
assert.ok(html.includes('transform:rotate(90deg)'))
assert.ok(html.includes('portrait ? yRatio : xRatio'))
assert.ok(html.includes('portrait ? 1 - xRatio : yRatio'))
assert.match(html, /function exhibit\(/)
assert.doesNotMatch(html, /__RENDERER__|__WASM__/)
const bytes = Buffer.from(html.match(/const bytes=Uint8Array\.from\(atob\('([^']+)'\)/)[1], 'base64')
assert.ok(bytes.equals(readFileSync(__dirname + '/airlock.wasm')))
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
const {runInNewContext} = require('node:vm')
const tracks = []
class AudioContext {
  sampleRate = 48000
  state = 'running'
  createBuffer() { return {copyToChannel(data) { tracks.push(data) }} }
  createBufferSource() { return {connect() {}, start() {}} }
}
const script = html.split('<script>')[1].split('</script>')[0]
const sound = script.slice(0, script.indexOf('const width = 896'))
assert.ok(sound.includes('blood_sfx_render'))
runInNewContext(sound + '\nfor(let i=0;i<8;i++) playSfx("drop")', {AudioContext, atob, addEventListener() {}})
assert.equal(tracks.length, 8)
for (const track of tracks) {
  assert.equal(track.length, 6816)
  assert.ok(Math.abs(Math.max(...track.map(Math.abs)) - 0.34) < 0.00001)
}
const handlers = html.slice(html.indexOf('function lift('), html.indexOf('function hold('))
const touch = {held: true, pressed: 0, HOLD: 200, performance: {now: () => 300}, release() { touch.held = false }}
runInNewContext(handlers + '; lift({isPrimary:false,pointerType:"touch"})', touch)
assert.equal(touch.held, true)
