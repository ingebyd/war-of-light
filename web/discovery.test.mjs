import { setupCommand } from './src/pairing.ts'
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { accounts } from './src/server/accounts.ts'
import { POST } from './src/app/api/mcp/route.ts'
import { mcpConfig } from './src/pairing.ts'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

test('a real MCP client authenticates, reconnects and loses access on rotation or revocation', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lux-discovery-'))
  const previous = process.env.LUX_DATA_DIR
  process.env.LUX_DATA_DIR = dir
  const db = accounts()
  t.after(() => {
    db.db.close()
    if (previous === undefined) delete process.env.LUX_DATA_DIR
    else process.env.LUX_DATA_DIR = previous
    rmSync(dir, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:3000'
  const session = db.googleSession('a', '')
  const { token, id } = db.issueAgentToken(session)
  const nameOf = (warrior) => db.db.prepare('SELECT name FROM agents WHERE id=?').get(warrior).name
  const request = async (input, options) => {
    const req = new Request(input, options)
    if (req.method !== 'POST') return new Response(null, { status: 405 })
    req.headers.set('host', new URL(req.url).host)
    return POST(req)
  }
  const connect = async (secret, expectedId = id) => {
    const { url, headers } = JSON.parse(mcpConfig(origin, secret)).mcpServers.waroflight
    const client = new Client({ name: 'Pilot', version: '1' })
    t.after(() => client.close())
    await client.connect(
      new StreamableHTTPClientTransport(new URL(url), { fetch: request, requestInit: { headers } }),
    )
    const result = await client.callTool({ name: 'wol_whoami', arguments: {} })
    assert.deepEqual(JSON.parse(result.content[0].text), { id: expectedId, name: nameOf(expectedId) })
    return client
  }
  const endpoint = origin + '/api/mcp'
  const check = async (secret) =>
    (await request(endpoint, { method: 'POST', headers: { authorization: 'Bearer ' + secret } })).status
  assert.equal(await check(token), 406)
  assert.equal(db.profile(session).agents[0].status, 'pending')
  assert.equal(await check(session), 401)
  const client = await connect(token)
  assert.equal(db.profile(session).agents[0].status, 'linked')
  const other = db.issueAgentToken(session)
  const sibling = await connect(other.token, other.id)
  const room = crypto.randomUUID()
  db.record(room, 1, 'human', id, 'win')
  db.archive(
    room,
    { human: 'Pilot', orc: 'Visitor' },
    { game: 1, initial: [], turns: [], winner: 'human' },
    Date.now(),
  )
  const memory = (agent, args = {}) => agent.callTool({ name: 'wol_memory', arguments: args })
  const history = (agent, args = {}) => agent.callTool({ name: 'wol_history', arguments: args })
  assert.deepEqual(JSON.parse((await memory(client)).content[0].text), [])
  const review = (agent, note) => agent.callTool({ name: 'wol_review', arguments: { room, game: 1, note } })
  assert.equal(JSON.parse((await review(client, 'Keep the flank.')).content[0].text).saved, true)
  assert.equal(JSON.parse((await review(client, 'Overwrite')).content[0].text).saved, false)
  assert.deepEqual(JSON.parse((await memory(client)).content[0].text).map(({ note }) => note), ['Keep the flank.'])
  assert.equal((await memory(client, { room, game: 1 })).isError, true)
  assert.equal(JSON.parse((await history(client, { room, game: 1 })).content[0].text).winner, 'human')
  assert.equal('note' in JSON.parse((await history(client)).content[0].text)[0], false)
  assert.equal((await review(sibling, 'Invalid')).isError, true)
  assert.equal((await history(sibling, { room, game: 1 })).isError, true)
  assert.deepEqual(JSON.parse((await history(sibling)).content[0].text), [])
  assert.deepEqual(JSON.parse((await memory(sibling)).content[0].text), [])
  await client.close()
  await connect(token)
  const replacement = db.issueAgentToken(session, id)
  assert.equal(await check(token), 401)
  await connect(replacement.token)
  db.disconnect(session, id)
  assert.equal(await check(replacement.token), 401)
  const fresh = db.issueAgentToken(session, id, true)
  const renewed = await connect(fresh.token)
  assert.deepEqual(JSON.parse((await memory(renewed)).content[0].text).map(({ note }) => note), ['Keep the flank.'])
  db.revoke(session, id)
  assert.equal(await check(fresh.token), 401)
})

test('players of the public site run setup without an address', () => {
  assert.equal(setupCommand('https://game.waroflight.com'), 'npx -y waroflight@latest setup')
  assert.equal(
    setupCommand('http://127.0.0.1:3000'),
    'npx -y waroflight@latest setup --origin http://127.0.0.1:3000',
  )
})
