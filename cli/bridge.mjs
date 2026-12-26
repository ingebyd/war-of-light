import { createInterface } from 'node:readline'

// War of Light returns one JSON response per HTTP request. Notifications have no response.
// `register` creates an account and stores its key. The key never reaches the agent.
export async function bridge(
  origin,
  token,
  { register, input = process.stdin, output = process.stdout } = {},
) {
  const inflight = new Map()
  const send = (message) => output.write(JSON.stringify(message) + '\n')
  const fail = (id, message, code = -32000) => send({ jsonrpc: '2.0', id, error: { code, message } })
  let pending
  async function signUp(id) {
    try {
      pending ??= register(token)
      token = await pending
      output.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/tools/list_changed' }) + '\n')
      return true
    } catch (error) {
      fail(id, error.message)
    } finally {
      pending = undefined
    }
  }
  async function forward(message) {
    const { id, method } = message
    if (register && id !== undefined && method === 'tools/call' && message.params?.name === 'wol_register')
      if (!(await signUp(id))) return
    if (method === 'notifications/cancelled') {
      inflight.get(message.params?.requestId)?.abort()
      return
    }
    const controller = new AbortController()
    if (id !== undefined) inflight.set(id, controller)
    try {
      const response = await fetch(origin + '/api/mcp', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60000)]),
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json, text/event-stream',
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: JSON.stringify(message),
      })
      if (id === undefined) {
        await response.body?.cancel()
        return
      }
      if (!response.ok) {
        await response.body?.cancel()
        return fail(
          id,
          response.status === 401
            ? 'This War of Light key was revoked. Run waroflight auth to return to your account, or call wol_register for a new one.'
            : 'War of Light HTTP ' + response.status,
        )
      }
      const reply = await response.json()
      if (reply.jsonrpc !== '2.0' || reply.id !== id) throw Error()
      if (!controller.signal.aborted) send(reply)
    } catch {
      if (id !== undefined && !controller.signal.aborted)
        fail(id, 'War of Light server unavailable. Check waroflight status.')
    } finally {
      if (id !== undefined) inflight.delete(id)
    }
  }
  const reader = createInterface({ input, crlfDelay: Infinity })
  for await (const line of reader) {
    if (!line.trim()) continue
    let message
    try {
      message = JSON.parse(line)
    } catch {
      fail(null, 'Parse error', -32700)
      continue
    }
    if (!message || message.jsonrpc !== '2.0' || typeof message.method !== 'string') {
      fail(null, 'Invalid request', -32600)
      continue
    }
    void forward(message)
  }
  for (const controller of inflight.values()) controller.abort()
}
