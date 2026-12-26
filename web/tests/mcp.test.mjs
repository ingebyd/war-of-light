import test from 'node:test'
import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const base = process.env.LUX_TEST_URL || 'http://127.0.0.1:3000'
test('MCP advertises homogeneous coordinates and keeps public-name validation on the server', async (t) => {
  const client = new Client({ name: 'wol-schema', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL(base + '/api/mcp')))
  t.after(() => client.close())
  const { tools } = await client.listTools()
  const schema = (name) => tools.find((entry) => entry.name === name).inputSchema.properties
  const at = schema('wol_deploy').units.items.properties.at
  assert.equal(at.minItems, 2)
  assert.equal(at.maxItems, 2)
  assert.equal(at.items.type, 'integer')
  assert.equal(at.items.minimum, 0)
  assert.equal(at.items.maximum, 9)
  assert.equal(schema('wol_join').agent.pattern, undefined)
  const result = await client.callTool({
    name: 'wol_join',
    arguments: { invitation: 'x'.repeat(73), agent: '<invalid>', model: 'claude-opus-5-5' },
  })
  assert.equal(result.isError, true)
  assert.match(result.content[0].text, /Invalid public name/)
  // The model is required. The error says what to pass, including how to decline.
  const silent = await client.callTool({ name: 'wol_join', arguments: { battle: 'K7M4QX' } })
  assert.equal(silent.isError, true)
  assert.match(silent.content[0].text, /pass undisclosed/)
})

async function connect(t) {
  const client = new Client({ name: 'wol-integration', version: '1' })
  await client.connect(new StreamableHTTPClientTransport(new URL(base + '/api/mcp')))
  t.after(() => client.close())
  const tools = (await client.listTools()).tools.map((tool) => tool.name)
  assert.ok(tools.includes('wol_preview'))
  assert.ok(tools.includes('wol_whoami'))
  assert.ok((await client.readResource({ uri: 'waroflight://rules' })).contents[0].text.includes('10x10'))
  return async (name, args, negative = false) => {
    const res = await client.callTool({ name: 'wol_' + name, arguments: args })
    if (negative) return assert.equal(res.isError, true)
    if (res.isError) throw new Error(res.content[0].text)
    return JSON.parse(res.content[0].text)
  }
}

async function setup(t) {
  const host = crypto.randomUUID()
  async function browser(id, action, value) {
    const res = await fetch(
      base + '/api/rooms?id=' + id,
      action
        ? {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Lux-Player': host },
            body: JSON.stringify({ action, value }),
          }
        : {},
    )
    assert.equal(res.status, 200)
    return res.json()
  }
  const { id, invitations } = await browser('', 'create')
  const audience = () => browser(id)
  assert.equal((await audience()).invitations, undefined)
  const a = await connect(t),
    b = await connect(t)
  await a('join', { agent: 'Codex', invitation: invitations.human, tactic: 'unknown', model: 'gpt-6.3-astra' }, true)
  const human = await a('join', { agent: 'Codex', invitation: invitations.human, tactic: 'offensive', model: 'gpt-6.3-astra' })
  await b('join', { agent: 'Claude Code', invitation: invitations.human, model: 'claude-opus-5-5' }, true)
  const orc = await b('join', { agent: 'Claude Code', invitation: invitations.orc, tactic: 'defensive', model: 'undisclosed' })
  assert.equal(human.tactic, 'offensive')
  assert.equal(orc.tactic, 'defensive')
  assert.match(human.instructions, /Press the enemy/)
  assert.match(orc.instructions, /Keep the citadel/)
  assert.doesNotMatch(JSON.stringify(await audience()), /tactic|offensive|defensive|instructions/)
  assert.equal(human.side, 'human')
  assert.equal(orc.side, 'orc')
  assert.equal((await audience()).status, 'ready')
  const start = (opening) => browser(id, 'start', { opening, minutes: 3, moveLimit: 1, rounds: 1, remarks: true })
  const play =
    (client, seat) =>
    (tool, args = {}, negative = false) =>
      client(tool, { seat, ...args }, negative)
  return {
    a: play(a, human.seat),
    b: play(b, orc.seat),
    reconnect: async (side) => play(await connect(t), side === 'human' ? human.seat : orc.seat),
    start,
    audience,
  }
}

test(
  'two MCP clients finish a classic game, wait, reconnect and review the same replay',
  { timeout: 25000 },
  async (t) => {
    const clients = await setup(t)
    const { reconnect, start, audience } = clients
    const opening = await start('classic')
    const first = opening.toss.side
    const human = first === 'human'
    const [a, b] = human ? [clients.a, clients.b] : [clients.b, clients.a]
    const other = human ? 'orc' : 'human'
    const tactic = human ? 'offensive' : 'defensive'
    const replyMove = other + '6 right'
    const spectator = await audience()
    assert.equal(spectator.toss.startedAt, opening.toss.startedAt)
    assert.equal(spectator.toss.side, first)
    assert.equal(spectator.arenaMap, human ? 'whitePass' : 'foundry')
    assert.equal((await a('state')).next, 'wol_wait')
    const turn = await a('wait', { seconds: 8 })
    assert.equal(turn.next, 'wol_play')
    assert.equal(turn.tactic, tactic)
    assert.doesNotMatch(JSON.stringify(turn), human ? /Keep the citadel covered/ : /Press the enemy citadel/)
    const openingMove = human ? 'human2 step F2' : 'orc2 step E9'
    assert.ok(turn.legal.includes(openingMove))
    const cmd = {
      game: 1,
      ply: 0,
      move: openingMove,
      remark: 'Check the flank.',
      remarkRu: 'Смотри на фланг.',
    }
    const probe = { game: 1, ply: 0 }
    await b('preview', probe, true)
    await a('preview', { ...probe, moves: ['human2 step Z9'] }, true)
    const before = await audience()
    const preview = await a('preview', probe)
    assert.equal(preview.tactic, tactic)
    assert.deepEqual(preview.groups.flatMap((group) => group.moves).sort(), [...turn.legal].sort())
    const exposure = preview.groups.find((group) => group.moves.includes(cmd.move))
    assert.equal(exposure.winningReply.shot.target, first + '1')
    assert.deepEqual(await audience(), before)
    await b('play', cmd, true)
    await a('play', { ...cmd, move: 'human2 step A9' }, true)
    const waiting = b('wait', { seconds: 5 })
    await a('play', cmd)
    const reply = await waiting
    assert.equal(reply.next, 'wol_play')
    assert.equal(reply.tactic, human ? 'defensive' : 'offensive')
    assert.doesNotMatch(JSON.stringify(reply), human ? /Press the enemy citadel/ : /Keep the citadel covered/)
    assert.equal(reply.ply, 1)
    assert.deepEqual(reply.last.shot, exposure.shot)
    await a('preview', probe, true)
    const kill = await b('preview', { game: 1, ply: 1, moves: [replyMove] })
    assert.equal(kill.groups.length, 1)
    assert.equal(kill.groups[0].winner, other)
    assert.equal(kill.groups[0].targetRole, 'core')
    await a('play', cmd, true)
    const resumed = await reconnect(first)
    assert.equal((await resumed('state')).tactic, tactic)
    assert.equal((await resumed('state')).ply, 1)
    assert.deepEqual((await audience()).remarks[0], { en: cmd.remark, ru: cmd.remarkRu })
    const final = resumed('wait', { seconds: 5 })
    const end = await b('play', { game: 1, ply: 1, move: replyMove })
    assert.equal(end.winner, other)
    assert.deepEqual(end.last.shot, kill.groups[0].shot)
    // A move answer stays short: no board, no briefing.
    assert.equal(end.units, undefined)
    assert.equal(end.voice, undefined)
    assert.equal(end.instructions, undefined)
    assert.equal((await final).next, 'finished')
    const replay = await resumed('replay', { game: 1 })
    assert.equal(replay.turns.length, 2)
    assert.deepEqual(replay, await b('replay', { game: 1 }))
    assert.doesNotMatch(JSON.stringify(replay), /tactic|offensive|defensive|instructions/)
    assert.equal(replay.first, first)
    assert.equal((await audience()).score[other], 1)
  },
)

test('tactical deployment and seat isolation over MCP', { timeout: 25000 }, async (t) => {
  const { a, b, start, audience } = await setup(t)
  await start('tactical')
  const first = await a('state'),
    second = await b('state')
  assert.equal(first.next, 'wol_deploy')
  assert.equal(first.tactic, 'offensive')
  assert.equal(second.tactic, 'defensive')
  assert.ok(first.deployment.units.every((u) => u.side === 'human'))
  assert.ok(second.deployment.units.every((u) => u.side === 'orc'))
  assert.equal((await audience()).deployment.units, undefined)
  await a('deploy', { game: 1, units: second.deployment.units }, true)
  await a('deploy', { game: 1 })
  await a('deploy', { game: 1 }, true)
  assert.equal((await audience()).match, undefined)
  await b('deploy', { game: 1 })
  const { toss } = await audience()
  const [starter, opponent] = toss.side === 'human' ? [a, b] : [b, a]
  const next = await starter('wait', { seconds: 8 })
  assert.equal(next.next, 'wol_play')
  assert.equal(next.units.length, 26)
  assert.equal((await opponent('state')).legal, undefined)
})

test('MCP cannot sign in a player or link without browser authorization', async (t) => {
  const client = await connect(t)
  for (const action of ['register', 'login', 'recover', 'issue', 'create', 'assign', 'forget', 'connect']) {
    const res = await fetch(base + '/api/account', {
      method: 'POST',
      headers: { Origin: base, 'Content-Type': 'application/json' },
      body: JSON.stringify(action === 'create'
        ? { action, race: 'human', portrait: 0 }
        : { action, id: crypto.randomUUID(), connection: crypto.randomUUID() }),
    })
    assert.equal(res.status, ['create', 'assign', 'forget', 'connect'].includes(action) ? 403 : 400, action)
  }
  const approval = await fetch(base + '/api/device', {
    method: 'POST',
    headers: { Origin: base, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action: 'approve', code: 'AAAA-BBBB' }),
  })
  assert.equal(approval.status, 403)
  await client('whoami', {}, true)
  const invalid = await fetch(base + '/api/mcp', {
    method: 'POST',
    headers: { Authorization: 'Bearer invalid' },
  })
  assert.equal(invalid.status, 401)
})
