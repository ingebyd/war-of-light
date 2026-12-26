import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { adjectives, nouns, nickname } from './src/names.ts'
import { validName } from './src/warriors.ts'
import {
  accounts,
  AccountError,
  Accounts,
  ClientTaken,
  IdentityTaken,
  secretPattern,
} from './src/server/accounts.ts'
import { practice, practiceSeat, GET as rooms } from './src/server/rooms.ts'
import { POST as register } from './src/app/api/agents/route.ts'
import { POST as battle, GET as state } from './src/app/api/agents/battle/route.ts'
import { POST as move } from './src/app/api/agents/move/route.ts'
import { POST as link } from './src/app/api/agents/link/route.ts'
import { POST as device } from './src/app/api/device/route.ts'
import { GET as session } from './src/app/api/session/route.ts'

const dir = mkdtempSync(join(tmpdir(), 'wol-signup-'))
process.env.LUX_DATA_DIR = dir
const origin = 'http://127.0.0.1:3000'
process.env.LUX_ORIGIN = origin
after(() => {
  accounts().db.close()
  rmSync(dir, { recursive: true, force: true })
})
function memory(t) {
  const db = new Accounts(':memory:')
  t.after(() => db.db.close())
  return db
}
const day = 86400000

test('every nickname is a valid public name and collisions get a number', () => {
  assert.equal(new Set(adjectives).size, adjectives.length)
  assert.equal(new Set(nouns).size, nouns.length)
  for (const a of adjectives) for (const n of nouns) assert.ok(validName(a + n + '9999'), a + n)
  const plain = /^[A-Za-z]+$/
  assert.match(nickname(), plain)
  assert.match(
    nickname((name) => plain.test(name)),
    /\d$/,
  )
})
test('an agent account survives a new session and its player enters with a one-time link', (t) => {
  const db = memory(t)
  const { token, id, name, warrior } = db.registerConnection('Codex', 'Laptop')
  assert.equal(db.connectionIdentity(token).id, id)
  assert.deepEqual(
    db.assigned(id).map((w) => ({ ...w })),
    [{ id: warrior, name }],
  )
  assert.equal(db.standing(db.connectionOwner(id)).recoverable, false)
  const stale = db.loginLink(db.connectionOwner(id))
  const secret = db.loginLink(db.connectionOwner(id))
  assert.throws(() => db.inspectEntry(stale), AccountError)
  assert.equal(db.inspectEntry(secret).name, name)
  const session = db.enter(secret, '')
  assert.throws(() => db.enter(secret, ''), AccountError)
  assert.equal(db.profile(session).name, name)
  assert.equal(db.profile(session).agents[0].status, 'linked')
  const expired = db.loginLink(db.owner(session))
  db.db.exec('UPDATE login_links SET expires=0')
  assert.throws(() => db.enter(expired, ''), AccountError)
  const old = db.recoveryKey(session)
  const key = db.recoveryKey(session)
  assert.throws(() => db.enter(old, ''), AccountError)
  assert.equal(db.owner(db.enter(key, '')), db.owner(session))
  assert.equal(db.owner(db.enter(key, '')), db.owner(session))
  assert.equal(db.standing(db.owner(session)).recoverable, true)
})
test('keys issued by a player never open the whole account', (t) => {
  const db = memory(t)
  const session = db.googleSession('g', '')
  const issued = db.issueAgentToken(session)
  db.confirmAgent(issued.token)
  assert.throws(() => db.agentLink(issued.id), AccountError)
  const pair = (owner) => {
    const request = db.startDevice('Codex', 'Laptop')
    db.deviceRequest(owner, request.code, 'approve')
    return db.pollDevice(request.secret).id
  }
  assert.throws(() => db.agentLink(pair(session)), AccountError)
  const founder = db.registerConnection('Codex', 'Laptop')
  const player = db.enter(db.agentLink(founder.id), '')
  assert.throws(() => db.agentLink(pair(player)), AccountError)
  assert.throws(() => db.agentLink(founder.warrior), AccountError)
  const pending = db.agentLink(founder.id)
  db.recoveryKey(player)
  assert.throws(() => db.enter(pending, ''), AccountError)
  assert.throws(() => db.agentLink(founder.id), AccountError)
  const other = db.registerConnection('Codex', 'Laptop')
  const link = db.agentLink(other.id)
  db.linkGoogle(other.owner, 'new')
  assert.throws(() => db.enter(link, ''), AccountError)
  assert.throws(() => db.agentLink(other.id), AccountError)
  // A replaced guest key loses the right too.
  const guest = db.registerGuest()
  const owner = db.enter(db.agentLink(guest.warrior), '')
  db.issueAgentToken(owner, guest.warrior)
  assert.throws(() => db.agentLink(guest.warrior), AccountError)
})
test('revoking access also ends its sign-in links and setup codes', (t) => {
  const db = memory(t)
  const dead = (link) => assert.throws(() => db.enter(link, ''), AccountError)
  const first = db.registerConnection('Codex', 'Laptop')
  const player = db.enter(db.agentLink(first.id), '')
  let link = db.agentLink(first.id)
  db.forgetConnection(player, first.id)
  dead(link)
  const second = db.registerConnection('Codex', 'Laptop')
  link = db.agentLink(second.id)
  db.logoutConnection(second.token)
  dead(link)
  const guest = db.registerGuest()
  const owner = db.enter(db.agentLink(guest.warrior), '')
  for (const revoke of [
    () => db.issueAgentToken(owner, guest.warrior),
    () => db.disconnect(owner, guest.warrior),
    () => db.revoke(owner, guest.warrior),
  ]) {
    link = db.loginLink(guest.owner)
    const { secret } = db.pairCode(owner, guest.warrior)
    revoke()
    dead(link)
    assert.throws(() => db.claimPair(secret, 'Codex', 'Laptop'), AccountError)
  }
})
test('every kind of key is kept out of public remarks and notes', () => {
  const source = readFileSync(new URL('./src/server/accounts.ts', import.meta.url), 'utf8')
  const kinds = new Set([...source.matchAll(/\bkey\('(\w+)'\)/g)].map((m) => m[1]))
  assert.ok(kinds.has('login') && kinds.size >= 6)
  for (const kind of kinds) assert.match('take lux_' + kind + '_abc', secretPattern)
  assert.match('setup --pair wol_pair_abc', secretPattern)
  assert.doesNotMatch('call wol_login_link', secretPattern)
})
test('a player picks a commander and one command connects the agent to it', (t) => {
  const db = memory(t)
  assert.throws(() => db.enlist('human', 'Admin'), AccountError)
  assert.throws(() => db.enlist('dwarf', 'BraveWarrior'), AccountError)
  const session = db.enlist('elf', 'BraveWarrior')
  const [warrior] = db.profile(session).agents
  assert.deepEqual(
    [warrior.name, warrior.race, db.profile(session).name],
    ['BraveWarrior', 'elf', 'BraveWarrior'],
  )
  assert.notEqual(db.profile(db.enlist('orc', 'BraveWarrior')).name, 'BraveWarrior')
  const google = db.googleSession('g', '')
  db.recruit(google, 'orc')
  db.recruit(google, 'human')
  assert.deepEqual(
    db.profile(google).agents.map((a) => a.race),
    ['orc'],
  )
  assert.throws(() => db.pairCode(google, warrior.id), AccountError)

  const stale = db.pairCode(session, warrior.id).secret
  const { secret } = db.pairCode(session, warrior.id)
  assert.throws(() => db.claimPair(stale, 'Codex', 'Laptop'), AccountError)
  const { token, id } = db.claimPair(secret, 'Codex', 'Laptop')
  assert.equal(db.connectionIdentity(token).id, id)
  assert.equal(db.profile(session).agents[0].status, 'linked')
  assert.throws(() => db.claimPair(secret, 'Codex', 'Laptop'), AccountError)
  assert.throws(() => db.agentLink(id), AccountError)
  // The same client keeps its key and gets the new warrior as well.
  const second = db.createWarrior(session, 'human', 0)
  const again = db.claimPair(db.pairCode(session, second).secret, 'Codex', 'Laptop', id)
  assert.deepEqual([again.id, again.token], [id, undefined])
  assert.equal(db.assigned(id).length, 2)
  // The only key to another account is never replaced silently, and the code survives the refusal.
  const other = db.registerConnection('Codex', 'Laptop')
  const code = db.pairCode(session, second).secret
  assert.throws(() => db.claimPair(code, 'Codex', 'Laptop', other.id), ClientTaken)
  assert.ok(db.claimPair(code, 'Codex', 'Laptop', other.id, true).token)
  const expired = db.pairCode(session, second).secret
  db.db.exec('UPDATE pair_codes SET expires=0')
  assert.throws(() => db.claimPair(expired, 'Codex', 'Laptop'), AccountError)
})
test('Google join carries the chosen commander only into a new account', (t) => {
  const db = memory(t)
  const choice = { race: 'beast', name: 'BraveOwl' }
  const start = (commander) => db.beginGoogle(origin, 'ru', '', null, commander)
  assert.throws(() => start({ ...choice, race: 'dwarf' }), AccountError)
  assert.throws(() => start({ ...choice, name: 'Admin' }), AccountError)
  const { browser, state } = start(choice)
  const flow = db.consumeGoogle(browser, state, origin)
  assert.deepEqual(flow.commander, choice)
  assert.throws(() => db.consumeGoogle(browser, state, origin), AccountError)
  const first = db.googleSession('new', '', flow.commander)
  const player = db.profile(first)
  assert.equal(player.name, choice.name)
  assert.equal(player.avatar, '/heroes/beast-0.webp')
  assert.deepEqual(player.agents.map(({ race, name }) => ({ race, name })), [choice])
  const returning = db.googleSession('new', first, { race: 'elf', name: 'BraveWarrior' })
  assert.deepEqual(db.profile(returning).agents, player.agents)
  assert.equal(db.profile(returning).name, choice.name)
  const another = db.profile(db.googleSession('another', '', choice))
  assert.notEqual(another.name, player.name)
  assert.equal(another.agents[0].name, another.name)
})
test('Google can be added once and never merges two accounts', (t) => {
  const db = memory(t)
  const a = db.signUp(),
    b = db.signUp()
  db.linkGoogle(db.owner(a), 'one')
  db.linkGoogle(db.owner(a), 'one')
  assert.equal(db.owner(db.googleSession('one', '')), db.owner(a))
  assert.throws(() => db.linkGoogle(db.owner(b), 'one'), IdentityTaken)
  assert.throws(() => db.linkGoogle(db.owner(a), 'two'), IdentityTaken)
})
test('only idle accounts without games or a way back are removed', (t) => {
  const db = memory(t)
  const empty = db.registerGuest(),
    played = db.registerGuest(),
    recent = db.registerConnection('Codex', 'Laptop'),
    keyed = db.signUp(),
    google = db.googleSession('g', '')
  db.record('r', 1, 'human', played.warrior, 'win')
  const owners = { keyed: db.owner(keyed), google: db.owner(google) }
  db.recoveryKey(keyed)
  db.db.prepare('UPDATE players SET seen=?').run(Date.now() - 31 * day)
  assert.ok(db.connectionIdentity(recent.token))
  db.signUp()
  const left = db.db
    .prepare('SELECT id FROM players')
    .all()
    .map((p) => p.id)
  assert.ok(!left.includes(empty.owner))
  assert.equal(db.agentIdentity(empty.token), undefined)
  for (const id of [played.owner, recent.owner, owners.keyed, owners.google]) assert.ok(left.includes(id))
})

const call = (handler, path, { key, body, ip = '10.0.0.1', headers } = {}) =>
  handler(
    new Request(origin + path, {
      method: handler === state ? 'GET' : 'POST',
      headers: {
        host: '127.0.0.1:3000',
        'content-type': 'application/json',
        'x-forwarded-for': 'spoofed, ' + ip,
        ...(key ? { authorization: 'Bearer ' + key } : {}),
        ...headers,
      },
      ...(handler === state ? {} : { body: JSON.stringify(body ?? {}) }),
    }),
  )
test('device claims accept new and previously issued pairing codes exactly once', async () => {
  const db = accounts()
  const owner = db.enlist('beast', 'BraveWarrior')
  const [warrior] = db.profile(owner).agents
  const claim = (secret) =>
    call(device, '/api/device', { body: { action: 'claim', secret, client: 'Codex', device: 'Laptop' } })

  // A code already stored before the prefix change has only its original digest in the database.
  const legacy = 'lux_pair_' + 'a'.repeat(43)
  db.db.prepare('INSERT INTO pair_codes (digest, warrior, expires) VALUES (?, ?, ?)')
    .run(createHash('sha256').update(legacy).digest('hex'), warrior.id, Date.now() + 60000)
  assert.equal((await claim(legacy)).status, 200)
  assert.equal((await claim(legacy)).status, 410)

  const { secret } = db.pairCode(owner, warrior.id)
  assert.match(secret, /^wol_pair_[\w-]{43}$/)
  assert.equal((await claim(secret.slice(1))).status, 400)
  assert.equal((await claim(secret.replace(/^wol_/, 'lux_'))).status, 410)
  assert.equal((await claim(secret)).status, 200)
  assert.equal((await claim(secret)).status, 410)
})
test('a guest agent signs up, finishes a battle over HTTP and hands the account to its owner', async (t) => {
  const legal = [{ unit: 'human8', kind: 'right', to: -1 }]
  t.mock.method(globalThis, 'fetch', async (url) =>
    Response.json(
      url.endsWith('/turns')
        ? { id: 'm', ply: 1, side: 'orc', units: [], legal: [], winner: 'human', last: { side: 'human' } }
        : url.endsWith('/preview')
          ? [{ action: legal[0], shot: { end: 'edge' } }]
          : { id: 'm', ply: 0, side: 'human', units: [], legal },
    ),
  )
  const guest = await (await call(register, '/api/agents')).json()
  const { key } = guest
  assert.equal((await call(battle, '/api/agents/battle')).status, 401)
  assert.equal((await call(state, '/api/agents/battle', { key })).status, 409)
  assert.equal(
    (await call(register, '/api/agents', { headers: { origin: 'https://other.example' } })).status,
    403,
  )
  const first = await (await call(battle, '/api/agents/battle', { key })).json()
  assert.equal(first.yourTurn, true)
  assert.deepEqual(first.options[0].moves, ['human8 right'])
  const seat = practiceSeat(guest.warrior)
  assert.equal((await practice(guest.warrior)).seat, seat)
  assert.ok(!JSON.stringify(first).includes(seat))
  assert.equal((await call(move, '/api/agents/move', { key, body: { ply: 0, move: 'nope' } })).status, 409)
  const end = await (
    await call(move, '/api/agents/move', { key, body: { ply: 0, move: 'human8 right' } })
  ).json()
  assert.equal(end.result, 'win')
  const db = accounts()
  assert.equal(db.publicBattles()[0].human, guest.name)
  assert.equal(db.isGuest(db.ownerOf(guest.warrior)), true)
  const room = seat.split('.')[0]
  assert.equal(rooms(new Request(origin + '/api/rooms?id=' + room)).status, 200)
  const { url } = await (await call(link, '/api/agents/link', { key, body: { language: 'ru' } })).json()
  assert.ok(url.startsWith(origin + '/ru/enter#lux_login_'))
  const session = db.enter(url.split('#')[1], '')
  assert.equal(db.profile(session).name, guest.name)
  assert.equal(db.isGuest(db.owner(session)), false)
})
test('new accounts are limited per address and a forged header does not help', async () => {
  const body = { action: 'register', client: 'Codex', device: 'Laptop' }
  for (let i = 0; i < 10; i++)
    assert.equal((await call(device, '/api/device', { body, ip: '10.0.0.2' })).status, 200)
  assert.equal((await call(device, '/api/device', { body, ip: '10.0.0.2' })).status, 429)
  assert.equal((await call(register, '/api/agents', { ip: '10.0.0.2' })).status, 429)
  assert.equal((await call(register, '/api/agents', { ip: '10.0.0.3' })).status, 201)
})

test('the landing page learns only whether the visitor is signed in', async () => {
  const ask = (cookie = '') =>
    session(new Request(origin + '/api/session', { headers: { cookie, origin: 'https://evil.example' } }))
  const token = accounts().signUp()
  const known = ask('other=1; lux_session=' + token)
  assert.deepEqual(await known.json(), { signedIn: true })
  assert.deepEqual(await ask().json(), { signedIn: false })
  assert.deepEqual(await ask('lux_session=unknown').json(), { signedIn: false })
  assert.equal(known.headers.get('access-control-allow-origin'), origin)
  process.env.LUX_ORIGIN = 'https://game.waroflight.com'
  try {
    assert.equal(ask().headers.get('access-control-allow-origin'), 'https://waroflight.com')
  } finally {
    process.env.LUX_ORIGIN = origin
  }
})
