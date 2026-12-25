import { createInterface } from 'node:readline'

const tools = [
  { name: 'inspect_trace', description: 'Read the synthetic UI actions and expectations chosen at launch.' },
  { name: 'replay_trace', description: 'Run the configured local Blood project test and return its outcome and regression source.' },
].map(tool => ({ ...tool, inputSchema: { type: 'object', properties: {}, additionalProperties: false } }))

export function handler(trace, run) {
  const versions = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
  let ready = false
  return message => {
    const { id, method, params = {} } = message ?? {}
    const error = (code, message) => ({ jsonrpc: '2.0', id: id ?? null, error: { code, message } })
    const ok = result => ({ jsonrpc: '2.0', id, result })
    if (message?.jsonrpc !== '2.0' || typeof method !== 'string') return error(-32600, 'Invalid request')
    if (id === undefined) return
    if (method === 'initialize') {
      ready = true
      return ok({
        protocolVersion: versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[0],
        capabilities: { tools: {} },
        serverInfo: { name: 'blood-native-replay', version: '0.1.0' },
      })
    }
    if (method === 'ping') return ok({})
    if (!ready) return error(-32002, 'Initialize first')
    if (method === 'tools/list') return ok({ tools })
    if (method !== 'tools/call') return error(-32601, 'Unknown method')
    const args = params?.arguments ?? {}
    if (!tools.some(t => t.name === params?.name) || typeof args !== 'object' || Array.isArray(args) || Object.keys(args).length) {
      return error(-32602, 'Choose a listed tool with no arguments')
    }
    try {
      const data = params.name === 'inspect_trace' ? trace : run()
      return ok({ content: [{ type: 'text', text: JSON.stringify(data) }] })
    } catch {
      return ok({ isError: true, content: [{ type: 'text', text: 'Replay failed to run. Check the project with the local CLI.' }] })
    }
  }
}

export async function serve(trace, run) {
  const reply = handler(trace, run)
  for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
    let response
    try {
      response = reply(JSON.parse(line))
    } catch {
      response = { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Invalid JSON' } }
    }
    if (response) process.stdout.write(JSON.stringify(response) + '\n')
  }
}
