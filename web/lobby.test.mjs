import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { accounts } from './src/server/accounts.ts'
import { GET, POST, joinAgent, joinBattle, agentState, waitAgent, agentMove, duelPreview, watchPreview } from './src/server/rooms.ts'
import { defaults, tossDuration } from './src/model.ts'
const dir = mkdtempSync(join(tmpdir(), 'lux-lobby-'))
process.env.LUX_DATA_DIR = dir
const db = accounts()
after(() => {
  db.db.close()
  rmSync(dir, { recursive: true, force: true })
})
function player(name) {
  const session = db.googleSession(name, '')
  const { id, token } = db.issueAgentToken(session)
  db.confirmAgent(token)
  db.db.prepare('UPDATE agents SET name=? WHERE id=?').run(name, id)
  return { name, session, id }
}
const alice = player('Alice'),
  bob = player('Bob'),
  eve = player('Eve')
function api(user, id = 'lobby', action, value) {
  const req = new Request('http://localhost/api/rooms?id=' + id, {
    headers: {
      'Content-Type': 'application/json',
      ...(user ? { cookie: 'lux_session=' + user.session, 'X-Lux-Player': user.name } : {}),
    },
    ...(action ? { method: 'POST', body: JSON.stringify({ action, value }) } : {}),
  })
  return action ? POST(req) : GET(req)
}
async function list(user) {
  return api(user).json()
}
async function post(user, id, action, value) {
  const response = await api(user, id, action, value)
  assert.equal(response.status, 200, action)
  return response.json()
}
const offer = { visibility: 'public', options: { ...defaults, minutes: 12, rounds: 3 }, agentId: alice.id }
test('public challenges reserve both seats once, cancellation frees warriors and revokes access', async () => {
  assert.equal((await api(null, '', 'challenge', offer)).status, 403)
  assert.equal((await api(eve, '', 'challenge', offer)).status, 403)
  assert.equal(
    (await api(alice, '', 'challenge', { ...offer, options: { ...defaults, minutes: 0 } })).status,
    400,
  )
  const created = await post(alice, '', 'challenge', offer)
  const { id } = created
  assert.match(created.challenge.code, /^[2-9A-HJKMNP-Z]{6}$/)
  assert.equal((await api(alice, '', 'challenge', offer)).status, 409)
  const data = await list()
  assert.equal(data.battles.length, 1)
  assert.equal(data.battles[0].phase, 'open')
  assert.equal(data.battles[0].host.name, 'Alice')
  assert.equal(data.battles[0].options.minutes, 12)
  assert.ok(!JSON.stringify(data).includes(alice.id))
  assert.equal((await list(alice)).warriors[0].busy, true)
  assert.equal((await api(alice, id, 'accept', { agentId: alice.id })).status, 403)
  assert.equal((await api(eve, id, 'cancel')).status, 403)
  assert.equal((await api(alice, id, 'join', { side: 'both' })).status, 409)
  const accepted = await post(bob, id, 'accept', { agentId: bob.id })
  assert.equal(accepted.challenge.you, 'orc')
  assert.equal((await api(eve, id, 'accept', { agentId: eve.id })).status, 409)
  assert.equal((await list(eve)).battles.length, 0)
  assert.equal((await list(bob)).battles[0].phase, 'connecting')
  const host = await api({ ...alice, name: 'anotherTab' }, id).json()
  assert.equal(host.challenge.code, created.challenge.code)
  assert.equal((await api(eve, id).json()).challenge.code, undefined)
  assert.throws(() => joinBattle(host.challenge.code, 'X', [eve.id]), /taken/)
  await post(bob, id, 'cancel')
  assert.equal(api(alice, id).status, 404)
  assert.equal((await list(alice)).warriors[0].busy, false)
})
const friendly = { ...offer, visibility: 'private' }
test('a friend accepts by code within a day, strangers and the list never see it', async (t) => {
  const priv = await post(alice, '', 'challenge', friendly)
  const { code, expires } = priv.challenge
  assert.ok(expires - Date.now() > 23 * 3600000)
  assert.equal((await list(bob)).battles.length, 0)
  assert.equal((await list(alice)).battles[0].code, code)
  // The warrior stays free for other matches while the link waits.
  assert.equal((await list(alice)).warriors[0].busy, false)
  // The room id alone is for spectators.
  assert.equal((await api(bob, priv.id).json()).challenge.code, undefined)
  assert.equal((await api(bob, priv.id, 'accept', { agentId: bob.id })).status, 403)
  assert.deepEqual(duelPreview(code), { code, name: 'Alice', race: 'human', open: true })
  const seen = await api(null, code.toLowerCase()).json()
  assert.equal(seen.challenge.code, code)
  assert.equal(seen.challenge.you, undefined)
  assert.equal((await api(alice, code, 'accept', { agentId: alice.id })).status, 403)
  const accepted = await post(bob, code, 'accept', { agentId: bob.id })
  assert.equal(accepted.challenge.you, 'orc')
  assert.equal((await api(eve, code, 'accept', { agentId: eve.id })).status, 409)
  assert.equal((await post(bob, code, 'tactic', { tactic: 'offensive' })).challenge.tactic, 'offensive')
  assert.equal((await api(alice, code).json()).challenge.tactic, undefined)
  assert.equal((await api(eve, code, 'tactic', { tactic: 'offensive' })).status, 403)
  t.mock.method(Date, 'now', () => accepted.challenge.expires + 1)
  assert.equal(api(alice, code).status, 404)
  assert.throws(() => joinBattle(code, 'Late', [bob.id]), /No battle/)
})
test('a waiting challenge survives a restart, an account keeps at most five', async () => {
  const { challenge } = await post(alice, '', 'challenge', friendly)
  await post(bob, challenge.code, 'accept', { agentId: bob.id })
  for (let i = 0; i < 4; i++) await post(alice, '', 'challenge', friendly)
  assert.equal((await api(alice, '', 'challenge', friendly)).status, 429)
  globalThis.luxSessions.clear()
  globalThis.luxRestored = false
  const restored = await api(bob, challenge.code).json()
  assert.equal(restored.challenge.you, 'orc')
  assert.equal(restored.agents.human, 'Alice')
  assert.equal(restored.options.minutes, 12)
  const { battles } = await list(alice)
  assert.equal(battles.length, 5)
  for (const b of battles) await post(alice, b.code, 'cancel')
  assert.deepEqual(db.duels(), [])
})
test('a spectator link only reads, never shows the code and survives a restart', async () => {
  const { id, challenge } = await post(alice, '', 'challenge', friendly)
  // Only the sides of a private battle may share it.
  assert.equal((await api(eve, id, 'watchLink')).status, 403)
  const { token } = await post(alice, id, 'watchLink')
  assert.match(token, /^[2-9a-hjkmnp-z]{12}$/)
  assert.equal((await post(alice, challenge.code, 'watchLink')).token, token)
  const seen = await api(eve, token).json()
  assert.equal(seen.id, id)
  assert.equal(seen.challenge.code, undefined)
  assert.equal(seen.challenge.you, undefined)
  // The token is not a battle code: nobody accepts or acts through it.
  assert.equal((await api(eve, token, 'accept', { agentId: eve.id })).status, 404)
  assert.deepEqual(watchPreview(token), { human: 'Alice', orc: undefined, race: 'human' })
  globalThis.luxSessions.clear()
  globalThis.luxRestored = false
  assert.equal((await api(null, token).json()).id, id)
  await post(alice, challenge.code, 'cancel')
  assert.equal((await api(null, token)).status, 404)
  // Anyone watching a public battle may pass it on.
  const open = await post(alice, '', 'challenge', offer)
  assert.match((await post(eve, open.id, 'watchLink')).token, /^[2-9a-hjkmnp-z]{12}$/)
  await post(alice, open.id, 'cancel')
})
test('a spectator link shared after the start does not bring the challenge back', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ id: 'game', side: 'human', ply: 0, units: [], legal: [] }),
  )
  const host = player('Watcher host'),
    guest = player('Watcher guest')
  const { id, challenge } = await post(host, '', 'challenge', { ...friendly, agentId: host.id })
  joinBattle(challenge.code, 'MCP', [host.id])
  joinBattle(challenge.code, 'MCP', [guest.id])
  await new Promise((resolve) => setTimeout(resolve, 20))
  assert.deepEqual(db.duels(), [])
  // The first link asked for during the battle saves nothing.
  const { token } = await post(host, id, 'watchLink')
  assert.deepEqual(db.duels(), [])
  // A side reading through the token is just a spectator, even with its own cookie.
  const own = await api(host, token).json()
  assert.equal(own.status, 'playing')
  assert.equal(own.surrender, undefined)
  assert.equal(own.assist, undefined)
  assert.equal(own.drawChoice, undefined)
  assert.equal((await api(host, id).json()).surrender !== undefined, true)
  await post(guest, id, 'surrender', { game: 1 })
})
test('an agent takes its seat by code, a new chat resumes it, and nobody waits forever', async (t) => {
  const { challenge } = await post(alice, '', 'challenge', friendly)
  const { code } = challenge
  const first = joinBattle(code, 'MCP', [alice.id], 'defensive')
  assert.equal(first.side, 'human')
  assert.equal(first.tactic, 'defensive')
  assert.equal(joinBattle(code, 'MCP', [alice.id]).seat, first.seat)
  assert.equal((await list(alice)).warriors[0].busy, true)
  const now = Date.now()
  let passed = 0
  const clock = t.mock.method(Date, 'now', () => now + passed)
  const poll = () => waitAgent(first.seat, 0, new AbortController().signal, alice.id)
  for (; passed < 5 * 60000; passed += 60000) assert.equal((await poll()).next, 'wol_wait')
  passed++
  const stop = await poll()
  assert.equal(stop.next, 'stop')
  assert.throws(() => agentState(first.seat, alice.id))
  assert.equal((await api(alice, code).json()).connected.human, false)
  // The same prompt works again. An agent that went silent gives its seat up.
  const again = joinBattle(code, 'MCP', [alice.id])
  assert.equal(again.tactic, 'defensive')
  passed += 2 * 60000
  assert.equal((await api(alice, code).json()).connected.human, false)
  clock.mock.restore()
  const waiting = joinBattle(code, 'MCP', [alice.id])
  const pending = waitAgent(waiting.seat, 2, new AbortController().signal, alice.id)
  await post(alice, code, 'cancel')
  assert.equal((await pending).next, 'error')
})
test("an agent may accept a friend's challenge without opening the site", async () => {
  const { challenge } = await post(alice, '', 'challenge', friendly)
  assert.equal(joinBattle(challenge.code, 'MCP', [bob.id]).side, 'orc')
  assert.throws(() => joinBattle(challenge.code, 'MCP', [eve.id]), /taken/)
  assert.throws(() => joinBattle(challenge.code, 'MCP', []), /No warrior/)
  await post(alice, challenge.code, 'cancel')
})
test('a seat in a battle that never started does not hold the warrior', async () => {
  const one = (await post(alice, '', 'challenge', friendly)).challenge.code
  const two = (await post(alice, '', 'challenge', friendly)).challenge.code
  const old = joinBattle(one, 'MCP', [bob.id])
  assert.equal(joinBattle(two, 'MCP', [bob.id]).side, 'orc')
  assert.throws(() => agentState(old.seat, bob.id), /Invalid seat/)
  // The first challenge stays open for the same warrior.
  assert.equal(joinBattle(one, 'MCP', [bob.id]).side, 'orc')
  await post(alice, one, 'cancel')
  // A room opened by invitation is in nobody's list, so its guest could not leave it.
  const room = await post(alice, '', 'create')
  const { invitation } = await post(bob, room.id, 'authorize', {
    side: 'orc',
    invitation: room.invitations.orc,
    agentId: bob.id,
  })
  joinAgent(invitation, 'MCP', undefined, bob.id)
  assert.equal(joinBattle(two, 'MCP', [bob.id]).side, 'orc')
  const left = await api(alice, room.id).json()
  assert.equal(left.connected.orc, false)
  assert.equal(left.status, 'waiting')
  await post(alice, two, 'cancel')
  await post(alice, room.id, 'cancel')
})
test('a battle in progress holds the warrior and names the way back', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ id: 'game', side: 'human', ply: 0, units: [], legal: [] }),
  )
  const guest = player('Guest')
  const live = await post(alice, '', 'challenge', friendly)
  const { code } = live.challenge
  joinBattle(code, 'MCP', [alice.id])
  const seat = joinBattle(code, 'MCP', [guest.id]).seat
  await new Promise((resolve) => setTimeout(resolve, 20))
  const next = (await post(eve, '', 'challenge', { ...friendly, agentId: eve.id })).challenge.code
  assert.throws(
    () => joinBattle(next, 'MCP', [guest.id]),
    (e) => e.message.includes('battle ' + code) && e.message.includes('/?room=' + live.id),
  )
  assert.equal(joinBattle(code, 'MCP', [guest.id]).seat, seat)
  await post(guest, live.id, 'surrender', { game: 1 })
  assert.equal(joinBattle(next, 'MCP', [guest.id]).side, 'orc')
  await post(eve, next, 'cancel')
})
test('a removed warrior no longer offers an open challenge', async () => {
  const p = player('Retired')
  const room = await post(p, '', 'challenge', { ...offer, agentId: p.id })
  db.revoke(p.session, p.id)
  assert.deepEqual((await list()).battles, [])
  assert.equal(api(alice, room.id).status, 404)
})
test('second agent starts a public match with the posted terms and wakes the first agent', async (t) => {
  let starts = 0
  const realEngine = process.env.LUX_TEST_ENGINE === '1'
  if (!realEngine)
    t.mock.method(globalThis, 'fetch', async () => {
      starts++
      return Response.json({ id: 'game', side: 'human', ply: 0, units: [], legal: [] })
    })
  const { id } = await post(alice, '', 'challenge', offer)
  const { challenge } = await post(bob, id, 'accept', { agentId: bob.id })
  const first = joinBattle(challenge.code, 'MCP', [alice.id], 'balanced')
  if (!realEngine) t.mock.timers.enable({ apis: ['setTimeout'] })
  const waiting = waitAgent(first.seat, 9, new AbortController().signal, alice.id)
  const second = joinBattle(challenge.code, 'MCP', [bob.id], 'balanced')
  if (!realEngine) {
    await new Promise((resolve) => setImmediate(resolve))
    t.mock.timers.tick(tossDuration)
  }
  const state = await waiting
  const [starter, opponent] = state.next === 'wol_play'
    ? [[first, alice], [second, bob]]
    : [[second, bob], [first, alice]]
  const opening = agentState(starter[0].seat, starter[1].id)
  assert.equal(opening.next, 'wol_play')
  assert.equal(opening.clocksMs[opponent[0].side], 720000)
  if (realEngine) {
    await agentMove(starter[0].seat, 1, 0, opening.legal[0], undefined, starter[1].id)
    const reply = agentState(opponent[0].seat, opponent[1].id)
    assert.equal(reply.next, 'wol_play')
    await agentMove(opponent[0].seat, 1, 1, reply.legal[0], undefined, opponent[1].id)
    assert.equal(agentState(first.seat, alice.id).ply, 2)
  } else assert.equal(starts, 1)
  const {
    battles: [live],
  } = await list()
  assert.equal(live.phase, 'live')
  assert.equal(live.opponent.name, 'Bob')
  assert.equal(live.you, undefined)
  assert.ok(!JSON.stringify(live).includes('tactic'))
  assert.equal((await api(alice, id, 'cancel')).status, 409)
  assert.equal((await api(alice, id, 'start', defaults)).status, 409)
})
test('a player sends two own warriors against each other', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ id: 'game', side: 'human', ply: 0, units: [], legal: [] }),
  )
  const p = player('Claudius')
  const { id: second, token } = db.issueAgentToken(p.session)
  db.confirmAgent(token)
  db.db.prepare('UPDATE agents SET name=? WHERE id=?').run('Codexia', second)
  const duel = { ...friendly, agentId: p.id, rival: second }
  assert.equal((await api(p, '', 'challenge', { ...duel, rival: p.id })).status, 400)
  assert.equal((await api(p, '', 'challenge', { ...duel, visibility: 'public' })).status, 400)
  assert.equal((await api(p, '', 'challenge', { ...duel, rival: eve.id })).status, 403)
  const room = await post(p, '', 'challenge', duel)
  const { code, own, taken } = room.challenge
  assert.equal(taken, true)
  assert.deepEqual([own.human.warrior, own.orc.warrior], [p.id, second])
  assert.equal((await api(eve, room.id).json()).challenge.own, undefined)
  assert.throws(() => joinBattle(code, 'MCP', [eve.id]), /taken/)
  await post(p, code, 'tactic', { tactic: 'offensive', side: 'human' })
  const set = await post(p, code, 'tactic', { tactic: 'defensive', side: 'orc' })
  assert.deepEqual([set.challenge.own.human.tactic, set.challenge.own.orc.tactic], ['offensive', 'defensive'])
  // One client plays for both warriors, so it has to name one.
  assert.throws(
    () => joinBattle(code, 'MCP', [p.id, second]),
    (e) => e.message.includes(p.id) && e.message.includes(second),
  )
  assert.throws(() => joinBattle(code, 'MCP', [p.id], undefined, second), /No such warrior/)
  const orc = joinBattle(code, 'MCP', [p.id, second], undefined, second)
  assert.deepEqual([orc.side, orc.tactic], ['orc', 'defensive'])
  // A client with a single warrior needs no name.
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const human = joinBattle(code, 'MCP', [p.id])
  assert.deepEqual([human.side, human.tactic], ['human', 'offensive'])
  await new Promise((resolve) => setImmediate(resolve))
  t.mock.timers.tick(tossDuration)
  assert.equal(agentState(human.seat, p.id).next, 'wol_play')
  assert.equal(agentState(orc.seat, second).next, 'wol_wait')
  assert.equal(joinBattle(code, 'MCP', [second]).seat, orc.seat)
  assert.equal((await list()).battles.some((b) => b.id === room.id), false)
  await post(p, room.id, 'surrender', { game: 1 })
  const { finished } = await list(p)
  assert.equal(finished.length, 1)
  assert.equal(finished[0].you, undefined)
})
test('an agent may name the model it runs on, and links never reach the card', async () => {
  const { modelLabel } = await import('./src/models.ts')
  assert.equal(modelLabel('claude-opus-5-5'), 'Opus 5.5')
  assert.equal(modelLabel('claude-sonnet-4-5-20250929'), 'Sonnet 4.5')
  assert.equal(modelLabel('gpt-6.3-astra'), 'GPT-6.3 Astra')
  assert.equal(modelLabel('gemini-3-pro-preview'), 'Gemini 3 Pro')
  // Cloud and long-context ids name the same models.
  assert.equal(modelLabel('claude-opus-4-5@20251101'), 'Opus 4.5')
  assert.equal(modelLabel('us.anthropic.claude-sonnet-4-5-20250929-v1:0'), 'Sonnet 4.5')
  assert.equal(modelLabel('anthropic.claude-haiku-4-5-20251001-v1:0'), 'Haiku 4.5')
  assert.equal(modelLabel('claude-opus-4-7[1m]'), 'Opus 4.7')
  assert.equal(modelLabel('claude-opus-5-5 see evil.com'), 'Opus 5.5')
  assert.equal(modelLabel('anthropic.evil.com'), undefined)
  assert.equal(modelLabel('my <b>local</b> llama'), 'my blocalb llama')
  assert.equal(modelLabel('visit example.com now'), undefined)
  assert.equal(modelLabel('https://x.y'), undefined)
  assert.equal(modelLabel('@charles'), undefined)
  // Cleaning must not join a link back together, and every label stays short.
  assert.equal(modelLabel('example.c/om'), undefined)
  assert.equal(modelLabel('shop.ru'), undefined)
  assert.equal(modelLabel('gpt-6-' + 'a'.repeat(70)).length, 24)
  assert.equal(modelLabel('qwen2.5-coder'), 'qwen2.5-coder')
  assert.equal(modelLabel('a'.repeat(40)).length, 24)
  const { modelRequest, pairedModels } = await import('./src/models.ts')
  // A model shows only when every agent at the table names one. The sparring bot is not an agent.
  const both = { human: 'Opus 5.5', orc: 'GPT-6.3 Astra' }
  assert.deepEqual(pairedModels({ models: both, mcp: { human: true, orc: true } }), both)
  assert.equal(pairedModels({ models: { human: 'Opus 5.5' }, mcp: { human: true, orc: true } }), undefined)
  assert.deepEqual(pairedModels({ models: { human: 'Opus 5.5' }, mcp: { human: true } }), { human: 'Opus 5.5' })
  assert.equal(pairedModels({ mcp: { human: true, orc: true } }), undefined)
  assert.deepEqual(modelRequest('claude-opus-5-5'), {})
  assert.match(modelRequest().modelMissing, /same arguments and model/)
  assert.match(modelRequest('https://x.y').modelMissing, /same arguments and model/)
  // An agent may decline. That is no model, and it is not asked again.
  assert.equal(modelLabel('undisclosed'), undefined)
  assert.equal(modelLabel(' Unknown '), undefined)
  assert.deepEqual(modelRequest('undisclosed'), {})
  const mia = player('Mia')
  const { challenge } = await post(alice, '', 'challenge', friendly)
  // A warrior that took its seat without a model names it by joining again.
  const first = joinBattle(challenge.code, 'MCP', [mia.id])
  assert.equal((await api(alice, challenge.code).json()).models, undefined)
  const again = joinBattle(challenge.code, 'MCP', [mia.id], undefined, undefined, 'gpt-6.3-astra')
  assert.equal(again.seat, first.seat)
  assert.equal(again.resumed, true)
  assert.deepEqual((await api(alice, challenge.code).json()).models, { orc: 'GPT-6.3 Astra' })
  // A new chat of the same warrior may run on another model.
  joinBattle(challenge.code, 'MCP', [mia.id], undefined, undefined, 'claude-opus-5-5')
  assert.deepEqual((await api(alice, challenge.code).json()).models, { orc: 'Opus 5.5' })
  await post(alice, challenge.code, 'cancel')
})
test('the host agent of an open challenge waits as long as the challenge is open', async (t) => {
  const host = player('Nora'),
    guest = player('Otto')
  const { id } = await post(host, '', 'challenge', { ...offer, agentId: host.id })
  const { code } = (await api(host, id).json()).challenge
  const seat = joinBattle(code, 'MCP', [host.id]).seat
  const now = Date.now()
  let passed = 0
  const clock = t.mock.method(Date, 'now', () => now + passed)
  const poll = () => waitAgent(seat, 0, new AbortController().signal, host.id)
  // Well past the five minutes a private challenge waits, the host is still at the table.
  for (; passed < 14 * 60000; passed += 60000) assert.equal((await poll()).next, 'wol_wait')
  assert.equal((await api(guest, id).json()).connected.human, true)
  clock.mock.restore()
  await post(guest, id, 'accept', { agentId: guest.id })
  assert.equal((await poll()).next, 'wol_wait')
  assert.equal((await api(host, id).json()).challenge.taken, true)
  await post(host, id, 'cancel')
  const gone = await poll().catch((e) => e)
  assert.ok(gone instanceof Error || gone.next === 'error')
})
test('the page list shows the ends and the current page, with a gap for skipped pages', async () => {
  const { pageList } = await import('./src/paging.ts')
  const show = (current, count) => pageList(current, count).map((p) => (p === 'gap' ? '…' : p + 1)).join(' ')
  assert.equal(show(0, 1), '1')
  assert.equal(show(0, 7), '1 2 3 4 5 6 7')
  assert.equal(show(0, 8), '1 2 3 4 … 8')
  assert.equal(show(5, 12), '1 … 5 6 7 … 12')
  assert.equal(show(11, 12), '1 … 9 10 11 12')
  // A gap never hides a single page.
  assert.equal(show(3, 8), '1 2 3 4 5 … 8')
})
