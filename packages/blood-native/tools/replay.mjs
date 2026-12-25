import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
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

function action(step) {
  check(Array.isArray(step), 'Expected an action tuple')
  const [kind, value] = step
  if (step.length === 1 && ['back', 'leave', 'come_back', 'settle'].includes(kind)) return ['t.' + kind + '()']
  check(step.length === 2, 'Invalid action length')
  if (kind === 'wait') {
    check(Number.isInteger(value) && value >= 0 && value <= 5000, 'Expected 0–5000 ms')
    return ['t.wait(' + value + '.0)']
  }
  check(['tap', 'pull', 'swipe_back', 'press', 'release', 'cancel', 'open_tab'].includes(kind), 'Unsupported action')
  return ['assert t.has(' + target(value) + ')', 't.' + kind + '(' + target(value) + ')']
}

function assertion(pair) {
  check(Array.isArray(pair) && pair.length === 2, 'Expected [path, text]')
  return ['assert t.has(' + target(pair[0]) + ')', 'assert t.text(' + target(pair[0]) + ') == ' + literal(pair[1])]
}

export function regression(trace, name = 'app', starts = false) {
  check(trace?.version === 1 && Object.keys(trace).every(k => ['version', 'steps', 'expect', 'require', 'platform'].includes(k)), 'Unknown trace version or field')
  const { steps, platform = 'Ios' } = trace
  check(Array.isArray(steps) && steps.length <= 64, 'Expected up to 64 steps')
  check(['Ios', 'Android', 'Web'].includes(platform), 'Invalid platform')
  check(/^[a-zA-Z_]\w*$/.test(name), 'Invalid app namespace')
  return [
    'namespace ' + name, '', 'test "recorded mobile regression" {',
    '    let t = native.Test.open_in<State, Msg>(' + (starts ? 'init()' : 'State {}') + ', native.Env { platform: .' + platform + ' }, draw, on)',
    ...[...steps.flatMap(action), ...(trace.require === undefined ? [] : assertion(trace.require)), ...assertion(trace.expect)].map(x => '    ' + x),
    '}', '',
  ].join('\n')
}

export function reduceTrace(trace, run) {
  const original = run(trace)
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

export function replay(root, trace, minimize = false) {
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
    const execute = sample => {
      const test = regression(sample, name, starts)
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
    const reduction = minimize ? reduceTrace(trace, execute) : null
    const reduced = reduction ? { ...trace, steps: reduction.steps } : trace
    const outcome = execute(reduced)
    return { ...outcome, trace: reduced, test: regression(reduced, name, starts), probes: reduction?.probes ?? 0, limited: reduction?.limited ?? false }
  } finally {
    rmSync(folder, { recursive: true, force: true })
  }
}

export function readTrace(file) {
  const text = readFileSync(file, 'utf8')
  check(text.length <= 32768, 'Trace exceeds 32 KiB')
  const trace = JSON.parse(text)
  regression(trace)
  return trace
}

export async function runReplay(args) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    project: { type: 'string', default: '.' }, minimize: { type: 'boolean' }, out: { type: 'string' }, mcp: { type: 'boolean' },
  } })
  check(positionals.length === 1, 'Usage: blood-native replay trace.json [--project folder] [--minimize] [--out regression_tests.blood]')
  const trace = readTrace(positionals[0])
  const root = resolve(values.project)
  if (values.mcp) {
    check(!values.minimize && !values.out, 'MCP accepts only the trace and project')
    const { serve } = await import('./replay-mcp.mjs')
    return serve(trace, () => replay(root, trace))
  }
  const result = replay(root, trace, values.minimize)
  if (values.out && result.status !== 'invalid') writeFileSync(values.out, result.test, { flag: 'wx' })
  console.log(JSON.stringify(result, null, 2))
  process.exitCode = result.status === 'passed' ? 0 : result.status === 'failed' ? 1 : 2
}
