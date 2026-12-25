#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import { basename, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { paint } from '../tools/color.mjs'
import { openProject, syncProject } from '../tools/project.mjs'

const HELP = `Write iOS and Android apps in Blood.

  blood-native new <folder>     make a new app
  blood-native test [...]       run the app's tests with blood test
  blood-native web              open the app in a browser, reloads when you save
  blood-native export <folder>  write the browser version to a folder
  blood-native replay <trace>   replay a local UI trace (--minimize, --out file or --mcp)
    --explore <count>           try up to 64 orders and shrink a failing one
    --seed <n> --prefix <n>     repeat a search and keep initial steps in order
  blood-native module <json>    print a typed Blood module from a contract
  blood-native doctor           check what this computer needs
  blood-native sync             write the Blood workspace, for your editor

  Options
  --project <folder>            the app to work on (this folder)
  --port <number>               for web (4800)
  --no-install                  for new: do not run npm install
  --help, -h                    print this help
  --version, -v                 print the library version

Run the app on a phone or a simulator with Expo:

  npx expo start                Expo Go or your own build
  npx expo run:ios              build and open on iOS
  npx expo run:android          build and open on Android
`

const [command = 'help', ...rest] = process.argv.slice(2)
const say = (line = '') => console.log(line)

const commands = {
  async new() {
    const { values, positionals } = parseArgs({
      args: rest,
      allowPositionals: true,
      allowNegative: true,
      options: { install: { type: 'boolean', default: true } },
    })
    if (!positionals[0]) throw new Error('Name the folder: blood-native new my-app')
    const { createApp } = await import('../tools/create.mjs')
    const folder = resolve(positionals[0])
    createApp(folder, { install: values.install, say })
    say(`\nMade ${basename(folder)}. Next:\n\n  cd ${quoted(positionals[0])}${values.install ? '' : '\n  npm install'}\n  npx expo start\n`)
  },

  async module() {
    const { printModule } = await import('../tools/module.mjs')
    printModule(rest)
  },

  async replay() {
    const { runReplay } = await import('../tools/replay.mjs')
    await runReplay(rest)
  },

  async test() {
    const { runTests } = await import('../tools/test.mjs')
    const at = rest.indexOf('--project')
    const [, folder = '.'] = at < 0 ? [] : rest.splice(at, 2)
    const project = openProject(resolve(folder))
    syncProject(project)
    process.exitCode = runTests(project, rest)
  },

  async web() {
    const { values } = options()
    const port = portFrom(values.port)
    const { serveWeb } = await import('../tools/web.mjs')
    await serveWeb(openProject(resolve(values.project)), port, (line) => say(`${paint('red', 'blood')} ${line}`))
    say(`${paint('red', 'blood')} open http://localhost:${port}`)
  },

  async export() {
    const { values, positionals } = options()
    if (!positionals[0]) throw new Error('Name the folder: blood-native export dist')
    const { exportWeb } = await import('../tools/web.mjs')
    await exportWeb(openProject(resolve(values.project)), resolve(positionals[0]))
    say(`Wrote ${positionals[0]}`)
  },

  async doctor() {
    const { examine } = await import('../tools/doctor.mjs')
    process.exitCode = examine(say) ? 0 : 1
  },

  sync() {
    const { values } = options()
    const { hash } = syncProject(openProject(resolve(values.project)))
    say(`Workspace written, sources ${hash}`)
  },

  help() {
    say(HELP)
  },
}

function options() {
  return parseArgs({
    args: rest,
    allowPositionals: true,
    options: { project: { type: 'string', default: '.' }, port: { type: 'string', default: '4800' } },
  })
}

function quoted(path) {
  return /\s/.test(path) ? `"${path}"` : path
}

function portFrom(text) {
  const port = Number(text)
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error(`--port must be a number from 1 to 65535, and is "${text}".`)
  return port
}

function hasFlag(args, long, short) {
  const end = args.indexOf('--')
  return (end < 0 ? args : args.slice(0, end)).some((arg) => arg === long || arg === short)
}

try {
  const name = command.replace(/^--?/, '')
  const run = Object.hasOwn(commands, name) ? commands[name] : undefined
  if (command === '--version' || command === '-v' || (run && name !== 'test' && hasFlag(rest, '--version', '-v'))) {
    say(JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version)
  } else if (command === '--help' || command === '-h') {
    commands.help()
  } else if (!run) {
    throw new Error(`There is no command "${command}".\n\n${HELP}`)
  } else if (name !== 'test' && hasFlag(rest, '--help', '-h')) {
    commands.help()
  } else {
    await run()
  }
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
