import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { accounts } from './src/server/accounts.ts'
import { GET, POST, joinBattle, agentState } from './src/server/rooms.ts'
import { leaderboard, publicSeries } from './src/server/series.ts'
import { defaults, seriesOptions, seriesOver, seriesWinner } from './src/model.ts'
const dir = mkdtempSync(join(tmpdir(), 'lux-series-'))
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
  const owner = db.owner(session)
  // The leaderboard shows players, so their nicknames differ from the names of warriors.
  db.db.prepare('UPDATE players SET name=? WHERE id=?').run('Lord' + name, owner)
  return { name, session, id, owner }
}
const alice = player('Alice'),
  bob = player('Bob'),
  eve = player('Eve')
function api(user, id = 'lobby', action, value) {
  const req = new Request('http://localhost/api/rooms?id=' + id, {
    headers: {
      'Content-Type': 'application/json',
      cookie: 'lux_session=' + user.session,
      'X-Lux-Player': user.name,
    },
    ...(action ? { method: 'POST', body: JSON.stringify({ action, value }) } : {}),
  })
  return action ? POST(req) : GET(req)
}
const standing = (human, orc, game, rounds, resigned) => ({
  score: { human, orc },
  game,
  options: { ...defaults, rounds },
  resigned,
})
test('a series ends after its rounds or once the leader cannot be caught', () => {
  assert.equal(seriesOver(standing(1, 0, 1, 1)), true)
  assert.equal(seriesOver(standing(1, 0, 1, 3)), false)
  assert.equal(seriesOver(standing(2, 0, 2, 3)), true)
  // Draws use up rounds too.
  assert.equal(seriesOver(standing(1, 0, 2, 3)), false)
  assert.equal(seriesOver(standing(0, 0, 3, 3)), true)
  assert.equal(seriesWinner(standing(0, 0, 3, 3)), undefined)
  assert.equal(seriesWinner(standing(1, 0, 3, 3)), 'human')
  assert.equal(seriesOver(standing(3, 0, 4, 7)), false)
  assert.equal(seriesOver(standing(4, 0, 4, 7)), true)
  assert.equal(seriesOver(standing(1, 0, 2, 7, 'human')), true)
  assert.equal(seriesWinner(standing(1, 0, 2, 7, 'human')), 'orc')
  // Matches saved under the old rules.
  for (const [goal, rounds] of [
    [1, 1],
    [2, 3],
    [3, 5],
  ])
    assert.equal(seriesOptions({ minutes: 5, goal }).rounds, rounds)
})
async function battle(host, guest, visibility = 'private') {
  const options = { ...defaults, rounds: 3 }
  const room = await (await api(host, '', 'challenge', { visibility, options, agentId: host.id })).json()
  const { code } = room.challenge
  assert.equal((await api(guest, code, 'accept', { agentId: guest.id })).status, 200)
  const seat = joinBattle(code, 'MCP', [host.id]).seat
  joinBattle(code, 'MCP', [guest.id])
  for (let i = 0; i < 50 && agentState(seat, host.id).status !== 'playing'; i++)
    await new Promise((done) => setTimeout(done, 5))
  return { code, seat, id: room.id }
}
test('a player can surrender on any turn, the result is kept and rated', async (t) => {
  t.mock.method(globalThis, 'fetch', async () =>
    Response.json({ id: 'game', side: 'human', ply: 0, units: [], legal: [] }),
  )
  const owner = db.ownerOf(alice.id)
  db.db.prepare("INSERT INTO connections VALUES('c1',?,'Codex','Laptop','c1',0)").run(owner)
  db.db.prepare("INSERT INTO assignments VALUES(?,'c1')").run(alice.id)
  const { code, seat, id } = await battle(alice, bob)
  const seen = await api(bob, code).json()
  assert.deepEqual(seen.clients, { human: 'Codex' })
  assert.ok(!JSON.stringify(seen).includes('Laptop'))
  assert.equal((await api(alice, code).json()).surrender, 'human')
  assert.equal((await api(eve, id).json()).surrender, undefined)
  // Each player is told their own side, so the board turns to face them.
  assert.equal((await api(alice, code).json()).you, 'human')
  assert.equal(seen.you, 'orc')
  assert.equal((await api(eve, id).json()).you, undefined)
  assert.equal((await api(eve, code, 'surrender', { game: 1 })).status, 403)
  assert.equal((await api(bob, code, 'surrender', { game: 2 })).status, 409)
  assert.deepEqual((await api(bob).json()).finished, [])
  // It is the turn of Alice, Bob does not have to wait for his.
  const over = await (await api(bob, code, 'surrender', { game: 1 })).json()
  assert.equal(over.status, 'finished')
  assert.equal(over.resigned, 'orc')
  assert.equal(over.you, 'orc')
  assert.deepEqual(db.finalBoard(owner, id, null).clients, { human: 'Codex' })
  assert.equal(over.surrender, undefined)
  assert.equal((await api(bob, code, 'surrender', { game: 1 })).status, 409)
  const state = agentState(seat, alice.id)
  assert.equal(state.next, 'finished')
  assert.equal(state.winner, 'human')
  assert.equal(state.resigned, 'orc')

  const [own] = (await api(bob).json()).finished
  assert.equal(own.id, id + '~1')
  assert.equal(own.you, 'orc')
  assert.equal(own.winner, 'human')
  assert.deepEqual(own.names, { human: 'Alice', orc: 'Bob' })
  // Friends play in private, only the rating is public.
  assert.deepEqual(publicSeries(5), [])
  assert.deepEqual((await api(eve).json()).finished, [])
  const { arena, training } = leaderboard(bob.owner)
  assert.deepEqual(
    arena.map((l) => [l.name, l.rating, l.wins, l.losses, l.mine]),
    [
      ['LordAlice', 1016, 1, 0, false],
      ['LordBob', 984, 0, 1, true],
    ],
  )
  assert.deepEqual(training, [])
  assert.ok(!JSON.stringify(arena).includes(alice.id))

  // The second win over the same opponent brings less, even with another warrior of Alice.
  const second = db.issueAgentToken(alice.session)
  db.confirmAgent(second.token)
  const next = await battle({ ...alice, id: second.id }, bob, 'public')
  await api(bob, next.code, 'surrender', { game: 1 })
  assert.equal(publicSeries(5).length, 1)
  assert.equal(publicSeries(5)[0].you, undefined)
  const [first, ...rest] = leaderboard().arena
  assert.equal(first.name, 'LordAlice')
  assert.equal(rest.length, 1)
  assert.equal(first.wins, 2)
  assert.ok(first.rating > 1016 && first.rating < 1032)
})
test('battles against the bot have their own list, unfinished series do not count', () => {
  const save = (room, game, rounds, score) =>
    db.finish(
      {
        id: room,
        game,
        agents: { human: 'Eve', orc: 'Sparring bot' },
        match: { ply: 4, winner: 'human' },
        options: { ...defaults, rounds },
        mcp: { human: true },
        score,
        since: Date.now(),
      },
      { game, initial: [], turns: [], winner: 'human' },
      { human: eve.id },
      true,
    )
  save('bot', 1, 1, { human: 1, orc: 0 })
  save('broken', 1, 5, { human: 1, orc: 0 })
  const { arena, training } = leaderboard()
  assert.equal(arena.length, 2)
  assert.deepEqual(
    training.map((l) => [l.name, l.wins, l.rating]),
    [['LordEve', 1, undefined]],
  )
})
