import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { closeSync, copyFileSync, mkdirSync, mkdtempSync, openSync, readSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { bloodFiles, openProject, syncProject } from './project.mjs'
import { findBlood } from './toolchain.mjs'

function check(condition, message) {
  if (!condition) throw new Error(message)
}

function literal(value) {
  check(typeof value === 'string' && value.length <= 240 && !/[\x00-\x1f$\u2028\u2029\ud800-\udfff]/u.test(value), 'Invalid trace string')
  return JSON.stringify(value)
}

function target(value) {
  check(typeof value === 'string' && /^[a-zA-Z0-9_./-]{1,160}$/.test(value), 'Expected a stable view path')
  return literal(value)
}

function action(step, index, steps) {
  check(Array.isArray(step), 'Expected an action tuple')
  const [kind, value] = step
  if (step.length === 1 && ['back', 'leave', 'come_back', 'settle'].includes(kind)) return ['t.' + kind + '()']
  check(step.length === 2, 'Invalid action length')
  if (kind === 'wait') {
    check(Number.isInteger(value) && value >= 0 && value <= 5000, 'Expected 0–5000 ms')
    return ['t.wait(' + value + '.0)']
  }
  check(['tap', 'pull', 'swipe_back', 'press', 'release', 'cancel', 'open_tab'].includes(kind), 'Unsupported action')
  if (kind === 'release' && steps[index - 1]?.[0] === 'wait' && steps[index - 2]?.[0] === 'press' && steps[index - 2][1] === value) {
    return ['t.release(' + target(value) + ')']
  }
  return ['assert t.has(' + target(value) + ')', 't.' + kind + '(' + target(value) + ')']
}

function assertion(pair) {
  check(Array.isArray(pair) && pair.length === 2, 'Expected [path, text]')
  return ['assert t.has(' + target(pair[0]) + ')', 'assert t.text(' + target(pair[0]) + ') == ' + literal(pair[1])]
}

export function regression(trace, name = 'app', starts = false, probe = false) {
  check(trace?.version === 1 && Object.keys(trace).every(k => ['version', 'steps', 'expect', 'require', 'platform'].includes(k)), 'Unknown trace version or field')
  const { steps, platform = 'Ios' } = trace
  check(Array.isArray(steps) && steps.length <= 64, 'Expected up to 64 steps')
  check(['Ios', 'Android', 'Web'].includes(platform), 'Invalid platform')
  check(/^[a-zA-Z_]\w*$/.test(name), 'Invalid app namespace')
  const key = JSON.stringify([trace.version, platform, steps, trace.require, trace.expect])
  const id = probe ? 'probe' : createHash('sha256').update(key).digest('hex').slice(0, 16)
  return [
    'namespace ' + name, '', 'test "recorded mobile regression ' + id + '" {',
    '    let t = native.Test.open_in<State, Msg>(' + (starts ? 'init()' : 'State {}') + ', native.Env { platform: .' + platform + ' }, draw, on)',
    ...[...steps.flatMap(action), ...(trace.require === undefined ? [] : assertion(trace.require)), ...assertion(trace.expect)].map(x => '    ' + x),
    '}', '',
  ].join('\n')
}

export function reduceTrace(trace, run, original = run(trace)) {
  check(original.status === 'failed', 'Minimization requires a failing final assertion')
  let steps = trace.steps
  let probes = 0
  for (let width = Math.max(1, Math.floor(steps.length / 2)); width; width = Math.floor(width / 2)) {
    for (let i = 0; i + width <= steps.length;) {
      const candidate = steps.slice(0, i).concat(steps.slice(i + width))
      const result = run({ ...trace, steps: candidate })
      probes++
      if (result.status === 'failed' && result.mismatch === original.mismatch) {
        steps = candidate
        if (width === 1) i = 0
      } else i += width
      if (probes >= 128) return { steps, probes, limited: true }
    }
  }
  return { steps, probes, limited: false }
}

function* orders(steps, prefix, seed, limit) {
  const random = n => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return Math.floor(seed * n / 4294967296)
  }
  const shuffle = (values, first) => {
    for (let i = values.length - 1; i > first; i--) {
      const j = first + random(i - first + 1)
      const value = values[i]
      values[i] = values[j]
      values[j] = value
    }
  }
  yield steps
  const seen = new Set([JSON.stringify(steps)])
  const swaps = []
  for (let i = prefix; i < steps.length; i++) {
    for (let j = i + 1; j < steps.length; j++) swaps.push([i, j])
  }
  shuffle(swaps, 0)
  for (let attempt = 0; seen.size < limit && attempt < limit * 16; attempt++) {
    const next = steps.slice()
    if (attempt % 2 === 0 && swaps.length) {
      const [i, j] = swaps.pop()
      next[i] = steps[j]
      next[j] = steps[i]
    } else shuffle(next, prefix)
    const key = JSON.stringify(next)
    if (seen.has(key)) continue
    seen.add(key)
    yield next
  }
}

export function explore(trace, run, { limit, prefix = 0, seed = 1 }) {
  check(Number.isInteger(limit) && limit >= 1 && limit <= 64, 'Expected --explore from 1 to 64')
  check(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff, 'Expected an unsigned 32-bit seed')
  check(Number.isInteger(prefix) && prefix >= 0 && prefix <= trace.steps.length, 'Expected --prefix within the trace')
  const exploration = { seed, prefix, limit, tried: 0, passed: 0, invalid: 0 }
  let chosen
  for (const steps of orders(trace.steps, prefix, seed, limit)) {
    const sample = { ...trace, steps }
    exploration.tried++
    let outcome
    try {
      outcome = run(sample)
    } catch (error) {
      if (!['ETIMEDOUT', 'ENOBUFS'].includes(error?.code)) throw error
      return { sample, outcome: { status: 'error', code: error.code }, exploration }
    }
    if (outcome.status === 'failed') return { sample, outcome, exploration }
    exploration[outcome.status]++
    if (!chosen || chosen.outcome.status === 'invalid') chosen = { sample, outcome }
  }
  return { ...chosen, exploration }
}

export function replay(root, trace, minimize = false, search = undefined) {
  regression(trace)
  const source = openProject(root)
  check(source.options.app === 'src', 'Replay currently requires an app in src/')
  const folder = mkdtempSync(join(tmpdir(), 'bn-replay-'))
  try {
    writeFileSync(join(folder, 'package.json'), JSON.stringify({ 'blood-native': { blood: source.options.blood } }))
    for (const path of bloodFiles(source.app)) {
      if (path.endsWith('_tests.blood')) continue
      const dest = join(folder, 'src', relative(source.app, path))
      mkdirSync(dirname(dest), { recursive: true })
      copyFileSync(path, dest)
    }
    const project = openProject(folder)
    const { name, starts } = syncProject(project)
    const execute = (sample, probe = false) => {
      const test = regression(sample, name, starts, probe)
      writeFileSync(join(project.app, 'bn_replay_tests.blood'), test)
      const result = spawnSync(findBlood(), ['test', '--json', '-k', 'recorded mobile regression'], {
        cwd: folder, timeout: 30000, encoding: 'utf8', maxBuffer: 4194304,
      })
      if (result.error) throw result.error
      const line = result.stdout.trim().split('\n').at(-1)
      check(line.startsWith('{'), 'Blood failed to run the generated test. ' + result.stderr.slice(-500))
      const report = JSON.parse(line)
      const choice = report.choices?.[0]
      check(report.choices?.length === 1 && !choice.refusal && report.executed === 1, choice?.refusal || 'Expected one executable replay test')
      const obs = choice.observation
      if (obs.stop === 'Complete' && result.status === 0) return { status: 'passed' }
      const point = /bn_replay_tests\.blood:(\d+)\)\n/.exec(obs.detail)
      check(obs.stop === 'Failed' && point, 'Unexpected runtime failure. ' + obs.detail)
      if (+point[1] !== test.split('\n').length - 2) return { status: 'invalid', line: +point[1] }
      return { status: 'failed', mismatch: obs.detail.split(point[0]).at(-1).trim() }
    }
    const probe = sample => execute(sample, true)
    const found = search ? explore(trace, probe, search) : null
    if (found?.outcome.status === 'error') {
      return { ...found.outcome, exploration: found.exploration, trace: found.sample }
    }
    const sample = found?.sample ?? trace
    const shrink = found ? found.outcome.status === 'failed' : minimize
    const reduction = shrink ? reduceTrace(sample, probe, found?.outcome) : null
    const reduced = reduction ? { ...sample, steps: reduction.steps } : sample
    const outcome = execute(reduced)
    if (found) check(outcome.status === found.outcome.status && outcome.mismatch === found.outcome.mismatch, 'Exploration result changed on replay')
    return { ...outcome, exploration: found?.exploration, trace: reduced, test: regression(reduced, name, starts), probes: reduction?.probes ?? 0, limited: reduction?.limited ?? false }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

export function readTrace(file) {
  const bytes = Buffer.alloc(32769)
  const fd = openSync(file, 'r')
  let size = 0
  try {
    while (size < bytes.length) {
      const count = readSync(fd, bytes, size, bytes.length - size, null)
      if (!count) break
      size += count
    }
  } finally {
    closeSync(fd)
  }
  check(size <= 32768, 'Trace exceeds 32 KiB')
  const trace = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size)))
  regression(trace)
  return trace
}

export async function runReplay(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    explore: { type: 'string' }, seed: { type: 'string' }, prefix: { type: 'string' },
    project: { type: 'string', default: '.' }, minimize: { type: 'boolean' }, out: { type: 'string' }, mcp: { type: 'boolean' },
  } })
  check(positionals.length === 1, 'Usage: blood-native replay trace.json [--project folder] [--minimize] [--explore count --seed n --prefix n] [--out regression_tests.blood]')
  const number = (key, fallback) => {
    if (values[key] === undefined) return fallback
    check(/^[0-9]+$/.test(values[key]), 'Expected a number for --' + key)
    return Number(values[key])
  }
  const search = values.explore === undefined ? undefined : {
    limit: number('explore'), seed: number('seed', 1), prefix: number('prefix', 0),
  }
  check(search || (values.seed === undefined && values.prefix === undefined), '--seed and --prefix require --explore')
  const trace = readTrace(positionals[0])
  const root = resolve(values.project)
  if (values.mcp) {
    check(!search && !values.minimize && !values.out, 'MCP accepts only the trace and project')
    const { serve } = await import('./replay-mcp.mjs')
    return serve(trace, () => replay(root, trace))
  }
  const result = replay(root, trace, values.minimize, search)
  if (values.out && ['passed', 'failed'].includes(result.status)) writeFileSync(values.out, result.test, { flag: 'wx' })
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.status === 'passed' ? 0 : result.status === 'failed' ? 1 : 2
}
