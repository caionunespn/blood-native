import { readFileSync } from 'node:fs'

const scalar = new Set(['bool', 'i32', 'u32', 'f64', 'str'])
const reserved = new Set('fn let mut move enum struct const pub priv test namespace error if else while for in break continue match return catch fails provide impl type true false as is'.split(' '))

function fields(value, allowed) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a module or method object')
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) throw new Error(`Unknown field: ${key}`)
  }
}

function identifier(value, kind) {
  if (typeof value !== 'string' || !/^[a-zA-Z][a-zA-Z0-9_]*$/.test(value) || ['constructor', 'prototype'].includes(value)) {
    throw new Error(`Invalid ${kind} name`)
  }
}

function checkType(type) {
  if (typeof type !== 'string' || !(scalar.has(type) || /^[A-Z][A-Za-z0-9_]*$/.test(type))) {
    throw new Error('Use bool, i32, u32, f64, str or a named Blood record')
  }
}

function method(module, entry, names) {
  fields(entry, ['as', 'method', 'event', 'args', 'returns'])
  const { as: name, args = [], returns: type } = entry
  if (typeof name !== 'string' || !/^[a-z][a-z0-9]*(_[a-z0-9]+)*$/.test(name) || reserved.has(name)) {
    throw new Error('Give each binding a snake_case name in "as"')
  }
  if (('event' in entry) === ('method' in entry)) throw new Error('Choose exactly one method or event')
  const listen = 'event' in entry
  const target = listen ? entry.event : entry.method
  if (listen && typeof target === 'string') {
    for (const part of target.split('.')) identifier(part, 'event')
  } else identifier(target, 'native')
  if (!Array.isArray(args)) throw new Error('"args" must be an array of Blood types')
  args.forEach(checkType)
  checkType(type)
  const result = name.split('_').map((part) => part[0].toUpperCase() + part.slice(1)).join('') + 'Result'
  if (names.has(result)) throw new Error(`Duplicate binding type: ${result}`)
  names.add(result)
  const types = new Set([...args, type])
  let generic = 'Msg'
  for (let i = 1; types.has(generic); i++) generic = 'Msg' + i
  const params = args.map((arg, i) => `, arg${i}: ${arg}`).join('')
  const encoded = args.map((_, i) => '${std.json.encode(arg' + i + ')}').join(',')
  const value = type === 'str' ? 'reply.body.clone()' : `std.json.decode<${type}>(reply.body) catch { _ => return send(.Invalid) }`
  return `@derive(Eq)
pub enum ${result} { Ok(${type}), Missing, Failed(str), Invalid }

pub fn ${name}<${generic}>(mut v: native.View<${generic}>, key: str${params}, send: |move ${result}| -> ${generic}) {
    v.${listen ? 'listen' : 'call'}(key, "${module}", "${target}", "[${encoded}]") { move reply =>
        if !reply.ok {
            if reply.status == 404 { return send(.Missing) }
            return send(.Failed(reply.body.clone()))
        }
        let value = ${value}
        send(.Ok(move value))
    }
}`
}

export function generateModule(spec) {
  fields(spec, ['module', 'bindings', 'namespace'])
  identifier(spec.module, 'module')
  const namespace = spec.namespace ?? 'app'
  identifier(namespace, 'namespace')
  if (reserved.has(namespace)) throw new Error('Invalid namespace name')
  if (!Array.isArray(spec.bindings) || !spec.bindings.length) throw new Error('Provide at least one binding')
  const names = new Set()
  const body = spec.bindings.map((entry) => method(spec.module, entry, names))
  return `namespace ${namespace}\n\n${body.join('\n\n')}\n`
}

export function printModule(args) {
  if (args.length !== 1) throw new Error('Usage: blood-native module <contract.json>')
  process.stdout.write(generateModule(JSON.parse(readFileSync(args[0], 'utf8'))))
}
