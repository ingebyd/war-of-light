import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Accounts, accounts, AccountError, RosterFull } from './src/server/accounts.ts'
import { POST, GET, joinAgent, agentPreview, agentState, agentMove, waitAgent } from './src/server/rooms.ts'
import { races, playableRaces, portraitUrl, warriorLimit } from './src/warriors.ts'
import { champions } from './src/landing/champions.ts'
import { tossDuration } from './src/model.ts'

test('all five playable champions can enter a duel with their own weapon', () => {
  assert.deepEqual(playableRaces, ['human', 'orc', 'elf', 'undead', 'beast'])
  assert.deepEqual(champions.filter((c) => !c.soon).map((c) => c.race), playableRaces)
  for (const race of playableRaces) {
    assert.equal(readFileSync('public/weapons/' + race + '.webp').toString('ascii', 8, 12), 'WEBP')
    const preview = readFileSync('public/landing/duel-' + race + '.jpg')
    assert.equal(preview.readUInt16BE(0), 0xffd8, race + ' needs a link preview for its challenges')
  }
})

test('each portrait has four distinct WebP expressions', () => {
  const files = new Set()
  for (const race of races)
    for (let portrait = 0; portrait < 4; portrait++) {
      for (const mood of ['neutral', 'thinking', 'win', 'loss']) {
        const bytes = readFileSync('public' + portraitUrl({ race, portrait }, mood))
        assert.equal(bytes.toString('ascii', 8, 12), 'WEBP')
        files.add(bytes.toString('base64'))
      }
    }
  assert.equal(files.size, 128)
})

test('only playable races can be selected for a warrior or a new match', (t) => {
  const db = new Accounts(':memory:')
  t.after(() => db.db.close())
  const session = db.googleSession('one', '')
  const { id, token } = db.issueAgentToken(session)
  db.confirmAgent(token)
  const warrior = db.profile(session).agents[0]
  for (const race of ['dwarf', 'troll', 'goblin']) {
    assert.throws(() => db.customize(session, { ...warrior, race }), AccountError)
  }
  assert.equal(db.profile(session).agents[0].race, 'human')
  // A previously saved race stays visible in the profile until the owner changes it.
  db.db.prepare("UPDATE agents SET race='dwarf' WHERE id=?").run(id)
  assert.equal(db.profile(session).agents[0].race, 'dwarf')
  assert.deepEqual(db.linkedWarriors(db.owner(session)), [])
  // A warrior left with a retired race picks a new hero once.
  db.customize(session, { ...warrior, race: 'beast', portrait: 2 })
  assert.equal(db.linkedWarriors(db.owner(session))[0].race, 'beast')
})

test('race and portrait never change after the warrior is created', (t) => {
  const db = new Accounts(':memory:')
  t.after(() => db.db.close())
  const session = db.googleSession('one', '')
  const id = db.createWarrior(session, 'elf', 3)
  const warrior = db.profile(session).agents[0]
  assert.equal(warrior.race, 'elf')
  assert.equal(warrior.portrait, 3)
  for (const change of [{ race: 'orc' }, { race: 'orc', portrait: 0 }, { portrait: 1 }])
    assert.throws(() => db.customize(session, { ...warrior, ...change }), AccountError)
  db.customize(session, { ...warrior, name: 'Thalion', tactic: 'offensive' })
  assert.deepEqual(
    (({ id, name, race, portrait, tactic }) => ({ id, name, race, portrait, tactic }))(db.profile(session).agents[0]),
    { id, name: 'Thalion', race: 'elf', portrait: 3, tactic: 'offensive' },
  )
  assert.throws(() => db.createWarrior(session, 'dwarf', 0), AccountError)
  assert.throws(() => db.createWarrior(session, 'orc', 4), AccountError)
})

test('roster, replay and notes are scoped to a warrior', (t) => {
  const db = new Accounts(':memory:')
  t.after(() => db.db.close())
  const owner = db.googleSession('one', '')
  const other = db.googleSession('two', '')
  const a = db.issueAgentToken(owner),
    b = db.issueAgentToken(owner)
  db.confirmAgent(a.token)
  db.confirmAgent(b.token)
  const patch = { id: b.id, name: 'Nyx', race: 'orc', portrait: 2, tactic: 'offensive' }
  db.db.prepare("UPDATE agents SET race='orc',portrait=2 WHERE id=?").run(b.id)
  assert.throws(() => db.customize(other, patch), AccountError)
  for (const value of [
    { race: 'x' },
    { portrait: 4 },
    { portrait: -1 },
    { tactic: 'x' },
    { name: 'lux_agent_private' },
  ])
    assert.throws(() => db.customize(owner, { ...patch, ...value }), AccountError)
  db.customize(owner, patch)
  assert.deepEqual({ ...db.agentsFor(db.owner(owner))[1] }, patch)
  assert.notEqual(db.agentIdentity(a.token).name, 'Nyx')
  db.record('r', 1, 'orc', b.id, 'win')
  const replay = { game: 1, initial: [], turns: [], winner: 'orc' }
  db.archive('r', { orc: 'Nyx', human: 'Pilot' }, replay, 1000)
  assert.deepEqual(db.replay(b.id, 'r', 1), replay)
  assert.throws(() => db.replay(a.id, 'r', 1), AccountError)
  assert.throws(() => db.writeNote(a.id, 'r', 1, 'bad', ''), AccountError)
  assert.throws(() => db.owned(other, b.id), AccountError)
  assert.ok(db.writeNote(b.id, 'r', 1, 'defend', ''))
  assert.ok(!db.writeNote(b.id, 'r', 1, 'stale', ''))
  assert.ok(db.writeNote(b.id, 'r', 1, 'attack', 'defend'))
  assert.equal(db.memory(b.id)[0].note, 'attack')
  assert.deepEqual(db.memory(a.id), [])
  assert.equal('note' in db.history(b.id)[0], false)
  assert.equal(db.history(b.id)[0].opponent, 'Pilot')
  assert.deepEqual(db.history(a.id), [])
  assert.equal(db.profile(owner).agents[1].wins, 1)
  assert.throws(() => db.disconnect(other, b.id), AccountError)
  assert.throws(() => db.issueAgentToken(owner, b.id, true), AccountError)
  db.disconnect(owner, b.id)
  assert.equal(db.profile(owner).agents[1].status, 'disconnected')
  assert.equal(db.agentIdentity(b.token), undefined)
  assert.equal(db.agentsFor(db.owner(owner)).length, 1)
  assert.equal(db.memory(b.id)[0].note, 'attack')
  const reconnect = db.issueAgentToken(owner, b.id, true)
  db.confirmAgent(reconnect.token)
  assert.deepEqual({ ...db.agentsFor(db.owner(owner))[1] }, patch)
  db.revoke(owner, b.id)
  assert.deepEqual(db.memory(b.id), [])
  assert.throws(() => db.writeNote(b.id, 'r', 1, 'again', ''), AccountError)
  assert.deepEqual(db.playerHistory(owner, 0, 21), [])
  assert.deepEqual(db.history(b.id), [])
  assert.throws(() => db.replay(b.id, 'r', 1), AccountError)
  assert.deepEqual(db.playerHistory(other, 0, 21), [])
  assert.throws(() => db.playerReplay(owner, 'r', 1), AccountError)
  assert.throws(() => db.playerReplay(other, 'r', 1), AccountError)
})

test('two warriors in the same game retain distinct lessons even after edits and removal', (t) => {
  const db = new Accounts(':memory:')
  t.after(() => db.db.close())
  const owner = db.googleSession('p', '')
  const left = db.issueAgentToken(owner).id
  const right = db.issueAgentToken(owner).id
  db.record('game', 1, 'human', left, 'win')
  db.record('game', 1, 'orc', right, 'loss')
  assert.ok(db.writeNote(left, 'game', 1, 'keep pressure', ''))
  assert.ok(db.writeNote(right, 'game', 1, 'protect flank', ''))
  assert.ok(db.writeNote(left, 'game', 1, 'stay mobile', 'keep pressure'))
  assert.equal(db.memory(left)[0].note, 'stay mobile')
  assert.equal(db.memory(right)[0].note, 'protect flank')
  db.revoke(owner, left)
  assert.deepEqual(db.memory(left), [])
  assert.equal(db.memory(right)[0].note, 'protect flank')
  assert.ok(db.writeNote(right, 'game', 1, '', 'protect flank'))
  assert.deepEqual(db.memory(right), [])
  assert.deepEqual(
    db.playerHistory(owner, 0, 20).map((b) => b.warriorId),
    [right],
  )
})

test('old deleted warriors are pruned on reopening, late results cannot restore a deleted history', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lux-prune-'))
  const path = join(dir, 'old.sqlite')
  let db = new Accounts(path)
  t.after(() => {
    db.db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const owner = db.googleSession('x', '')
  const id = db.createWarrior(owner, 'human', 0)
  const room = {
    id: 'old',
    game: 1,
    agents: { human: 'A', orc: 'B' },
    match: { winner: 'human' },
    since: 100,
  }
  const replay = { game: 1, initial: [], turns: [], winner: 'human' }
  db.finish(room, replay, { human: id })
  db.writeNote(id, 'old', 1, 'stay mobile', '')
  db.db.prepare('UPDATE agents SET removed=1 WHERE id=?').run(id)
  db.db.close()
  db = new Accounts(path)
  db.finish(room, replay, { human: id })
  assert.deepEqual(db.playerHistory(owner, 0, 21), [])
  for (const table of ['lessons', 'results', 'battle_positions', 'battles'])
    assert.equal(db.db.prepare('SELECT COUNT(*) AS n FROM ' + table).get().n, 0)
})

test('warrior filters use persistent IDs even for duplicate display names', (t) => {
  const db = new Accounts(':memory:')
  t.after(() => db.db.close())
  const owner = db.googleSession('x', '')
  const ids = [db.createWarrior(owner, 'human', 2), db.createWarrior(owner, 'human', 2)]
  for (const id of ids)
    db.customize(owner, { id, name: 'Twin', race: 'human', portrait: 2, tactic: 'balanced' })
  for (let game = 1; game <= 45; game++) db.record('r', game, 'human', ids[game % 2], 'win')
  assert.equal(db.playerHistory(owner, 0, 21).length, 21)
  assert.deepEqual(
    db.history(ids[0], 20, 21).map((b) => b.game),
    [4, 2],
  )
  assert.equal(db.history(ids[1], 0, 21)[0].game, 45)
  db.disconnect(owner, ids[1])
  assert.equal(db.history(ids[1], 0, 99).length, 23)
  db.revoke(owner, ids[0])
  assert.ok(db.playerHistory(owner, 0, 21).every((b) => b.warriorId === ids[1]))
})

test('a warrior per playable race, including pending and disconnected, reconnect in place', (t) => {
  const db = new Accounts(':memory:')
  t.after(() => db.db.close())
  const user = db.googleSession('owner', '')
  const other = db.googleSession('other', '')
  const [first, second] = Array.from({ length: warriorLimit }, () => db.issueAgentToken(user))
  db.confirmAgent(first.token)
  assert.throws(() => db.issueAgentToken(user), RosterFull)
  db.disconnect(user, first.id)
  assert.throws(() => db.issueAgentToken(user), RosterFull)
  assert.equal(db.issueAgentToken(user, first.id, true).id, first.id)
  const fresh = db.issueAgentToken(user, second.id, true)
  assert.equal(fresh.id, second.id)
  assert.equal(db.agentIdentity(second.token), undefined)
  assert.equal(db.profile(user).agents.length, warriorLimit)
  assert.ok(db.issueAgentToken(other))
  db.revoke(user, first.id)
  assert.ok(db.issueAgentToken(user))
  assert.throws(() => db.issueAgentToken(user), RosterFull)
})

test('only the owner can assist, and stale MCP moves cannot play twice', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lux-assist-'))
  process.env.LUX_DATA_DIR = dir
  const db = accounts()
  t.after(() => {
    db.db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const host = db.googleSession('one', '')
  const guest = db.googleSession('two', '')
  const spare = db.issueAgentToken(host),
    a = db.issueAgentToken(host),
    b = db.issueAgentToken(guest)
  for (const issued of [spare, a, b]) db.confirmAgent(issued.token)
  db.db.prepare("UPDATE agents SET race='orc',portrait=3 WHERE id=?").run(a.id)
  db.db.prepare("UPDATE agents SET race='undead',portrait=2 WHERE id=?").run(b.id)
  db.customize(host, { id: a.id, name: 'Iron', portrait: 3, race: 'orc', tactic: 'balanced' })
  db.customize(guest, { id: b.id, name: 'Malrec', portrait: 2, race: 'undead', tactic: 'balanced' })
  let id = ''
  const api = async (session, action, value) => {
    const req = new Request('http://localhost/api/rooms?id=' + id, {
      headers: {
        cookie: 'lux_session=' + session,
        'x-lux-player': session === host ? 'player' : 'opponent',
        'content-type': 'application/json',
      },
      ...(action ? { method: 'POST', body: JSON.stringify({ action, value }) } : {}),
    })
    return action ? POST(req) : GET(req)
  }
  const created = await (await api(host, 'create', { agentId: a.id })).json()
  id = created.id
  assert.equal(created.selectedAgent, a.id)
  const connect = async (session, side, agent) => {
    const { invitation } = await (
      await api(session, 'authorize', {
        side,
        invitation: created.invitations[side],
        agentId: agent.id,
        tactic: 'defensive',
      })
    ).json()
    return joinAgent(invitation, 'Pilot', 'balanced', agent.id)
  }
  const blue = await connect(host, 'human', a)
  const red = await connect(guest, 'orc', b)
  assert.equal(blue.race, 'orc')
  assert.equal(blue.tactic, 'defensive')
  assert.match(blue.voice, /orcs/)
  assert.equal(red.race, 'undead')
  assert.match(red.voice, /undead/)
  const move = { unit: 'human1', kind: 'left', to: -1 }
  const response = { unit: 'orc2', kind: 'right', to: -1 }
  let submissions = 0
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    const common = { id: 'private-match', units: [] }
    if (url.endsWith('/matches')) return Response.json({ ...common, ply: 0, side: 'human', legal: [move] })
    submissions++
    const { side, ply, action } = JSON.parse(init.body)
    return Response.json({
      ...common,
      ply: ply + 1,
      side: side === 'human' ? 'orc' : 'human',
      legal: side === 'human' ? [response] : [move],
      last: { side, action, from: [0, 0], shot: { points: [[0, 0]], end: 'exit' } },
    })
  })
  t.mock.timers.enable({ apis: ['setTimeout'] })
  await api(host, 'start', { opening: 'classic', minutes: 5, rounds: 1, remarks: true })
  assert.equal((await (await api(host)).json()).assist, undefined)
  t.mock.timers.tick(tossDuration)
  const room = await (await api(host)).json()
  assert.equal(room.assist, 'human')
  assert.deepEqual(room.heroes.orc, { race: 'undead', portrait: 2, rank: 1 })
  assert.equal(room.arenaMap, 'foundry')
  assert.equal((await (await api(guest)).json()).assist, undefined)
  const command = { game: 1, side: 'human', ply: 0, move }
  assert.equal((await api(guest, 'assist', command)).status, 403)
  assert.equal((await api(host, 'assist', { ...command, ply: 2 })).status, 409)
  assert.equal((await api(host, 'assist', { ...command, move: response })).status, 422)
  const waiting = waitAgent(red.seat, 5, new AbortController().signal, b.id)
  const [manual, racing] = await Promise.all([api(host, 'assist', command), api(host, 'assist', command)])
  assert.equal(manual.status, 200)
  assert.notEqual(racing.status, 200)
  const next = await waiting
  assert.equal(next.next, 'wol_play')
  assert.equal(next.last.assisted, true)
  assert.equal(next.ply, 1)
  assert.equal(submissions, 1)
  assert.equal((await agentPreview(blue.seat, 1, 0, undefined, a.id)).assistedTurn.assisted, true)
  await agentMove(red.seat, 1, 1, 'orc2 right', undefined, b.id)
  const late = await agentMove(blue.seat, 1, 0, 'human1 left', undefined, a.id)
  assert.equal(late.ply, 2)
  assert.equal(late.next, 'wol_play')
  assert.deepEqual(late.assistedTurn.action, move)
  assert.equal(agentState(blue.seat, a.id).assistedTurn.assisted, true)
  assert.equal(submissions, 2)
  db.disconnect(host, a.id)
  assert.throws(() => agentState(blue.seat, a.id), /Invalid seat/)
  db.revoke(host, a.id)
  assert.equal((await api(host, 'assist', { ...command, ply: 2 })).status, 403)
})
