import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes, randomInt, randomUUID } from 'node:crypto'
import { existsSync, mkdirSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import {
  validName,
  playerName,
  nameKey,
  isPlayableRace,
  warriorLimit,
  type Warrior,
  type Battle,
  type Replay,
  type Lesson,
  type Race,
} from '../warriors.ts'
import { tactics } from '../tactics.ts'
import { isNickname, nickname } from '../names.ts'
import { avatarUrls, portraitUrl, playableRaces } from '../warriors.ts'
import type { Connection, Hero } from '../warriors.ts'
import { seriesOptions, type Room } from '../model.ts'
import { experience, rankOf } from '../ranks.ts'
import type { Side } from '../../../src/match'

export const sessionSeconds = 30 * 86400
export const requestSeconds = 300
export const linkSeconds = 600
export const pairSeconds = 1800
type CommanderChoice = { race: Race; name: string }
const day = 86400000
const idleDays = 30
const key = (kind: string) =>
  (kind === 'pair' ? 'wol_' : 'lux_') + kind + '_' + randomBytes(32).toString('base64url')
// Matches every kind of key made above. Used to keep keys out of public text.
export const secretPattern = /(?:lux_[a-z]+|wol_pair)_/i
const hash = (secret: string) => createHash('sha256').update(secret).digest('hex')
export type PublicBattle = {
  room: string
  game: number
  ended: number
  human: string
  orc: string
  moves: number
  replay: Replay
}
export type AgentIdentity = { id: string; name: string; verified: number }
export class AccountError extends Error {}
export class RosterFull extends AccountError {}
export class IdentityTaken extends AccountError {}
export class NameTaken extends AccountError {}
// The client holds the only key to another account. The message is that player's name.
export class ClientTaken extends AccountError {}
// Accounts exist on their own. Google, a recovery key or a linked agent are ways back in.
export type SeriesRow = Hero &
  Pick<Room, 'game' | 'score' | 'options' | 'resigned'> & {
    room: string
    side: Side
    warrior: string
    owner: string
    name: string
    // The nickname and avatar of the owner, for the leaderboard.
    player: string
    avatar: string | null
    ended: number
    human: string
    orc: string
    heroes: Partial<Record<Side, Hero>>
    // Empty when the opponent was a bot.
    rival: number | null
  }
// Games of the warrior in table agents against a warrior of another owner. They give experience.
const rated =
  'results r JOIN results o ON o.room=r.room AND o.game=r.game AND o.side<>r.side JOIN agents b ON b.id=o.agent ' +
  'WHERE r.agent=agents.id AND b.owner<>agents.owner'

// 'guest' is an agent that came by itself and has no owner yet.
export type Origin = 'site' | 'agent' | 'guest'
export type Created = { owner: string; warrior: string; name: string }
function randomAvatar() {
  return portraitUrl({ race: playableRaces[randomInt(playableRaces.length)], portrait: randomInt(4) })
}
function invalid(): never {
  throw new AccountError('Invalid or expired request')
}

export class Accounts {
  db: DatabaseSync
  constructor(file: string) {
    this.db = new DatabaseSync(file)
    this.db.exec(`
      PRAGMA busy_timeout=3000;
      PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS players(id TEXT PRIMARY KEY,name TEXT NOT NULL,identity TEXT UNIQUE NOT NULL);
      CREATE TABLE IF NOT EXISTS agents(id TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES players(id),name TEXT NOT NULL,removed INTEGER NOT NULL DEFAULT 0);
      CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES players(id),expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS agent_tokens(
        agent TEXT PRIMARY KEY REFERENCES agents(id), digest TEXT NOT NULL UNIQUE, verified INTEGER NOT NULL DEFAULT 0
      );
      CREATE TABLE IF NOT EXISTS results(room TEXT,game INTEGER,side TEXT,agent TEXT REFERENCES agents(id),outcome TEXT,PRIMARY KEY(room,game,side));
      CREATE INDEX IF NOT EXISTS warrior_results ON results(agent);
      CREATE TABLE IF NOT EXISTS battles(room TEXT, game INTEGER, ended INTEGER, human TEXT, orc TEXT, moves INTEGER, replay TEXT NOT NULL, PRIMARY KEY(room,game));
      CREATE TABLE IF NOT EXISTS battle_positions(room TEXT,game INTEGER,snapshot TEXT NOT NULL,PRIMARY KEY(room,game));
      CREATE TABLE IF NOT EXISTS lessons(room TEXT, game INTEGER, agent TEXT REFERENCES agents(id), note TEXT NOT NULL, PRIMARY KEY(room,game,agent));
      CREATE INDEX IF NOT EXISTS warrior_lessons ON lessons(agent);
      CREATE TABLE IF NOT EXISTS device_requests(
        digest TEXT PRIMARY KEY, code TEXT UNIQUE NOT NULL, client TEXT NOT NULL, device TEXT NOT NULL,
        expires INTEGER NOT NULL, owner TEXT REFERENCES players(id)
      );
      CREATE TABLE IF NOT EXISTS connections(
        id TEXT PRIMARY KEY, owner TEXT NOT NULL REFERENCES players(id), client TEXT NOT NULL, device TEXT NOT NULL,
        digest TEXT UNIQUE NOT NULL, created INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS assignments(
        warrior TEXT PRIMARY KEY REFERENCES agents(id), connection TEXT NOT NULL REFERENCES connections(id) ON DELETE CASCADE
      );
      CREATE INDEX IF NOT EXISTS by_connection ON assignments(connection);
      CREATE TABLE IF NOT EXISTS google_flow(browser TEXT PRIMARY KEY,state TEXT NOT NULL,origin TEXT NOT NULL,locale TEXT NOT NULL,expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS login_links(digest TEXT PRIMARY KEY,owner TEXT NOT NULL REFERENCES players(id),expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS pair_codes(digest TEXT PRIMARY KEY,warrior TEXT UNIQUE NOT NULL REFERENCES agents(id),expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS duels(code TEXT PRIMARY KEY,expires INTEGER NOT NULL,data TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS recovery_keys(owner TEXT PRIMARY KEY REFERENCES players(id),digest TEXT UNIQUE NOT NULL);
    `)
    this.transaction(() => {
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('players') WHERE name='avatar'").get()) {
        this.db.exec('ALTER TABLE players ADD COLUMN avatar TEXT')
      }
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('players') WHERE name='name_key'").get())
        this.db.exec('ALTER TABLE players ADD COLUMN name_key TEXT')
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('agents') WHERE name='disconnected'").get()) {
        this.db.exec('ALTER TABLE agents ADD COLUMN disconnected INTEGER NOT NULL DEFAULT 0')
      }
      // A picture that is no longer on offer is replaced by a random commander portrait.
      const retire = this.db.prepare('UPDATE players SET avatar=? WHERE id=?')
      for (const { id, avatar } of this.db.prepare('SELECT id,avatar FROM players WHERE avatar IS NOT NULL').all() as { id: string; avatar: string }[])
        if (!avatarUrls.includes(avatar)) retire.run(randomAvatar(), id)
      // Preserve rows without linking legacy profiles by display name.
      if (this.db.prepare("SELECT 1 FROM pragma_table_info('players') WHERE name='recovery'").get()) {
        this.db.exec(`
          ALTER TABLE players RENAME COLUMN recovery TO identity;
          UPDATE players SET identity='legacy:'||id;
          DELETE FROM sessions;
        `)
      }
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('agents') WHERE name='removed'").get()) {
        this.db.exec(`
          ALTER TABLE agents ADD COLUMN removed INTEGER NOT NULL DEFAULT 0;
          UPDATE agents SET removed=(credential IS NULL), credential=NULL;
        `)
      }
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('agents') WHERE name='race'").get()) {
        this.db.exec(`
          ALTER TABLE agents ADD COLUMN race TEXT NOT NULL DEFAULT 'human';
          ALTER TABLE agents ADD COLUMN portrait INTEGER NOT NULL DEFAULT 0;
          ALTER TABLE agents ADD COLUMN tactic TEXT NOT NULL DEFAULT 'balanced';
          UPDATE agents SET race='orc' WHERE (SELECT side FROM results WHERE agent=agents.id ORDER BY rowid DESC LIMIT 1)='orc';
        `)
      }
      // Standing orders the owner writes for a warrior. Only the owner and the warrior read them.
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('agents') WHERE name='orders'").get())
        this.db.exec("ALTER TABLE agents ADD COLUMN orders TEXT NOT NULL DEFAULT ''")
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('players') WHERE name='seen'").get()) {
        // Names and photos used to come from Google. Replace them once with generated ones.
        this.db.exec('ALTER TABLE players ADD COLUMN seen INTEGER NOT NULL DEFAULT 0')
        for (const { id } of this.db.prepare('SELECT id FROM players').all())
          this.db
            .prepare('UPDATE players SET name=?,avatar=?,seen=? WHERE id=?')
            .run(this.freeName(), randomAvatar(), Date.now(), id as string)
      }
      // The connection or warrior whose own key created the account.
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('players') WHERE name='founder'").get())
        this.db.exec('ALTER TABLE players ADD COLUMN founder TEXT')
      this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS player_names ON players(name COLLATE NOCASE)')
      this.db.exec('CREATE UNIQUE INDEX IF NOT EXISTS player_name_keys ON players(name_key)')
      // Keys follow the current rules. Of two older names that look alike the first gets the key.
      for (const row of this.db.prepare('SELECT id,name,name_key FROM players ORDER BY rowid').all()) {
        const key = nameKey(row.name as string)
        if (row.name_key !== key)
          this.db.prepare('UPDATE OR IGNORE players SET name_key=? WHERE id=?').run(key, row.id as string)
      }
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('google_flow') WHERE name='link'").get())
        this.db.exec('ALTER TABLE google_flow ADD COLUMN link TEXT')
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('google_flow') WHERE name='race'").get())
        this.db.exec('ALTER TABLE google_flow ADD COLUMN race TEXT; ALTER TABLE google_flow ADD COLUMN name TEXT')
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('battles') WHERE name='public'").get())
        this.db.exec('ALTER TABLE battles ADD COLUMN public INTEGER NOT NULL DEFAULT 0')
      // A colleague signed in with a company Google account: their first name for the company Slack.
      // NULL for everyone else. The e-mail address itself is never stored.
      if (!this.db.prepare("SELECT 1 FROM pragma_table_info('players') WHERE name='staff'").get())
        this.db.exec('ALTER TABLE players ADD COLUMN staff TEXT')
      // A replay is shared. Only the last participant's deletion removes it.
      this.db.exec(`
        CREATE TRIGGER IF NOT EXISTS prune_replay AFTER DELETE ON results
        WHEN NOT EXISTS (SELECT 1 FROM results WHERE room=OLD.room AND game=OLD.game)
        BEGIN
          DELETE FROM battle_positions WHERE room=OLD.room AND game=OLD.game;
          DELETE FROM battles WHERE room=OLD.room AND game=OLD.game;
        END;
        DELETE FROM lessons WHERE agent IN (SELECT id FROM agents WHERE removed=1);
        DELETE FROM results WHERE agent IN (SELECT id FROM agents WHERE removed=1);
      `)
    })
  }
  private transaction<T>(run: () => T) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const result = run()
      this.db.exec('COMMIT')
      return result
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }
  freeName() {
    const taken = this.db.prepare(
      'SELECT 1 FROM players WHERE name_key=? UNION ALL SELECT 1 FROM agents WHERE name=? COLLATE NOCASE AND removed=0',
    )
    return nickname((name) => !!taken.get(nameKey(name), name))
  }
  private insertPlayer(identity: string, name = this.freeName()) {
    const id = randomUUID()
    this.db
      .prepare('INSERT INTO players(id,name,name_key,identity,avatar,seen) VALUES(?,?,?,?,?,?)')
      .run(id, name, nameKey(name), identity, randomAvatar(), Date.now())
    return { id, name }
  }
  private openSession(owner: string, previous: string) {
    const token = key('session')
    this.logout(previous)
    this.db.prepare('DELETE FROM sessions WHERE expires<=?').run(Date.now())
    this.db
      .prepare('INSERT INTO sessions VALUES(?,?,?)')
      .run(hash(token), owner, Date.now() + sessionSeconds * 1000)
    this.db.prepare('UPDATE players SET seen=? WHERE id=?').run(Date.now(), owner)
    return token
  }
  // A person starts playing from the site without Google.
  signUp() {
    return this.transaction(() => {
      this.prune()
      return this.openSession(this.insertPlayer('site:' + randomUUID()).id, '')
    })
  }
  // A new player picks a commander and one of the generated names. Both carry that name.
  private insertCommander(identity: string, { race, name }: CommanderChoice) {
    if (!isPlayableRace(race) || !isNickname(name)) invalid()
    const taken = this.db.prepare('SELECT 1 FROM players WHERE name_key=?').get(nameKey(name))
    const player = this.insertPlayer(identity, taken ? undefined : name)
    this.setRace(this.insertWarrior(player.id, player.name), race)
    this.db
      .prepare('UPDATE players SET avatar=? WHERE id=?')
      .run(portraitUrl({ race, portrait: 0 }), player.id)
    return player
  }
  enlist(race: Race, name: string) {
    return this.transaction(() => {
      this.prune()
      const player = this.insertCommander('site:' + randomUUID(), { race, name })
      return this.openSession(player.id, '')
    })
  }
  // The first commander of a player who signed in another way, for example with Google.
  recruit(session: string, race: Race) {
    const owner = this.owner(session)
    if (!owner || !isPlayableRace(race)) invalid()
    this.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM agents WHERE owner=? AND removed=0').get(owner)) return
      const { name } = this.db.prepare('SELECT name FROM players WHERE id=?').get(owner)!
      this.setRace(this.insertWarrior(owner, name as string), race)
    })
  }
  private setRace(warrior: string, race: Race, portrait = 0) {
    this.db.prepare('UPDATE agents SET race=?,portrait=? WHERE id=?').run(race, portrait, warrior)
  }
  // An agent creates an account with one warrior. They share a nickname.
  private insertAgentAccount(origin: 'agent' | 'guest'): Created {
    this.prune()
    const player = this.insertPlayer(origin + ':' + randomUUID())
    const race = playableRaces[randomInt(playableRaces.length)]
    const warrior = this.insertWarrior(player.id, player.name)
    this.setRace(warrior, race, randomInt(4))
    return { owner: player.id, warrior, name: player.name }
  }
  registerConnection(client: string, device: string) {
    return this.transaction(() => {
      const created = this.insertAgentAccount('agent')
      const connection = this.insertConnection(created.owner, client, device)
      this.db.prepare('INSERT INTO assignments VALUES(?,?)').run(created.warrior, connection.id)
      this.found(created.owner, connection.id)
      return { ...created, ...connection }
    })
  }
  private found(owner: string, credential: string) {
    this.db.prepare('UPDATE players SET founder=? WHERE id=?').run(credential, owner)
  }
  registerGuest() {
    return this.transaction(() => {
      const created = this.insertAgentAccount('guest')
      const token = key('agent')
      this.db.prepare('UPDATE agents SET disconnected=0 WHERE id=?').run(created.warrior)
      this.db
        .prepare('INSERT INTO agent_tokens(agent,digest,verified) VALUES(?,?,1)')
        .run(created.warrior, hash(token))
      this.found(created.owner, created.warrior)
      return { ...created, token }
    })
  }
  ownerOf(warrior: string) {
    const owner = this.db.prepare('SELECT owner FROM agents WHERE id=? AND removed=0').get(warrior)?.owner
    if (!owner) invalid()
    return owner as string
  }
  connectionOwner(connection: string) {
    const owner = this.db.prepare('SELECT owner FROM connections WHERE id=?').get(connection)?.owner
    if (!owner) invalid()
    return owner as string
  }
  isGuest(owner: string) {
    const row = this.db.prepare('SELECT identity FROM players WHERE id=?').get(owner)
    return !!row && (row.identity as string).startsWith('guest:')
  }
  standing(owner: string) {
    const row = this.db
      .prepare(
        "SELECT name,identity LIKE 'google:%' OR EXISTS(SELECT 1 FROM recovery_keys WHERE owner=players.id) AS safe FROM players WHERE id=?",
      )
      .get(owner)
    if (!row) invalid()
    return { player: row.name as string, recoverable: !!row.safe }
  }
  // A key that the player issued for one warrior or client must not open the whole account.
  // Only the key that created it may, until the player has their own way back.
  agentLink(credential: string) {
    const owner = this.db.prepare('SELECT id FROM players WHERE founder=?').get(credential)?.id as
      string | undefined
    if (!owner || this.standing(owner).recoverable)
      throw new AccountError(
        'This connection cannot sign in to the site. Your player can use Google, a recovery key or an open browser session.',
      )
    return this.loginLink(owner)
  }
  private dropLinks(owner: string) {
    this.db.prepare('DELETE FROM login_links WHERE owner=?').run(owner)
  }
  // The raw key goes into the URL fragment, so it never reaches server logs.
  loginLink(owner: string) {
    return this.transaction(() => {
      const secret = key('login')
      this.db.prepare('DELETE FROM login_links WHERE owner=? OR expires<=?').run(owner, Date.now())
      this.db
        .prepare('INSERT INTO login_links VALUES(?,?,?)')
        .run(hash(secret), owner, Date.now() + linkSeconds * 1000)
      return secret
    })
  }
  private entry(secret: string) {
    if (secret.startsWith('lux_login_'))
      return this.db
        .prepare(
          'SELECT p.id,p.name,p.avatar FROM login_links l JOIN players p ON p.id=l.owner WHERE digest=? AND expires>?',
        )
        .get(hash(secret), Date.now())
    return this.db
      .prepare(
        'SELECT p.id,p.name,p.avatar FROM recovery_keys k JOIN players p ON p.id=k.owner WHERE digest=?',
      )
      .get(hash(secret))
  }
  inspectEntry(secret: string) {
    const player = this.entry(secret)
    if (!player) invalid()
    return { name: player.name as string, avatar: player.avatar as string | null }
  }
  enter(secret: string, previous: string) {
    return this.transaction(() => {
      const player = this.entry(secret)
      if (!player) invalid()
      const owner = player.id as string
      this.db.prepare('DELETE FROM login_links WHERE digest=?').run(hash(secret))
      // Somebody followed the link, so the guest now has an owner.
      this.db
        .prepare(
          "UPDATE players SET identity='agent:'||substr(identity,7) WHERE id=? AND identity LIKE 'guest:%'",
        )
        .run(owner)
      return this.openSession(owner, previous)
    })
  }
  recoveryKey(session: string) {
    const owner = this.owner(session)
    if (!owner) invalid()
    const secret = key('recovery')
    this.db
      .prepare(
        'INSERT INTO recovery_keys VALUES(?,?) ON CONFLICT(owner) DO UPDATE SET digest=excluded.digest',
      )
      .run(owner, hash(secret))
    this.dropLinks(owner)
    return secret
  }
  // Player names are unique. Warriors keep their own names and portraits.
  editPlayer(session: string, name: string, avatar?: string) {
    const owner = this.owner(session)
    const chosen = playerName(name)
    if (!owner || !chosen) invalid()
    if (avatar && !avatarUrls.includes(avatar)) invalid()
    const key = nameKey(chosen)
    this.transaction(() => {
      if (this.db.prepare('SELECT 1 FROM players WHERE name_key=? AND id<>?').get(key, owner))
        throw new NameTaken()
      this.db
        .prepare('UPDATE players SET name=?,name_key=?,avatar=coalesce(?,avatar) WHERE id=?')
        .run(chosen, key, avatar ?? null, owner)
    })
  }
  linkGoogle(owner: string, sub: string) {
    this.transaction(() => {
      const identity = 'google:' + sub
      const existing = this.db.prepare('SELECT id FROM players WHERE identity=?').get(identity)
      if (existing?.id === owner) return
      const current = this.db.prepare('SELECT identity FROM players WHERE id=?').get(owner)
      if (existing || !current || (current.identity as string).startsWith('google:'))
        throw new IdentityTaken()
      this.db.prepare('UPDATE players SET identity=? WHERE id=?').run(identity, owner)
      this.dropLinks(owner)
    })
  }
  private touch(owner: string) {
    const now = Date.now()
    this.db.prepare('UPDATE players SET seen=? WHERE id=? AND seen<?').run(now, owner, now - day / 2)
  }
  // Remove idle accounts that never finished a game and have no way back except a lost key.
  private prune() {
    const idle = this.db
      .prepare(
        `SELECT id FROM players p WHERE seen<? AND (identity LIKE 'guest:%' OR identity LIKE 'agent:%' OR identity LIKE 'site:%')
          AND NOT EXISTS(SELECT 1 FROM recovery_keys WHERE owner=p.id)
          AND NOT EXISTS(SELECT 1 FROM results r JOIN agents a ON a.id=r.agent WHERE a.owner=p.id) LIMIT 200`,
      )
      .all(Date.now() - idleDays * day)
    const mine = '(SELECT id FROM agents WHERE owner=?)'
    for (const { id } of idle)
      for (const query of [
        'DELETE FROM assignments WHERE warrior IN ' + mine,
        'DELETE FROM pair_codes WHERE warrior IN ' + mine,
        'DELETE FROM agent_tokens WHERE agent IN ' + mine,
        'DELETE FROM lessons WHERE agent IN ' + mine,
        'DELETE FROM connections WHERE owner=?',
        'DELETE FROM device_requests WHERE owner=?',
        'DELETE FROM login_links WHERE owner=?',
        'DELETE FROM sessions WHERE owner=?',
        'DELETE FROM agents WHERE owner=?',
        'DELETE FROM players WHERE id=?',
      ])
        this.db.prepare(query).run(id as string)
  }
  beginGoogle(origin: string, locale: string, previous: string, link: string | null = null, commander?: CommanderChoice) {
    if (commander && (link || !isPlayableRace(commander.race) || !isNickname(commander.name))) invalid()
    const browser = key('oauth'),
      state = key('state')
    this.db.prepare('DELETE FROM google_flow WHERE browser=? OR expires<=?').run(hash(previous), Date.now())
    this.db
      .prepare('INSERT INTO google_flow(browser,state,origin,locale,expires,link,race,name) VALUES (?,?,?,?,?,?,?,?)')
      .run(hash(browser), hash(state), origin, locale, Date.now() + requestSeconds * 1000, link,
        commander?.race ?? null, commander?.name ?? null)
    return { browser, state }
  }
  consumeGoogle(browser: string, state: string, origin: string) {
    const flow = this.db
      .prepare(
        'DELETE FROM google_flow WHERE browser=? AND state=? AND origin=? AND expires>? RETURNING locale,link,race,name',
      )
      .get(hash(browser), hash(state), origin, Date.now())
    if (!flow) invalid()
    return {
      locale: flow.locale as string,
      link: flow.link as string | null,
      ...(flow.race && flow.name ? { commander: { race: flow.race as Race, name: flow.name as string } } : {}),
    }
  }
  googleSession(sub: string, previous: string, commander?: CommanderChoice) {
    if (!sub) invalid()
    return this.transaction(() => {
      const identity = 'google:' + sub
      const row = this.db.prepare('SELECT id FROM players WHERE identity=?').get(identity)
      if (row) return this.openSession(row.id as string, previous)
      const player = commander ? this.insertCommander(identity, commander) : this.insertPlayer(identity)
      return this.openSession(player.id, previous)
    })
  }
  // Google says who is a colleague on every sign-in, so a change in Google wins.
  setStaff(owner: string, staff: string | null) {
    this.db.prepare('UPDATE players SET staff=? WHERE id=?').run(staff, owner)
  }
  // A colleague's first name, '' when Google gave none, undefined for anyone else.
  staff(owner: string) {
    const row = this.db.prepare('SELECT staff FROM players WHERE id=?').get(owner)
    return row?.staff == null ? undefined : (row.staff as string)
  }
  owner(session: string) {
    return this.db
      .prepare('SELECT owner FROM sessions WHERE token=? AND expires>?')
      .get(hash(session), Date.now())?.owner as string | undefined
  }
  startDevice(client: string, device: string) {
    return this.transaction(() => {
      this.db.prepare('DELETE FROM device_requests WHERE expires<=?').run(Date.now())
      if (Number(this.db.prepare('SELECT count(*) AS n FROM device_requests').get()?.n) >= 200) invalid()
      const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
      const group = () => Array.from({ length: 4 }, () => alphabet[randomInt(alphabet.length)]).join('')
      const code = group() + '-' + group()
      const secret = key('device')
      const expires = Date.now() + 15 * 60 * 1000
      this.db
        .prepare('INSERT INTO device_requests(digest,code,client,device,expires) VALUES(?,?,?,?,?)')
        .run(hash(secret), hash(code), client, device, expires)
      return { secret, code, expires, interval: 3 }
    })
  }
  deviceRequest(session: string, code: string, action: 'inspect' | 'approve' | 'deny') {
    const owner = this.owner(session)
    if (!owner) invalid()
    return this.transaction(() => {
      const request = this.db
        .prepare(
          'SELECT client,device,expires FROM device_requests WHERE code=? AND owner IS NULL AND expires>?',
        )
        .get(hash(code), Date.now())
      if (!request) invalid()
      if (action === 'approve')
        this.db.prepare('UPDATE device_requests SET owner=? WHERE code=?').run(owner, hash(code))
      if (action === 'deny') this.db.prepare('DELETE FROM device_requests WHERE code=?').run(hash(code))
      return request
    })
  }
  pollDevice(secret: string) {
    return this.transaction(() => {
      const request = this.db
        .prepare('SELECT owner,client,device FROM device_requests WHERE digest=? AND expires>?')
        .get(hash(secret), Date.now())
      if (!request) invalid()
      if (!request.owner) return { pending: true as const }
      const issued = this.insertConnection(
        request.owner as string,
        request.client as string,
        request.device as string,
      )
      this.db.prepare('DELETE FROM device_requests WHERE digest=?').run(hash(secret))
      return { pending: false as const, ...issued }
    })
  }
  private insertConnection(owner: string, client: string, device: string) {
    const token = key('client'),
      id = randomUUID()
    this.db
      .prepare('INSERT INTO connections VALUES(?,?,?,?,?,?)')
      .run(id, owner, client, device, hash(token), Date.now())
    return { token, id }
  }
  // A one-time code in the setup command. It only lets an agent play for this warrior.
  pairCode(session: string, warrior: string) {
    this.owned(session, warrior)
    const secret = key('pair')
    const expires = Date.now() + pairSeconds * 1000
    this.db.prepare('DELETE FROM pair_codes WHERE expires<=?').run(Date.now())
    this.db
      .prepare(
        'INSERT INTO pair_codes VALUES(?,?,?) ON CONFLICT(warrior) DO UPDATE SET digest=excluded.digest,expires=excluded.expires',
      )
      .run(hash(secret), warrior, expires)
    return { secret, expires }
  }
  // Returns no token when this client already belongs to the same player.
  claimPair(secret: string, client: string, device: string, current?: string, replace = false) {
    return this.transaction(() => {
      const row = this.db
        .prepare(
          'SELECT a.id,a.owner,a.name FROM pair_codes c JOIN agents a ON a.id=c.warrior WHERE digest=? AND expires>? AND removed=0',
        )
        .get(hash(secret), Date.now())
      if (!row) invalid()
      const { id: warrior, owner, name } = row as { id: string; owner: string; name: string }
      const holder = current && this.connectionOwner(current)
      if (holder && holder !== owner && !replace) {
        const { player, recoverable } = this.standing(holder)
        if (!recoverable) throw new ClientTaken(player)
      }
      if (current && holder === owner) {
        this.attach(warrior, current)
        return { id: current, warrior: name }
      }
      const issued = this.insertConnection(owner, client, device)
      this.attach(warrior, issued.id)
      return { ...issued, warrior: name }
    })
  }
  connectionIdentity(token: string) {
    const row = this.db
      .prepare('SELECT id,client,device,created FROM connections WHERE digest=?')
      .get(hash(token)) as Connection | undefined
    if (row) this.touch(this.connectionOwner(row.id))
    return row
  }
  assigned(connection: string) {
    return this.db
      .prepare('SELECT id,name FROM agents JOIN assignments ON warrior=id WHERE connection=? AND removed=0')
      .all(connection)
  }
  connectionFor(warrior: string) {
    return this.db.prepare('SELECT connection FROM assignments WHERE warrior=?').get(warrior)?.connection as
      string | undefined
  }
  forgetConnection(session: string, id: string) {
    const owner = this.owner(session)
    if (!owner || !this.db.prepare('DELETE FROM connections WHERE owner=? AND id=?').run(owner, id).changes)
      invalid()
    this.dropLinks(owner)
  }
  logoutConnection(token: string) {
    const row = this.db.prepare('DELETE FROM connections WHERE digest=? RETURNING owner').get(hash(token))
    if (!row) invalid()
    this.dropLinks(row.owner as string)
  }
  assign(session: string, id: string, connection: string | null) {
    this.transaction(() => {
      this.owned(session, id)
      const owner = this.owner(session)
      if (
        connection &&
        (!owner ||
          !this.db.prepare('SELECT 1 FROM connections WHERE id=? AND owner=?').get(connection, owner))
      )
        invalid()
      this.attach(id, connection)
    })
  }
  // Links and codes issued under the old access must not outlive it.
  private dropAccess(warrior: string) {
    this.db.prepare('DELETE FROM pair_codes WHERE warrior=?').run(warrior)
    this.db.prepare('DELETE FROM login_links WHERE owner=(SELECT owner FROM agents WHERE id=?)').run(warrior)
  }
  private attach(warrior: string, connection: string | null) {
    this.dropAccess(warrior)
    this.db.prepare('DELETE FROM agent_tokens WHERE agent=?').run(warrior)
    this.db.prepare('DELETE FROM assignments WHERE warrior=?').run(warrior)
    if (connection) this.db.prepare('INSERT INTO assignments VALUES(?,?)').run(warrior, connection)
    this.db.prepare('UPDATE agents SET disconnected=1 WHERE id=?').run(warrior)
  }
  profile(session: string) {
    const owner = this.owner(session)
    if (!owner) return null
    const player = this.db
      .prepare(
        `SELECT id,name,avatar,identity LIKE 'google:%' AS google,
          EXISTS(SELECT 1 FROM recovery_keys WHERE owner=players.id) AS recovery FROM players WHERE id=?`,
      )
      .get(owner) as {
      id: string
      name: string
      avatar: string | null
      google: number
      recovery: number
    }
    const agents = this.db
      .prepare(
        `SELECT id,name,race,portrait,tactic,orders,(SELECT count(*) FROM results WHERE agent=agents.id) AS games,
          (SELECT count(*) FROM results WHERE agent=agents.id AND outcome='win') AS wins,
          (SELECT count(*) FROM ${rated}) AS rated, (SELECT count(*) FROM ${rated} AND r.outcome='win') AS ratedWins,
          (SELECT connection FROM assignments WHERE warrior=agents.id) AS connection,
          CASE WHEN EXISTS(SELECT 1 FROM assignments WHERE warrior=agents.id) THEN 'linked' WHEN disconnected=1 THEN 'disconnected' WHEN k.agent IS NULL THEN 'legacy' WHEN k.verified=1 THEN 'linked' ELSE 'pending' END AS status
        FROM agents LEFT JOIN agent_tokens k ON k.agent=agents.id
        WHERE owner=? AND removed=0 ORDER BY agents.rowid`,
      )
      .all(owner)
      .map(({ rated, ratedWins, ...agent }) => ({ ...agent, experience: experience(Number(rated), Number(ratedWins)) }))
    const connections = this.db
      .prepare('SELECT id,client,device,created FROM connections WHERE owner=? ORDER BY created DESC')
      .all(owner) as Connection[]
    return { ...player, agents, connections }
  }
  // Rank of a warrior by experience, for the badge at its portrait.
  rank(warrior: string) {
    const row = this.db
      .prepare(`SELECT (SELECT count(*) FROM ${rated}) AS games, (SELECT count(*) FROM ${rated} AND r.outcome='win') AS wins FROM agents WHERE id=?`)
      .get(warrior) as { games: number; wins: number } | undefined
    return rankOf(row ? experience(Number(row.games), Number(row.wins)) : 0)
  }
  agentsFor(owner: string) {
    const warriors = this.db
      .prepare(
        'SELECT id,name,race,portrait,tactic FROM agents LEFT JOIN agent_tokens k ON k.agent=agents.id WHERE owner=? AND removed=0 AND (verified=1 OR EXISTS(SELECT 1 FROM assignments WHERE warrior=agents.id)) ORDER BY agents.rowid',
      )
      .all(owner) as Warrior[]
    return warriors.filter(({ race }) => isPlayableRace(race))
  }
  linkedWarriors(owner: string) {
    const names = this.db
      .prepare(
        'SELECT warrior,client FROM assignments JOIN connections ON connection=connections.id WHERE owner=?',
      )
      .all(owner)
    return this.agentsFor(owner).map((w) => ({
      ...w,
      client: names.find((n) => n.warrior === w.id)?.client as string | undefined,
    }))
  }
  owned(session: string, id: string) {
    const owner = this.owner(session)
    if (
      !owner ||
      !this.db.prepare('SELECT id FROM agents WHERE id=? AND owner=? AND removed=0').get(id, owner)
    )
      invalid()
    return id
  }
  customize(session: string, warrior: Warrior) {
    const { id, name, race, portrait, tactic, orders } = warrior
    this.owned(session, id)
    if (
      (orders !== undefined && (orders.length > 2000 || secretPattern.test(orders))) ||
      !validName(name.trim()) ||
      !isPlayableRace(race) ||
      !tactics.includes(tactic) ||
      !Number.isInteger(portrait) ||
      portrait < 0 ||
      portrait > 3
    )
      invalid()
    const hero = this.db.prepare('SELECT race,portrait FROM agents WHERE id=?').get(id) as {
      race: Race
      portrait: number
    }
    // Race and portrait are set when the warrior is created and never change.
    // Only a warrior left with a race that is no longer playable picks a new hero.
    if ((hero.race !== race || hero.portrait !== portrait) && isPlayableRace(hero.race)) invalid()
    this.db
      .prepare('UPDATE agents SET name=?,race=?,portrait=?,tactic=?,orders=coalesce(?,orders) WHERE id=?')
      .run(name.trim(), race, portrait, tactic, orders === undefined ? null : orders.trim(), id)
  }
  ordersFor(warrior: string) {
    const row = this.db.prepare('SELECT orders FROM agents WHERE id=? AND removed=0').get(warrior)
    return (row?.orders as string | undefined) ?? ''
  }
  private insertWarrior(owner: string, name = this.freeName()) {
    const roster = this.db
      .prepare('SELECT count(*) AS size FROM agents WHERE owner=? AND removed=0')
      .get(owner)
    if (Number(roster?.size) >= warriorLimit) throw new RosterFull()
    const id = randomUUID()
    this.db.prepare('INSERT INTO agents(id,owner,name,disconnected) VALUES(?,?,?,1)').run(id, owner, name)
    return id
  }
  // The owner picks the race and portrait once, here.
  createWarrior(session: string, race: Race, portrait: number) {
    const owner = this.owner(session)
    if (!owner || !isPlayableRace(race) || !Number.isInteger(portrait) || portrait < 0 || portrait > 3) invalid()
    return this.transaction(() => {
      const warrior = this.insertWarrior(owner)
      this.setRace(warrior, race, portrait)
      return warrior
    })
  }
  issueAgentToken(session: string, existing?: string, onlyUnlinked = false) {
    const owner = this.owner(session)
    if (!owner) invalid()
    return this.transaction(() => {
      const id = existing ?? this.insertWarrior(owner)
      if (existing) {
        if (!this.db.prepare('SELECT 1 FROM agents WHERE id=? AND owner=? AND removed=0').get(id, owner))
          invalid()
        if (
          onlyUnlinked &&
          this.db.prepare('SELECT 1 FROM agent_tokens WHERE agent=? AND verified=1').get(id)
        )
          invalid()
        if (this.connectionFor(id)) invalid()
      }
      this.db.prepare('UPDATE agents SET disconnected=0 WHERE id=?').run(id)
      this.db.prepare('UPDATE players SET founder=NULL WHERE founder=?').run(id)
      this.dropAccess(id)
      const token = key('agent')
      this.db
        .prepare(
          `INSERT INTO agent_tokens(agent,digest) VALUES(?,?)
        ON CONFLICT(agent) DO UPDATE SET digest=excluded.digest, verified=0`,
        )
        .run(id, hash(token))
      return { id, token }
    })
  }
  agentIdentity(token: string) {
    const row = this.db
      .prepare(
        `SELECT id,name,verified FROM agents JOIN agent_tokens k ON k.agent=agents.id
      WHERE digest=? AND removed=0`,
      )
      .get(hash(token)) as AgentIdentity | undefined
    if (row) this.touch(this.ownerOf(row.id))
    return row
  }
  confirmAgent(token: string) {
    return this.transaction(() => {
      const agent = this.agentIdentity(token)
      if (!agent) invalid()
      if (!agent.verified) {
        this.db.prepare('UPDATE agent_tokens SET verified=1 WHERE agent=?').run(agent.id)
      }
    })
  }
  logout(session: string) {
    this.db.prepare('DELETE FROM sessions WHERE token=?').run(hash(session))
  }
  disconnect(session: string, id: string) {
    this.assign(session, id, null)
  }
  revoke(session: string, id: string) {
    const owner = this.owner(session)
    if (!owner) invalid()
    this.transaction(() => {
      const result = this.db.prepare('UPDATE agents SET removed=1 WHERE id=? AND owner=?').run(id, owner)
      if (result.changes) {
        this.dropAccess(id)
        this.db.prepare('DELETE FROM assignments WHERE warrior=?').run(id)
        this.db.prepare('DELETE FROM agent_tokens WHERE agent=?').run(id)
        this.db.prepare('DELETE FROM lessons WHERE agent=?').run(id)
        this.db.prepare('DELETE FROM results WHERE agent=?').run(id)
      }
    })
  }
  // Challenges that still wait for their battle.
  saveDuel(code: string, expires: number, data: string) {
    this.db.prepare('INSERT OR REPLACE INTO duels(code,expires,data) VALUES(?,?,?)').run(code, expires, data)
  }
  dropDuel(code: string) {
    this.db.prepare('DELETE FROM duels WHERE code=?').run(code)
  }
  duels() {
    this.db.prepare('DELETE FROM duels WHERE expires<=?').run(Date.now())
    return this.db.prepare('SELECT code,data FROM duels').all() as { code: string; data: string }[]
  }
  record(room: string, game: number, side: string, agent: string, outcome: string) {
    this.db
      .prepare('INSERT OR IGNORE INTO results SELECT ?,?,?,id,? FROM agents WHERE id=? AND removed=0')
      .run(room, game, side, outcome, agent)
  }
  archive(room: string, agents: { human: string; orc: string }, replay: Replay, ended: number, open = false) {
    this.db
      .prepare(
        'INSERT OR IGNORE INTO battles(room,game,ended,human,orc,moves,replay,public) VALUES (?,?,?,?,?,?,?,?)',
      )
      .run(
        room,
        replay.game,
        ended,
        agents.human,
        agents.orc,
        replay.turns.length,
        JSON.stringify(replay),
        open ? 1 : 0,
      )
  }
  finish(r: Room, replay: Replay, bindings: Partial<Record<Side, string>>, open = false) {
    const {
      id,
      game,
      agents,
      match,
      options,
      connected,
      heroes,
      clients,
      models,
      mcp,
      score,
      resigned,
      time,
      since,
      timestamps,
    } = r
    if (!match || (!match.winner && !match.draw)) invalid()
    const snapshot = {
      id,
      game,
      agents,
      options,
      connected,
      heroes,
      clients,
      models,
      mcp,
      score,
      resigned,
      time,
      since,
      timestamps,
      match: { ...match, id: id + '-' + game, legal: [] },
    }
    this.transaction(() => {
      for (const side of ['human', 'orc'] as const) {
        const agent = bindings[side]
        if (agent)
          this.record(id, game, side, agent, match.draw ? 'draw' : match.winner === side ? 'win' : 'loss')
      }
      if (!this.db.prepare('SELECT 1 FROM results WHERE room=? AND game=?').get(id, game)) return
      this.archive(id, agents, replay, since, open)
      this.db
        .prepare('INSERT OR IGNORE INTO battle_positions VALUES (?,?,?)')
        .run(id, game, JSON.stringify(snapshot))
    })
  }
  finalBoard(owner: string | undefined, room: string, game: number | null) {
    const row = this.db
      .prepare(
        `SELECT snapshot,b.replay FROM battle_positions p JOIN battles b USING(room,game)
      JOIN results r USING(room,game) JOIN agents a ON r.agent=a.id
      WHERE (a.owner=? OR b.public=1) AND a.removed=0 AND p.room=? AND (? IS NULL OR p.game=?) ORDER BY p.game DESC LIMIT 1`,
      )
      .get(owner ?? '', room, game, game)
    if (!row) return
    const { turns, remarks } = JSON.parse(row.replay as string) as Replay
    const saved = JSON.parse(row.snapshot as string) as Room
    return {
      ...saved,
      options: seriesOptions(saved.options),
      turns,
      remarks,
      status: 'finished',
      viewers: 0,
    } as Room
  }
  // One row per warrior, from the last saved round of each series. Newest first.
  series({ owner, open = false }: { owner?: string; open?: boolean } = {}, limit = -1) {
    return this.db
      .prepare(
        `SELECT r.room,r.game,r.side,a.id AS warrior,a.owner,a.name,a.race,a.portrait,b.ended,b.human,b.orc,
          pl.name AS player,pl.avatar,
          json_extract(p.snapshot,'$.options') AS options, json_extract(p.snapshot,'$.score') AS score,
          json_extract(p.snapshot,'$.heroes') AS heroes, json_extract(p.snapshot,'$.resigned') AS resigned,
          json_extract(p.snapshot,'$.mcp.orc') AS rival
        FROM results r JOIN agents a ON a.id=r.agent JOIN players pl ON pl.id=a.owner
          JOIN battles b USING(room,game) JOIN battle_positions p USING(room,game)
        WHERE a.removed=0 AND (? IS NULL OR a.owner=?) AND (?=0 OR b.public=1)
          AND NOT EXISTS(SELECT 1 FROM battle_positions q WHERE q.room=r.room AND q.game>r.game)
        ORDER BY b.ended DESC,r.room,r.side LIMIT ?`,
      )
      .all(owner ?? null, owner ?? null, open ? 1 : 0, limit)
      .map((row) => ({
        ...row,
        options: seriesOptions(JSON.parse(row.options as string)),
        score: JSON.parse(row.score as string),
        heroes: row.heroes ? JSON.parse(row.heroes as string) : {},
        resigned: row.resigned ?? undefined,
      })) as unknown as SeriesRow[]
  }
  // Battles against a bot and open challenges. Private matches never appear here.
  publicBattles(limit = 50, room?: string, game?: number) {
    return this.db
      .prepare(
        `SELECT room,game,ended,human,orc,moves,replay FROM battles b WHERE public=1 AND (? IS NULL OR (room=? AND game=?))
          AND EXISTS(SELECT 1 FROM battle_positions WHERE room=b.room AND game=b.game) ORDER BY ended DESC LIMIT ?`,
      )
      .all(room ?? null, room ?? null, game ?? null, limit)
      .map((row) => {
        const replay = JSON.parse(row.replay as string) as Replay
        return { ...row, replay } as unknown as PublicBattle
      })
  }
  history(agent: string, offset = 0, limit = 20) {
    return this.battles({ agent }, offset, limit)
  }
  historyTotal(agent: string) {
    return this.battleTotal({ agent })
  }
  playerHistoryTotal(session: string) {
    const owner = this.owner(session)
    if (!owner) invalid()
    return this.battleTotal({ owner })
  }
  private battleTotal(scope: { agent: string } | { owner: string }) {
    const individual = 'agent' in scope
    const row = this.db
      .prepare(
        `SELECT count(*) AS total FROM results r JOIN agents a ON a.id=r.agent WHERE a.removed=0 AND ${individual ? 'r.agent=?' : 'a.owner=?'}`,
      )
      .get(individual ? scope.agent : scope.owner)
    return Number(row?.total ?? 0)
  }
  playerHistory(session: string, offset: number, limit: number) {
    const owner = this.owner(session)
    if (!owner) invalid()
    return this.battles({ owner }, offset, limit)
  }
  private battles(scope: { agent: string } | { owner: string }, offset: number, limit: number) {
    const individual = 'agent' in scope
    return this.db
      .prepare(
        `SELECT r.room,r.game,r.side,r.agent AS warriorId,r.outcome,b.ended,b.moves,p.snapshot IS NOT NULL AS hasBoard,
      CASE r.side WHEN 'human' THEN b.orc ELSE b.human END AS opponent,
      COALESCE(CASE r.side WHEN 'human' THEN b.human ELSE b.orc END,a.name) AS warrior
      FROM results r JOIN agents a ON a.id=r.agent LEFT JOIN battles b USING(room,game) LEFT JOIN battle_positions p USING(room,game)
      WHERE a.removed=0 AND ${individual ? 'r.agent=?' : 'a.owner=?'} ORDER BY r.rowid DESC LIMIT ? OFFSET ?`,
      )
      .all(individual ? scope.agent : scope.owner, limit, offset) as Battle[]
  }
  playerReplay(session: string, room: string, game: number) {
    const owner = this.owner(session)
    if (!owner) invalid()
    const row = this.db
      .prepare(
        'SELECT agent FROM results JOIN agents ON agents.id=results.agent WHERE removed=0 AND owner=? AND room=? AND game=?',
      )
      .get(owner, room, game)
    if (!row) invalid()
    return this.replay(row.agent as string, room, game)
  }
  memoryTotal(agent: string) {
    const row = this.db
      .prepare(`SELECT count(*) AS total FROM lessons WHERE agent=? AND trim(note)<>''`)
      .get(agent)
    return Number(row?.total ?? 0)
  }
  memory(agent: string, offset = 0, limit = 20) {
    return this.db
      .prepare(
        `SELECT room,game,note FROM lessons WHERE agent=? AND trim(note)<>'' ORDER BY rowid DESC LIMIT ? OFFSET ?`,
      )
      .all(agent, limit, offset) as Lesson[]
  }
  replay(agent: string, room: string, game: number) {
    const row = this.db
      .prepare('SELECT replay FROM results JOIN battles USING(room,game) WHERE agent=? AND room=? AND game=?')
      .get(agent, room, game)
    if (!row) invalid()
    return JSON.parse(row.replay as string) as Replay
  }
  writeNote(agent: string, room: string, game: number, note: string, previous: string) {
    return this.transaction(() => this.putNote(agent, room, game, note, previous))
  }
  // A warrior keeps its memory short: a new lesson may absorb older ones, and an exact repeat is not saved.
  reviewNote(agent: string, room: string, game: number, note: string, replaces: { room: string; game: number }[] = []) {
    const plain = (text: string) => text.toLowerCase().replace(/\s+/g, ' ').trim()
    return this.transaction(() => {
      const absorbed = replaces.filter((old) => old.room !== room || old.game !== game)
      const lessons = this.db.prepare('SELECT room,game,note FROM lessons WHERE agent=?').all(agent) as Lesson[]
      const repeat = lessons.find(
        (old) => plain(old.note) === plain(note) && !absorbed.some((gone) => gone.room === old.room && gone.game === old.game),
      )
      if (repeat) return { saved: false, duplicate: { room: repeat.room, game: repeat.game } }
      if (!this.putNote(agent, room, game, note, '')) return { saved: false }
      const drop = this.db.prepare('DELETE FROM lessons WHERE agent=? AND room=? AND game=?')
      let merged = 0
      for (const old of absorbed) merged += Number(drop.run(agent, old.room, old.game).changes)
      return { saved: true, merged }
    })
  }
  private putNote(agent: string, room: string, game: number, note: string, previous: string) {
    if (note.length > 2000 || secretPattern.test(note)) invalid()
    if (
      !this.db
        .prepare(
          'SELECT 1 FROM results JOIN agents ON agents.id=results.agent WHERE agent=? AND room=? AND game=? AND removed=0',
        )
        .get(agent, room, game)
    )
      invalid()
    const existing = this.db
      .prepare('SELECT note FROM lessons WHERE agent=? AND room=? AND game=?')
      .get(agent, room, game)
    if ((existing?.note ?? '') !== previous) return false
    if (note.trim())
      this.db
        .prepare(
          'INSERT INTO lessons VALUES(?,?,?,?) ON CONFLICT(room,game,agent) DO UPDATE SET note=excluded.note',
        )
        .run(room, game, agent, note.trim())
    else this.db.prepare('DELETE FROM lessons WHERE room=? AND game=? AND agent=?').run(room, game, agent)
    return true
  }
}
// Local accounts live in .waroflight. Older checkouts kept them in .lux, named after the old title of the game.
function localData() {
  const dir = join(process.cwd(), '.waroflight'),
    old = join(process.cwd(), '.lux')
  if (!existsSync(dir) && existsSync(old)) renameSync(old, dir)
  return dir
}
// The server keeps the player database and other lasting files here.
export function dataDir() {
  const dir = process.env.LUX_DATA_DIR || localData()
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  return dir
}
let storage: Accounts | undefined
export function accounts() {
  if (!storage) {
    const dir = dataDir()
    storage = new Accounts(join(dir, '.env.profiles.sqlite'))
  }
  return storage
}
