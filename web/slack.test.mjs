import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const dir = mkdtempSync(join(tmpdir(), 'lux-slack-'))
process.env.LUX_DATA_DIR = dir
const { accounts } = await import('./src/server/accounts.ts')
const { GET, POST, joinBattle } = await import('./src/server/rooms.ts')
const { challengeMessage, display, endMessage, startMessage } = await import('./src/server/slack.ts')
const { defaults } = await import('./src/model.ts')
const { saveCard, savedCard } = await import('./src/server/cardStore.ts')
const db = accounts()
after(() => {
  db.db.close()
  rmSync(dir, { recursive: true, force: true })
})
function player(name, staff) {
  const session = db.googleSession(name, '')
  const { id, token } = db.issueAgentToken(session)
  db.confirmAgent(token)
  db.db.prepare('UPDATE agents SET name=? WHERE id=?').run(name + 'Warrior', id)
  if (staff !== undefined) db.setStaff(db.owner(session), staff)
  return { name, session, id }
}
function api(user, id = '', action, value) {
  const req = new Request('http://localhost/api/rooms?id=' + id, {
    headers: { 'Content-Type': 'application/json', cookie: 'lux_session=' + user.session, 'X-Lux-Player': user.name },
    ...(action ? { method: 'POST', body: JSON.stringify({ action, value }) } : {}),
  })
  return action ? POST(req) : GET(req)
}
const settle = () => new Promise((resolve) => setTimeout(resolve, 40))
// Slack calls are recorded, the arena answers with a fresh match.
function wire(t) {
  const calls = []
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (String(url).startsWith('https://slack.com/api/')) {
      calls.push({ method: String(url).split('/').pop(), body: JSON.parse(init.body) })
      return Response.json({ ok: true, ts: '100.' + calls.length })
    }
    return Response.json({ id: 'game', side: 'human', ply: 0, units: [], legal: [] })
  })
  return calls
}
const options = { ...defaults, minutes: 12, rounds: 3 }
const battle = {
  id: 'room',
  watch: 'abcdefghjkmn',
  code: 'ABC234',
  open: true,
  rounds: 3,
  minutes: 12,
  human: { warrior: 'ShadowWarrior', race: 'orc', staff: 'Marko' },
  orc: { warrior: 'DeepCombat', race: 'human', staff: 'Vlad' },
  score: { human: 2, orc: 1 },
}
const origin = 'https://game.example.com'

test('a colleague shows as first name and warrior, anyone else as the warrior alone', () => {
  assert.equal(display(battle.human), 'Marko (ShadowWarrior)')
  assert.equal(display({ warrior: 'Guest', race: 'elf' }), 'Guest')
  assert.equal(display({ warrior: 'Nameless', race: 'elf', staff: '' }), 'Nameless')
})
test('an open challenge passes on its code, a private one only the spectator link', () => {
  const open = challengeMessage(battle, origin).blocks[0].text.text
  assert.match(open, /<https:\/\/game\.example\.com\/duel\/ABC234\|Accept the challenge>/)
  assert.match(open, /\/watch\/abcdefghjkmn\|Watch>/)
  const closed = challengeMessage({ ...battle, open: false, code: undefined }, origin).blocks[0].text.text
  assert.doesNotMatch(closed, /duel/)
  assert.match(closed, /private battle/)
})
test('start and result lines fill every placeholder and pick the right outcome', () => {
  const start = startMessage(battle, origin, () => 0.99).text
  assert.doesNotMatch(start, /\{\w+\}/)
  assert.match(start, /^\*Vlad \(DeepCombat\)\* \(Humans\) joined the battle\.\n/)
  for (const outcome of ['rout', 'close', 'comeback', 'surrender', 'timeout']) {
    const { text, blocks } = endMessage({ ...battle, result: { winner: 'human', outcome } }, origin, () => 0)
    assert.doesNotMatch(text, /\{\w+\}/, outcome)
    assert.match(blocks[1].image_url, /\/api\/card\/abcdefghjkmn\?v=end-2-1$/)
  }
  const draw = endMessage({ ...battle, score: { human: 1, orc: 1 }, result: { outcome: 'draw' } }, origin, () => 0)
  assert.doesNotMatch(draw.text, /\{\w+\}/)
})

test('a colleague battle becomes one thread: challenge, start, result', async (t) => {
  process.env.SLACK_BOT_TOKEN = 'xoxb-test'
  process.env.SLACK_CHANNEL = 'C123'
  process.env.LUX_ORIGIN = origin
  t.after(() => {
    delete process.env.SLACK_BOT_TOKEN
    delete process.env.SLACK_CHANNEL
    delete process.env.LUX_ORIGIN
  })
  const calls = wire(t)
  const marko = player('Marko', 'Marko'),
    vlad = player('Vlad', 'Vlad')
  const created = await (await api(marko, '', 'challenge', { visibility: 'public', options, agentId: marko.id })).json()
  await settle()
  assert.equal(calls.length, 1)
  assert.equal(calls[0].method, 'chat.postMessage')
  assert.equal(calls[0].body.channel, 'C123')
  assert.match(calls[0].body.blocks[0].text.text, /Marko \(MarkoWarrior\)/)
  assert.match(calls[0].body.blocks[0].text.text, new RegExp('/duel/' + created.challenge.code))
  await api(vlad, created.id, 'accept', { agentId: vlad.id })
  joinBattle(created.challenge.code, 'MCP', [marko.id])
  joinBattle(created.challenge.code, 'MCP', [vlad.id])
  await settle()
  const [update, start] = calls.slice(1)
  assert.equal(update.method, 'chat.update')
  assert.equal(update.body.ts, '100.1')
  assert.match(update.body.text, /\*Marko \(MarkoWarrior\)\* vs \*Vlad \(VladWarrior\)\*: live now/)
  assert.equal(start.body.thread_ts, '100.1')
  assert.equal(start.body.reply_broadcast, undefined)
  assert.equal((await api(vlad, created.id, 'surrender', { game: 1 })).status, 200)
  await settle()
  const finished = calls.slice(3)
  assert.equal(finished[0].method, 'chat.update')
  assert.match(finished[0].body.text, /finished 1 : 0/)
  assert.equal(finished[1].body.thread_ts, '100.1')
  assert.equal(finished[1].body.reply_broadcast, true)
  assert.equal((await (await api(vlad, created.id)).json()).status, 'finished')
  assert.match(finished[1].body.blocks[1].image_url, /\/api\/card\/[a-z2-9]{12}\?v=end-1-0$/)
})
test('battles without a colleague, practice and own warriors stay out of the channel', async (t) => {
  process.env.SLACK_BOT_TOKEN = 'xoxb-test'
  process.env.SLACK_CHANNEL = 'C123'
  process.env.LUX_ORIGIN = origin
  t.after(() => {
    delete process.env.SLACK_BOT_TOKEN
    delete process.env.SLACK_CHANNEL
    delete process.env.LUX_ORIGIN
  })
  const calls = wire(t)
  const stranger = player('Stranger')
  const room = await (await api(stranger, '', 'challenge', { visibility: 'public', options, agentId: stranger.id })).json()
  await settle()
  assert.equal(calls.length, 0)
  await api(stranger, room.id, 'cancel')
  // A local copy of the game never posts: Slack could not load its pictures.
  process.env.LUX_ORIGIN = 'http://127.0.0.1:3000'
  const colleague = player('Local', 'Local')
  const local = await (await api(colleague, '', 'challenge', { visibility: 'public', options, agentId: colleague.id })).json()
  await settle()
  assert.equal(calls.length, 0)
  await api(colleague, local.id, 'cancel')
})

test('a battle card stays on disk after the battle leaves memory', async () => {
  const start = new Uint8Array([1, 2, 3]),
    end = new Uint8Array([4, 5])
  await saveCard('abcdefghjkmn', 'start', start, false)
  await saveCard('abcdefghjkmn', 'end-0-2', end, true)
  assert.deepEqual(new Uint8Array(await savedCard('abcdefghjkmn', 'start')), start)
  assert.deepEqual(new Uint8Array(await savedCard('abcdefghjkmn', 'end-0-2')), end)
  // Once the battle is over, its start card is not replaced by the finished picture.
  await saveCard('abcdefghjkmn', 'start', end, true)
  assert.deepEqual(new Uint8Array(await savedCard('abcdefghjkmn', 'start')), start)
  // Only a spectator token and a known version name a file.
  assert.equal(await savedCard('../../etc/pw', 'start'), undefined)
  assert.equal(await savedCard('abcdefghjkmn', '../x'), undefined)
  assert.equal(await savedCard('abcdefghjkmn', 'end-1-0'), undefined)
})
