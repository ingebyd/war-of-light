import test from 'node:test'
import assert from 'node:assert/strict'
import { relocate } from './src/server/hosts.ts'
import { tossDuration } from './src/model.ts'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import { OAuth2Client } from 'google-auth-library'
import { Accounts, AccountError, NameTaken, requestSeconds, sessionSeconds } from './src/server/accounts.ts'
import { avatarUrls, emblemKey, emblems, nameKey, playerName } from './src/warriors.ts'
import { appOrigin, configuredOrigin } from './src/server/origin.ts'
import { authorizationUrl, googleIdentity, callbackPath, staffDomain, staffName } from './src/server/google.ts'
import { agentPrompt } from './src/prompt.ts'
import { mcpConfig } from './src/pairing.ts'

const origin = 'http://127.0.0.1:3000'
function temporary(t) {
  const db = new Accounts(':memory:')
  t.after(() => db.db.close())
  return db
}
function link(db, token, name = 'Agent') {
  const issued = db.issueAgentToken(token)
  db.confirmAgent(issued.token)
  db.db.prepare('UPDATE agents SET name=? WHERE id=?').run(name, issued.id)
  return db.profile(token).agents.at(-1)
}
test('only the initiating browser may finish a Google request, once', (t) => {
  const db = temporary(t)
  const { browser, state } = db.beginGoogle(origin, 'en', '')
  assert.throws(() => db.consumeGoogle('other', state, origin), AccountError)
  assert.throws(() => db.consumeGoogle(browser, state, 'http://localhost:3000'), AccountError)
  assert.throws(() => db.consumeGoogle(browser, 'other', origin), AccountError)
  assert.deepEqual(db.consumeGoogle(browser, state, origin), { locale: 'en', link: null })
  assert.throws(() => db.consumeGoogle(browser, state, origin), AccountError)
})
test('authorization binds the PKCE verifier, audience and nonce to the browser', async (t) => {
  const client = new OAuth2Client({
    clientId: 'test.apps.googleusercontent.com',
    clientSecret: 'secret-value',
    redirectUri: origin + callbackPath,
  })
  const url = authorizationUrl(client, 'cookie-value', 'expected-state')
  const params = url.searchParams
  assert.equal(url.origin, 'https://accounts.google.com')
  assert.equal(params.get('state'), 'expected-state')
  assert.equal(params.get('redirect_uri'), origin + callbackPath)
  assert.equal(params.get('code_challenge_method'), 'S256')
  assert.doesNotMatch(url.href, /secret-value|cookie-value/)
  t.mock.method(client, 'getToken', async ({ codeVerifier }) => {
    assert.equal(createHash('sha256').update(codeVerifier).digest('base64url'), params.get('code_challenge'))
    return { tokens: { id_token: 'id-token' } }
  })
  let nonce = params.get('nonce')
  t.mock.method(client, 'verifyIdToken', async ({ idToken, audience }) => {
    assert.equal(audience, 'test.apps.googleusercontent.com')
    assert.equal(idToken, 'id-token')
    return {
      getPayload: () => ({
        sub: '123',
        name: 'Real Name',
        nonce,
        picture: 'https://lh3.googleusercontent.com/a',
      }),
    }
  })
  assert.deepEqual(await googleIdentity(client, 'abc', 'cookie-value'), { sub: '123', staff: null })
  assert.equal(params.get('scope'), 'openid email profile')
  nonce = 'wrong'
  await assert.rejects(googleIdentity(client, 'abc', 'cookie-value'), AccountError)
})
test('Google never supplies a name or photo, and later sign-ins keep the generated ones', (t) => {
  const db = temporary(t)
  const session = db.googleSession('google-user', '')
  const owner = db.owner(session)
  const { name, avatar } = db.profile(session)
  assert.match(name, /^[A-Z][a-z]+[A-Z][a-z]+\d*$/)
  assert.match(avatar, /^\/heroes\/(human|orc|elf|undead|beast)-[0-3]\.webp$/)
  const next = db.googleSession('google-user', '')
  assert.equal(db.owner(next), owner)
  assert.equal(db.profile(next).name, name)
  db.editPlayer(next, 'Влад 7', '/heroes/elf-2.webp')
  const later = db.profile(db.googleSession('google-user', ''))
  assert.deepEqual([later.name, later.avatar], ['Влад 7', '/heroes/elf-2.webp'])
})
test('a player changes the nickname and avatar, nobody can take a used name', (t) => {
  const db = temporary(t)
  const session = db.enlist('orc', 'BoldFalcon')
  const other = db.googleSession('other', '')
  const [warrior] = db.profile(session).agents
  db.editPlayer(session, '  Iron Vlad ', '/heroes/human-3.webp')
  const { name, avatar, agents } = db.profile(session)
  assert.deepEqual([name, avatar], ['Iron Vlad', '/heroes/human-3.webp'])
  assert.equal(agents[0].name, warrior.name)
  assert.throws(() => db.editPlayer(other, 'iron vlad'), NameTaken)
  // The same player may change only the letter case, and the avatar stays without a new one.
  db.editPlayer(session, 'IRON Vlad')
  assert.deepEqual([db.profile(session).name, db.profile(session).avatar], ['IRON Vlad', avatar])
  for (const bad of ['', '   ', '<b>', 'lux_session_x', 'a'.repeat(25)])
    assert.throws(() => db.editPlayer(session, bad), AccountError)
  db.editPlayer(session, 'Fine', '/heroes/undead-0.webp')
  assert.equal(db.profile(session).avatar, '/heroes/undead-0.webp')
  assert.throws(() => db.editPlayer(session, 'Fine', '/heroes/dwarf-0.webp'), AccountError)
  assert.throws(() => db.editPlayer(session, 'Fine', '/heroes/orc-4.webp'), AccountError)
  assert.throws(() => db.editPlayer(session, 'Fine', 'https://example.com/a.webp'), AccountError)
  db.editPlayer(session, 'Fine', '/avatars/beast-wolf-alpha.webp')
  assert.throws(() => db.editPlayer(session, 'Fine', '/avatars/wolf.webp'), AccountError)
  assert.equal(db.profile(session).avatar, '/avatars/beast-wolf-alpha.webp')
  assert.throws(() => db.editPlayer('', 'Fine'), AccountError)
})
test('first sign-in creates a player, later sign-in preserves its agents and results', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lux-accounts-')),
    file = join(dir, 'accounts.sqlite')
  let db = new Accounts(file)
  t.after(() => {
    db.db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const token = db.googleSession('player-a', '')
  const owner = db.owner(token)
  const { name } = db.profile(token)
  const warrior = db.issueAgentToken(token)
  db.confirmAgent(warrior.token)
  const agent = db.agentIdentity(warrior.token)
  db.record('game', 1, 'human', agent.id, 'win')
  db.db.close()
  db = new Accounts(file)
  assert.equal(db.agentIdentity(warrior.token).id, agent.id)
  const second = db.googleSession('player-a', token)
  assert.equal(db.owner(token), undefined)
  assert.equal(db.owner(second), owner)
  assert.equal(db.profile(second).agents[0].games, 1)
  assert.equal(db.profile(second).name, name)
  const other = db.googleSession('player-b', '')
  assert.notEqual(db.owner(other), owner)
  db.revoke(other, agent.id)
  assert.equal(db.profile(second).agents.length, 1)
  db.revoke(second, agent.id)
  assert.equal(db.profile(second).agents.length, 0)
  db.logout(second)
  assert.equal(db.profile(second), null)
})
test('tokens are private to each warrior, persist after logout and rotate without losing results', (t) => {
  const db = temporary(t)
  const session = db.googleSession('a', ''),
    other = db.googleSession('b', '')
  assert.throws(() => db.issueAgentToken(''), AccountError)
  const { token, id } = db.issueAgentToken(session)
  assert.match(token, /^lux_agent_[A-Za-z0-9_-]{43}$/)
  assert.equal(db.agentIdentity(session), undefined)
  assert.equal(db.profile(session).agents[0].status, 'pending')
  assert.deepEqual(db.agentsFor(db.owner(session)), [])
  assert.equal(JSON.stringify(db.profile(session)).includes(token), false)
  assert.equal(
    db.db.prepare('SELECT digest FROM agent_tokens').get().digest,
    createHash('sha256').update(token).digest('hex'),
  )
  db.confirmAgent(token)
  const { name } = db.agentIdentity(token)
  db.record('game', 1, 'human', id, 'win')
  assert.throws(() => db.issueAgentToken(other, id), AccountError)
  db.revoke(other, id)
  db.logout(session)
  assert.equal(db.agentIdentity(token).id, id)
  const next = db.googleSession('a', '')
  const replaced = db.issueAgentToken(next, id)
  assert.notEqual(replaced.token, token)
  assert.equal(db.agentIdentity(token), undefined)
  assert.throws(() => db.confirmAgent(token), AccountError)
  db.confirmAgent(replaced.token)
  assert.equal(db.profile(next).agents[0].games, 1)
  assert.equal(db.agentIdentity(replaced.token).name, name)
  db.revoke(next, id)
  assert.equal(db.agentIdentity(replaced.token), undefined)
  assert.throws(() => db.issueAgentToken(next, id), AccountError)
})
test('legacy warriors keep their identity when issued a first token', (t) => {
  const db = temporary(t)
  const session = db.googleSession('a', '')
  const id = crypto.randomUUID()
  db.db.prepare('INSERT INTO agents(id,name,owner) VALUES(?,?,?)').run(id, 'Original', db.owner(session))
  assert.equal(db.profile(session).agents[0].status, 'legacy')
  const { token } = db.issueAgentToken(session, id)
  db.confirmAgent(token)
  assert.equal(db.agentIdentity(token).name, 'Original')
})
test('OAuth and browser sessions expire independently of warrior tokens', (t) => {
  const db = temporary(t)
  let now = 1000
  t.mock.method(Date, 'now', () => now)
  const session = db.googleSession('a', ''),
    id = db.owner(session)
  const warrior = db.issueAgentToken(session)
  db.confirmAgent(warrior.token)
  const login = db.beginGoogle(origin, 'ru', '')
  now += requestSeconds * 1000
  assert.throws(() => db.consumeGoogle(login.browser, login.state, origin))
  now += sessionSeconds * 1000
  assert.equal(db.profile(session), null)
  assert.equal(db.agentIdentity(warrior.token).id, warrior.id)
  assert.equal(db.owner(db.googleSession('a', session)), id)
})
test('one configured origin serves the local UI, MCP and OAuth', (t) => {
  const prev = process.env.LUX_ORIGIN
  process.env.LUX_ORIGIN = origin
  t.after(() => {
    if (prev === undefined) delete process.env.LUX_ORIGIN
    else process.env.LUX_ORIGIN = prev
  })
  const req = (host) => new Request(origin, { headers: { host } })
  assert.equal(appOrigin(req('127.0.0.1:3000')), origin)
  assert.equal(appOrigin(req('wrong.example')), null)
  assert.equal(configuredOrigin('https://game.waroflight.com/'), 'https://game.waroflight.com')
  for (const value of ['http://remote.example', 'https://x/y', 'https://x?token=foo', 'https://user@x'])
    assert.throws(() => configuredOrigin(value))
})
test('production defaults to the War of Light dashboard while local overrides remain supported', (t) => {
  const env = { ...process.env, NODE_ENV: 'production' }
  delete env.LUX_ORIGIN
  t.mock.property(process, 'env', env)
  const game = 'https://game.waroflight.com'
  assert.equal(configuredOrigin(), game)
  assert.equal(appOrigin(new Request(game, { headers: { host: 'game.waroflight.com' } })), game)
  assert.ok(agentPrompt(game, 'human', 'auto', 'balanced', 'invitation').includes(game + '/api/mcp'))
  process.env.LUX_ORIGIN = origin
  assert.equal(configuredOrigin(), origin)
})
test('the landing page and the game each stay on their own domain', (t) => {
  const env = { ...process.env, NODE_ENV: 'production' }
  delete env.LUX_ORIGIN
  t.mock.property(process, 'env', env)
  const site = 'https://waroflight.com'
  const game = 'https://game.waroflight.com'
  const go = (from, path) => {
    const url = new URL(path, from)
    return relocate(url.host, url.pathname, url.searchParams)
  }
  for (const path of ['/', '/ru', '/?utm_source=x']) assert.equal(go(site, path), null)
  for (const path of ['/join?hero=elf', '/ru/arena', '/?room=a&watch=1', '/battles/1'])
    assert.equal(go(site, path), game + path)
  assert.equal(go(game, '/'), game + '/arena')
  assert.equal(go(game, '/ru'), game + '/ru/arena')
  for (const path of ['/?room=a&watch=1', '/ru?demo=1', '/join', '/ru/arena'])
    assert.equal(go(game, path), null)
  process.env.LUX_ORIGIN = origin
  for (const path of ['/', '/join']) assert.equal(go(origin, path), null)
})
test('only the manual HTTP header contains a bearer token', () => {
  const token = 'lux_agent_' + 'a'.repeat(43)
  const manual = JSON.parse(mcpConfig(origin, token)).mcpServers.waroflight
  assert.equal(manual.url, origin + '/api/mcp')
  assert.equal(manual.headers.Authorization, 'Bearer ' + token)
  const match = agentPrompt(origin, 'human', 'auto', 'balanced', 'invitation', 'warrior-id')
  assert.match(match, /wol_whoami/)
  assert.doesNotMatch(match, /lux_agent_|Bearer|No OAuth|permanent key/)
  const guest = agentPrompt(origin, 'human', 'auto', 'balanced', 'invitation')
  assert.ok(guest.includes(mcpConfig(origin)))
})
test('scoped match invitations cannot impersonate a different profile or be replayed', async (t) => {
  const { accounts } = await import('./src/server/accounts.ts')
  const { GET, POST, joinAgent, agentMove } = await import('./src/server/rooms.ts')
  const dir = mkdtempSync(join(tmpdir(), 'lux-room-'))
  const old = process.env.LUX_DATA_DIR
  process.env.LUX_DATA_DIR = dir
  const db = accounts()
  t.after(() => {
    db.db.close()
    if (old === undefined) delete process.env.LUX_DATA_DIR
    else process.env.LUX_DATA_DIR = old
    rmSync(dir, { recursive: true, force: true })
  })
  const human = db.googleSession('a', ''),
    orc = db.googleSession('b', '')
  const a = link(db, human),
    b = link(db, orc)
  const host = origin + '/api/rooms?id='
  const room = (id, action, value, session = human) =>
    POST(
      new Request(host + id, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-lux-player': session === human ? 'host' : 'guest',
          cookie: 'lux_session=' + session,
        },
        body: JSON.stringify({ action, value }),
      }),
    )
  const { id, linkedAgents, invitations } = await (await room('', 'create')).json()
  assert.equal(linkedAgents[0].id, a.id)
  const publicView = await GET(new Request(host + id, { headers: { 'x-lux-player': 'host' } })).json()
  assert.equal(publicView.linkedAgents, undefined)
  assert.equal(publicView.invitations, undefined)
  assert.throws(() => joinAgent(invitations.human, 'Agent'))
  const issue = (side, agentId, session) =>
    room(id, 'authorize', { side, agentId, invitation: invitations[side] }, session)
  assert.equal((await issue('human', b.id, human)).status, 403)
  assert.equal((await issue('human', b.id, orc)).status, 403)
  const first = await (await issue('human', a.id, human)).json()
  const second = await (await issue('human', a.id, human)).json()
  assert.throws(() => joinAgent(first.invitation, 'Agent'))
  assert.throws(() => joinAgent(second.invitation, 'Agent'))
  assert.throws(() => joinAgent(second.invitation, 'Agent', 'offensive', b.id))
  const { seat } = joinAgent(second.invitation, 'Fake label', 'offensive', a.id)
  assert.throws(() => joinAgent(second.invitation, 'Agent'))
  const guest = await (await issue('orc', b.id, orc)).json()
  assert.throws(() => joinAgent(invitations.orc, 'Agent'))
  joinAgent(guest.invitation, 'Agent', 'defensive', b.id)
  t.mock.method(globalThis, 'fetch', async (url) =>
    Response.json(
      url.endsWith('/turns')
        ? { ply: 1, winner: 'human', last: { side: 'human' } }
        : {
            id: 'test',
            ply: 0,
            side: 'human',
            units: [],
            legal: [{ unit: 'human8', kind: 'right', to: -1 }],
          },
    ),
  )
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const start = await (
    await room(id, 'start', { rounds: 1, minutes: 5, opening: 'classic', remarks: true })
  ).json()
  t.mock.timers.tick(tossDuration)
  assert.equal(start.agents.human, 'Agent')
  await assert.rejects(agentMove(seat, 1, 0, 'human8 right'))
  await assert.rejects(agentMove(seat, 1, 0, 'human8 right', undefined, b.id))
  await assert.rejects(agentMove(seat, 1, 0, 'human8 right', second.invitation, a.id))
  await assert.rejects(agentMove(seat, 1, 0, 'human8 right', 'lux_agent_secret', a.id))
  await agentMove(seat, 1, 0, 'human8 right', undefined, a.id)
  assert.equal(db.profile(human).agents[0].games, 1)
  assert.equal(db.profile(orc).agents[0].games, 1)
  assert.equal(db.db.prepare('SELECT outcome FROM results WHERE agent=?').get(a.id).outcome, 'win')
  assert.equal(db.db.prepare('SELECT outcome FROM results WHERE agent=?').get(b.id).outcome, 'loss')
  const archive = (session) =>
    GET(new Request(host + id + '~1', { headers: { cookie: 'lux_session=' + session } }))
  assert.equal(archive('').status, 404)
  assert.equal(archive(db.googleSession('stranger', '')).status, 404)
  for (const session of [human, orc]) {
    const saved = await archive(session).json()
    assert.equal(saved.status, 'finished')
    assert.equal(saved.match.winner, 'human')
    assert.equal(saved.score.human, 1)
    assert.equal(saved.turns.length, 1)
    assert.doesNotMatch(JSON.stringify(saved), /invitation|tactic|agentId|linkedAgents|assist"|private-match/)
  }
  db.revoke(human, a.id)
  assert.equal(archive(human).status, 404)
  assert.equal(archive(orc).status, 200)
  assert.throws(() => db.playerReplay(human, id, 1), AccountError)
  assert.equal(db.playerReplay(orc, id, 1).turns.length, 1)
  db.revoke(orc, b.id)
  assert.equal(archive(orc).status, 404)
  for (const table of ['battle_positions', 'battles'])
    assert.equal(db.db.prepare('SELECT 1 FROM ' + table + ' WHERE room=?').get(id), undefined)
})
test('a nickname that looks like a used one is refused', (t) => {
  const db = temporary(t)
  const first = db.googleSession('first', '')
  const second = db.googleSession('second', '')
  const refused = (used, copies) => {
    db.editPlayer(first, used)
    for (const copy of copies) assert.throws(() => db.editPlayer(second, copy), NameTaken, copy)
  }
  refused('Влад', ['влад', 'ВЛАД'])
  refused('Copa', ['Сора', 'ＣＯＰＡ', 'Cópa', 'c0pa'])
  refused('Iron Vlad', ['Iron  VIad', 'lron vlad', 'Iron_Vlad', 'IronVlad', 'Iron.Vlad.'])
  refused('Зевс', ['3евс'])
  // Mixed alphabets, other scripts and stray accents are not allowed at all.
  for (const bad of [
    'Vlаd',
    'Vlad Влад',
    'Βοb',
    'Vl\u0336ad',
    'Vlɑd',
    'Łukasz',
    'Bjørn',
    'Đorđe',
    'Ærik',
    'Vlıad',
  ])
    assert.throws(
      () => db.editPlayer(second, bad),
      (e) => e instanceof AccountError && !(e instanceof NameTaken),
      bad,
    )
  // Every accepted letter ends up in a plain alphabet, so none slips past the comparison.
  for (let code = 0x21; code < 0x3000; code++) {
    const name = playerName('A' + String.fromCodePoint(code)) ?? playerName('Я' + String.fromCodePoint(code))
    if (name) assert.match(nameKey(name), /^[0-9A-ZЀ-Я]+$/u, name)
  }
  db.editPlayer(second, 'Владимир  2')
  assert.equal(db.profile(second).name, 'Владимир 2')
})
test('names saved before the stricter check get their keys on the next start', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lux-keys-'))
  const file = join(dir, 'accounts.sqlite')
  let db = new Accounts(file)
  t.after(() => {
    db.db.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const sessions = ['a', 'b', 'c'].map((id) => db.googleSession(id, ''))
  db.db.exec('DROP INDEX player_name_keys; ALTER TABLE players DROP COLUMN name_key')
  ;['Влад', 'влад'].forEach((name, i) =>
    db.db.prepare('UPDATE players SET name=? WHERE id=?').run(name, db.owner(sessions[i])),
  )
  db.db.close()
  db = new Accounts(file)
  assert.deepEqual(
    sessions.slice(0, 2).map((s) => db.profile(s).name),
    ['Влад', 'влад'],
  )
  assert.throws(() => db.editPlayer(sessions[2], 'ВЛАД'), NameTaken)
  // A key made by older rules is replaced on the next start.
  db.db.prepare('UPDATE players SET name_key=? WHERE id=?').run('old', db.owner(sessions[0]))
  db.db.close()
  db = new Accounts(file)
  assert.throws(() => db.editPlayer(sessions[2], 'ВЛАД'), NameTaken)
  // The owner of the later copy can still change the avatar only with a new name.
  assert.throws(() => db.editPlayer(sessions[1], 'влад', '/heroes/orc-1.webp'), NameTaken)
  db.editPlayer(sessions[0], 'Влад', '/heroes/orc-1.webp')
})
test('every avatar on offer has a picture and a label in both languages', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url))
  for (const url of avatarUrls) assert.ok(read('public' + url).length, url)
  for (const language of ['en', 'ru']) {
    const labels = JSON.parse(read('messages/' + language + '.json')).Avatars
    for (const [race, names] of Object.entries(emblems))
      for (const name of names) assert.ok(labels[emblemKey(race, name)], emblemKey(race, name))
  }
})

test('only a verified company Google account counts as a colleague, and only the first name is kept', (t) => {
  const company = { hd: staffDomain, email: 'test-user@' + staffDomain, email_verified: true, given_name: ' Alex ' }
  assert.equal(staffName(company), 'Alex')
  assert.equal(staffName({ ...company, given_name: undefined }), '')
  assert.equal(staffName({ ...company, hd: undefined }), null)
  assert.equal(staffName({ ...company, email_verified: false }), null)
  assert.equal(staffName({ ...company, hd: 'example.org', email: 'test.' + staffDomain + '@example.org' }), null)
  assert.equal(staffName({ ...company, email: 'test-user@not' + staffDomain }), null)
  const db = temporary(t)
  const owner = db.owner(db.googleSession('google-colleague', ''))
  assert.equal(db.staff(owner), undefined)
  db.setStaff(owner, 'Alex')
  assert.equal(db.staff(owner), 'Alex')
  // A later sign-in from outside the company clears it.
  db.setStaff(owner, null)
  assert.equal(db.staff(owner), undefined)
  assert.equal(JSON.stringify(db.db.prepare('SELECT * FROM players WHERE id=?').get(owner)).includes('@'), false)
})

test('an avatar that is no longer on offer becomes a commander portrait on startup', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'avatars-'))
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  const file = join(dir, 'db.sqlite')
  let db = new Accounts(file)
  const session = db.googleSession('retired', '')
  const kept = db.googleSession('kept', '')
  db.editPlayer(kept, 'Kept', avatarUrls.at(-1))
  db.db.prepare("UPDATE players SET avatar='/avatars/wolf.webp' WHERE identity='google:retired'").run()
  db.db.close()
  db = new Accounts(file)
  t.after(() => db.db.close())
  const avatar = (identity) => db.db.prepare('SELECT avatar FROM players WHERE identity=?').get(identity).avatar
  assert.match(avatar('google:retired'), /^\/heroes\/[a-z]+-\d\.webp$/)
  assert.equal(avatar('google:kept'), avatarUrls.at(-1))
  assert.ok(session)
})
