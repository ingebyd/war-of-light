import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { accounts, AccountError, Accounts } from './src/server/accounts.ts'
import { POST as device } from './src/app/api/device/route.ts'
import { POST as mcp } from './src/app/api/mcp/route.ts'
import { POST as rooms } from './src/server/rooms.ts'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'
import { agentPrompt } from './src/prompt.ts'

test('a request expires, can be denied, and only one signed-in account can approve', (t) => {
  const db = new Accounts(':memory:')
  t.after(() => db.db.close())
  const a = db.googleSession('a', ''),
    b = db.googleSession('b', '')
  const rejected = db.startDevice('ZCode', 'Machine')
  db.deviceRequest(a, rejected.code, 'deny')
  assert.throws(() => db.pollDevice(rejected.secret), AccountError)
  const expired = db.startDevice('ZCode', 'Machine')
  db.db.exec('UPDATE device_requests SET expires=0')
  assert.throws(() => db.deviceRequest(a, expired.code, 'approve'), AccountError)
  assert.throws(() => db.pollDevice(expired.secret), AccountError)
  const req = db.startDevice('ZCode', 'Machine')
  assert.throws(() => db.deviceRequest('', req.code, 'approve'), AccountError)
  assert.deepEqual(db.pollDevice(req.secret), { pending: true })
  db.deviceRequest(a, req.code, 'approve')
  assert.throws(() => db.deviceRequest(b, req.code, 'approve'), AccountError)
  assert.throws(() => db.pollDevice(req.code), AccountError)
  const conn = db.pollDevice(req.secret)
  assert.throws(() => db.pollDevice(req.secret), AccountError)
  assert.equal(db.profile(a).agents.length, 0)
  assert.equal(db.profile(a).connections[0].id, conn.id)
  assert.ok(!JSON.stringify(db.profile(a)).includes(conn.token))
  assert.throws(() => db.forgetConnection(b, conn.id), AccountError)
  const warrior = db.createWarrior(a, 'human', 0),
    foreign = db.createWarrior(b, 'human', 0)
  assert.throws(() => db.assign(a, foreign, conn.id), AccountError)
  assert.throws(() => db.assign(b, foreign, conn.id), AccountError)
  const old = db.issueAgentToken(a, warrior)
  db.assign(a, warrior, conn.id)
  assert.equal(db.agentIdentity(old.token), undefined)
  assert.throws(() => db.issueAgentToken(a, warrior), AccountError)
  db.forgetConnection(a, conn.id)
  assert.equal(db.connectionIdentity(conn.token), undefined)
  assert.equal(db.connectionFor(warrior), undefined)
  assert.equal(db.profile(a).agents[0].status, 'disconnected')
})

test('device authorization, two MCP clients and multiple warriors with seat-scoped memory', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lux-dev-'))
  process.env.LUX_DATA_DIR = dir
  const db = accounts()
  t.after(() => {
    db.db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const origin = 'http://127.0.0.1:3000'
  const session = db.googleSession('a', '')
  const post = (data, headers = {}) =>
    device(
      new Request(origin + '/api/device', {
        method: 'POST',
        headers: { host: new URL(origin).host, 'content-type': 'application/json', ...headers },
        body: JSON.stringify(data),
      }),
    )
  const browser = { cookie: 'lux_session=' + session, origin }
  const authorize = async (client) => {
    const req = await (await post({ action: 'start', client, device: 'Test' })).json()
    assert.ok(req.code && req.secret)
    const approval = { action: 'approve', code: req.code }
    assert.equal((await post(approval)).status, 403)
    assert.equal((await post(approval, { ...browser, origin: 'https://other.example' })).status, 403)
    assert.equal((await (await post({ ...approval, action: 'inspect' }, browser)).json()).client, client)
    assert.equal((await post(approval, browser)).status, 200)
    const issued = await (await post({ action: 'poll', secret: req.secret })).json()
    assert.equal((await post({ action: 'poll', secret: req.secret })).status, 410)
    const sdk = new Client({ name: client, version: '1' })
    t.after(() => sdk.close())
    await sdk.connect(
      new StreamableHTTPClientTransport(new URL(origin + '/api/mcp'), {
        requestInit: { headers: { authorization: 'Bearer ' + issued.token } },
        fetch: async (input, options) => {
          const req = new Request(input, options)
          if (req.method !== 'POST') return new Response(null, { status: 405 })
          req.headers.set('host', new URL(origin).host)
          return mcp(req)
        },
      }),
    )
    const call = async (name, args = {}) => {
      const res = await sdk.callTool({ name, arguments: args })
      if (res.isError) throw Error(res.content[0].text)
      return JSON.parse(res.content[0].text)
    }
    return { ...issued, call }
  }
  const a = await authorize('Codex'),
    b = await authorize('ZCode')
  assert.deepEqual((await a.call('wol_whoami')).warriors, [])
  const ids = [db.createWarrior(session, 'human', 0), db.createWarrior(session, 'human', 0)]
  const seats = []
  for (const [i, id] of ids.entries()) {
    db.assign(session, id, a.id)
    const room = async (action, value, room = '') =>
      (
        await rooms(
          new Request(origin + '/api/rooms?id=' + room, {
            method: 'POST',
            headers: { ...browser, 'content-type': 'application/json', 'x-lux-player': 'host' },
            body: JSON.stringify({ action, value }),
          }),
        )
      ).json()
    const r = await room('create', { agentId: id })
    assert.equal(r.linkedAgents.find((w) => w.id === id).client, 'Codex')
    const pass = await room(
      'authorize',
      { side: 'human', invitation: r.invitations.human, agentId: id },
      r.id,
    )
    assert.equal(pass.connection, a.id)
    const prompt = agentPrompt(
      origin,
      'human',
      'One',
      'balanced',
      pass.invitation,
      id,
      'elf',
      pass.connection,
    )
    assert.ok(prompt.includes(a.id) && prompt.includes(id) && !prompt.includes(a.token))
    const args = { invitation: pass.invitation, agent: 'Test', model: 'claude-opus-5-5' }
    await assert.rejects(b.call('wol_join', args))
    const { seat } = await a.call('wol_join', args)
    seats.push(seat)
    await assert.rejects(a.call('wol_join', args))
    await assert.rejects(b.call('wol_state', { seat }))
    assert.equal((await a.call('wol_state', { seat })).side, 'human')
    // Custom instructions from the owner reach only that warrior, with the battle prompt.
    if (i === 0) {
      const warrior = db.profile(session).agents.find((w) => w.id === id)
      assert.equal(warrior.orders, '')
      db.customize(session, { ...warrior, orders: '  Open with the prism.  ' })
      assert.equal(db.profile(session).agents.find((w) => w.id === id).orders, 'Open with the prism.')
      assert.equal((await a.call('wol_state', { seat })).customInstructions, 'Open with the prism.')
      assert.throws(() => db.customize(session, { ...warrior, orders: 'x'.repeat(2001) }))
    } else assert.equal((await a.call('wol_state', { seat })).customInstructions, undefined)
    db.record(r.id, 1, 'human', id, 'win')
    await a.call('wol_review', { room: r.id, game: 1, note: 'Lesson ' + i, seat })
    await assert.rejects(b.call('wol_memory', { seat }))
  }
  assert.equal((await a.call('wol_whoami')).warriors.length, 2)
  await assert.rejects(a.call('wol_memory', {}))
  for (const [i, seat] of seats.entries())
    assert.deepEqual(
      (await a.call('wol_memory', { seat })).map(({ note }) => note),
      ['Lesson ' + i],
    )
  // A new lesson may absorb older ones, and an exact repeat is not saved.
  const memoryRoom = crypto.randomUUID()
  for (const game of [1, 2, 3, 4]) db.record(memoryRoom, game, 'human', ids[1], 'loss')
  const [older] = await a.call('wol_memory', { seat: seats[1] })
  assert.equal(older.note, 'Lesson 1')
  assert.equal((await a.call('wol_review', { room: memoryRoom, game: 1, note: '  lesson   1 ', seat: seats[1] })).saved, false)
  db.reviewNote(ids[1], memoryRoom, 2, 'Guard the east row')
  const merged = await a.call('wol_review', {
    seat: seats[1],
    room: memoryRoom,
    game: 3,
    note: 'Guard the east row and keep a free square by the citadel',
    replaces: [{ room: older.room, game: older.game }, { room: memoryRoom, game: 2 }],
  })
  assert.deepEqual(merged, { saved: true, merged: 2 })
  assert.equal(db.memoryTotal(ids[1]), 1)
  assert.deepEqual(
    (await a.call('wol_memory', { seat: seats[1] })).map(({ note }) => note),
    ['Guard the east row and keep a free square by the citadel'],
  )
  db.assign(session, ids[0], b.id)
  await assert.rejects(a.call('wol_state', { seat: seats[0] }))
  await assert.rejects(b.call('wol_state', { seat: seats[0] }))
  assert.equal(db.memory(ids[0])[0].note, 'Lesson 0')
  assert.equal((await post({ action: 'logout' }, { authorization: 'Bearer ' + a.token })).status, 200)
  assert.equal((await post({ action: 'status' }, { authorization: 'Bearer ' + a.token })).status, 401)
  assert.equal(db.connectionFor(ids[1]), undefined)
  assert.equal(db.connectionFor(ids[0]), b.id)
})
