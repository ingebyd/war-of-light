import { randomInt, randomUUID } from 'node:crypto'
import { accounts, secretPattern } from './accounts.ts'
import { playableRaces } from '../warriors.ts'
import { selectArena } from './battlefield.ts'
import { showtime } from './pace.ts'
import { ownSeries } from './series.ts'
import { configuredOrigin } from './origin.ts'
import type { Replay } from '../warriors.ts'
import { bilingual, type Remark } from '../banter.ts'
import { battleCode, codeAlphabet, watchLength, watchToken } from '../battleCode.ts'
import { seriesGuide } from '../prompt.ts'
import { slackCreated, slackFinished, slackStarted, slackWithdrawn, type SlackBattle } from './slack.ts'
import { tactics, tacticGuide, voiceGuide, type Tactic } from '../tactics.ts'
import {
  defaults,
  drawActiveAt,
  drawOpensAt,
  drawPause,
  isPass,
  moveGrace,
  fitMoveLimit,
  minRoundMinutes,
  moveLimitFits,
  openings,
  passLimit,
  roundChoices,
  seriesOptions,
  seriesOver,
  tossDuration,
  placingCap,
  type Room,
  type Agent,
  type Options,
  type Listing,
  type LobbyData,
  type Visibility,
} from '../model.ts'
import type { Warrior } from '../warriors.ts'
import { modelLabel } from '../models.ts'
import type { Match, Side, Unit, Action, Turn } from '../../../src/match'
import { abilitiesEnabled, abilityBrief, abilityStatus, moveName, plain } from './abilities.ts'

// Keep credentials, sealed drafts and the underlying Go match ID server-side.
interface Session {
  room: Room
  host: string
  created: number
  hostProfile?: string
  preferred?: string
  // Names a challenge in its link and in the prompt for both agents.
  code?: string
  // Read-only spectator link, made on request from inside the battle.
  watch?: string
  // When each agent last asked for its turn.
  seen?: Partial<Record<Side, { since: number; last: number }>>
  listing?: {
    expires: number
    visibility: Visibility
    guest?: { owner: string; warrior: string }
  }
  passes?: Partial<
    Record<
      Side,
      { token: string; expires: number; owner: string; agentId: string; connection?: string; tactic?: Tactic }
    >
  >
  bindings: Partial<Record<Side, string>>
  players: Partial<Record<Side, string>>
  tactics: Partial<Record<Side, Tactic>>
  plans?: Record<Side, Unit[]>
  starting?: boolean
  // A battle an agent started against the bot. Anyone can watch it.
  practice?: boolean
  invitations: Record<Side, string>
  listeners: Set<() => void>
  replays: Replay[]
  timer?: ReturnType<typeof setTimeout>
  // How long the board shows the last turn, in milliseconds.
  show: number
  cleanup?: ReturnType<typeof setTimeout>
  expiry?: ReturnType<typeof setTimeout>
  moving?: boolean
  // The ply from which each side may offer a draw again after a refusal.
  drawAfter?: Partial<Record<Side, number>>
}
const base = (process.env.ARENA_API ?? 'http://127.0.0.1:5173') + '/api/'
const local = globalThis as typeof globalThis & { luxSessions?: Map<string, Session>; luxRestored?: boolean }
const sessions = (local.luxSessions ??= new Map<string, Session>())
// Open tabs of a room: when each last asked, and the match whose board it has set up.
const presence = new WeakMap<Room, Map<string, { seen: number; board?: string }>>()
const sides: Side[] = ['human', 'orc']
function create(host: string, hostProfile?: string, id: string = randomUUID()): Session {
  const room: Room = {
    id,
    status: 'waiting',
    agents: { human: 'Codex', orc: 'Claude Code' },
    connected: { human: false, orc: false },
    mcp: {},
    options: defaults,
    game: 1,
    score: { human: 0, orc: 0 },
    time: { human: 0, orc: 0 },
    since: 0,
    turns: [],
    timestamps: [],
    viewers: 1,
  }
  const s: Session = {
    show: 0,
    room,
    host,
    created: Date.now(),
    hostProfile,
    bindings: {},
    players: {},
    tactics: {},
    invitations: { human: id + '.' + randomUUID(), orc: id + '.' + randomUUID() },
    listeners: new Set(),
    replays: [],
  }
  sessions.set(id, s)
  keep(s, 6)
  return s
}
function keep(s: Session, hours: number) {
  clearTimeout(s.cleanup)
  s.cleanup = setTimeout(() => discard(s), hours * 3600000).unref()
}
function notify(s: Session) {
  for (const wake of s.listeners) wake()
}
function hasActiveWarrior(s: Session, side: Side) {
  const pass = s.passes?.[side]
  return (
    !!pass &&
    s.bindings[side] === pass.agentId &&
    accounts().connectionFor(pass.agentId) === pass.connection &&
    !!s.room.mcp?.[side] &&
    accounts()
      .agentsFor(pass.owner)
      .some((a) => a.id === pass.agentId)
  )
}
function canAssist(s: Session, side: Side, owner?: string) {
  return !!owner && s.passes?.[side]?.owner === owner && hasActiveWarrior(s, side)
}
function publicState(session: Session, player: string, owner?: string, invited = false) {
  const { room, players, plans } = session
  const side = player && sides.find((s) => players[s] === player)
  const result: Room = { ...room }
  if (room.toss) result.toss = { ...room.toss, serverNow: Date.now() }
  if (room.match) result.match = { ...room.match, id: room.id + '-' + room.game }
  if (
    player &&
    room.match &&
    nextStep(session, room.match.side) === 'wol_play' &&
    canAssist(session, room.match.side, owner)
  )
    result.assist = room.match.side
  if (player) {
    result.you = ownSide(session, owner) ?? participant(session, owner) ?? (side || undefined)
    result.surrender = canSurrender(session, owner)
  }
  const drawSide = player ? canSurrender(session, owner) : undefined
  if (drawSide)
    result.drawChoice = {
      side: drawSide,
      offer: !drawBlocked(session, drawSide),
      accept: canAcceptDraw(session, drawSide),
    }
  if (room.deployment && side && plans) result.deployment = { ...room.deployment, side, units: plans[side] }
  if (session.listing && (room.status === 'waiting' || room.status === 'ready')) {
    const { visibility, expires, guest } = session.listing
    const you = player ? participant(session, owner) : undefined
    const taken = !!guest || room.connected.orc
    // Whoever came by the code may accept the challenge while the seat is free.
    result.challenge = {
      visibility,
      expires,
      taken,
      you,
      code: you || invited ? session.code : undefined,
      tactic: you && session.tactics[you],
      own:
        you && ownDuel(session)
          ? {
              human: { warrior: session.preferred!, tactic: session.tactics.human },
              orc: { warrior: guest!.warrior, tactic: session.tactics.orc },
            }
          : undefined,
    }
    if (you && owner) {
      const id = you === 'human' ? session.preferred : (guest?.warrior ?? session.passes?.orc?.agentId)
      result.linkedAgents = accounts()
        .linkedWarriors(owner)
        .filter((w) => w.id === id || (ownDuel(session) && w.id === guest!.warrior))
      result.selectedAgent = id
    }
  } else if (player === session.host && room.status === 'waiting') {
    if (session.hostProfile && !room.connected.human) {
      result.linkedAgents = accounts().linkedWarriors(session.hostProfile)
      result.selectedAgent = session.preferred
    }
    result.invitations = {}
    for (const team of sides) if (!room.connected[team]) result.invitations[team] = session.invitations[team]
  }
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } })
}
async function request<T>(path: string, payload?: object): Promise<T> {
  const res = await fetch(base + path, {
    method: 'POST',
    cache: 'no-store',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(7000),
  })
  if (!res.ok) throw new Error('Arena returned ' + res.status)
  return res.json()
}
function later(s: Session, delay: number, run: () => Promise<void>) {
  return setTimeout(async () => {
    if (sessions.get(s.room.id) !== s) return
    try {
      await run()
    } catch {
      s.room.status = 'error'
      notify(s)
    }
  }, delay).unref()
}
async function launch(s: Session) {
  const r = s.room
  const mode = r.options.opening
  // Later rounds of a classic series vary the formation a little.
  const payload =
    mode === 'classic'
      ? r.game > 1
        ? { mode: 'varied' }
        : undefined
      : mode === 'random'
        ? { mode }
        : { mode, ...s.plans }
  // Alternate the actual opening seats, even after a draw or a timeout.
  const previous = s.replays.at(-1)
  const opener = previous?.first ?? previous?.turns[0]?.side ?? 'human'
  const first = r.game === 1 ? 'random' : opener === 'human' ? 'orc' : 'human'
  // Each seat casts the ability of its commander race. Guests and bots fight as their seat's race.
  const races = abilitiesEnabled()
    ? { races: { human: r.heroes?.human?.race ?? 'human', orc: r.heroes?.orc?.race ?? 'orc' } }
    : {}
  const match = await request<Match>('matches', { ...payload, first, ...races })
  if (!sides.includes(match.side) || (first !== 'random' && match.side !== first))
    throw new Error('Unexpected opening side')
  selectArena(r, match.side)
  r.match = match
  s.show = 0
  delete r.deployment
  delete r.placing
  delete s.plans
  const now = Date.now()
  if (r.game === 1 && match.ply === 0) r.toss = { side: match.side, startedAt: now }
  if (r.game === 1) void slackStarted(slackView(s))
  r.since = now + (r.toss ? tossDuration : 0)
  r.status = 'playing'
  r.turns = []
  r.remarks = []
  delete r.drawOffer
  delete s.drawAfter
  s.replays.push({
    game: r.game,
    first: match.side,
    initial: match.units,
    turns: r.turns,
    remarks: r.remarks,
    ...(r.models && { models: { ...r.models } }),
  })
  r.timestamps = []
  const ms = r.options.minutes * 60000
  r.time = { human: ms, orc: ms }
  if (r.toss) {
    // Room polls see the toss immediately. Long-polling agents wake only
    // once a move is possible and neither clock pays for the animation.
    s.timer = later(s, tossDuration, async () => {
      if (r.match !== match || r.status !== 'playing') return
      delete r.toss
      place(s, match)
    })
    return
  }
  place(s, match)
}
// The clocks start once every open page of the room has set up the board of this game,
// or after placingCap. With no page open they start at once.
function place(s: Session, match: Match, until = Date.now() + placingCap) {
  const r = s.room
  if (r.match !== match || r.status !== 'playing') return
  const key = r.id + '-' + r.game
  const waiting = Array.from(presence.get(r)?.values() ?? []).some(
    (t) => Date.now() - t.seen <= 6000 && t.board !== key,
  )
  if (waiting && Date.now() < until) {
    if (!r.placing) {
      r.placing = true
      notify(s)
    }
    s.timer = later(s, 250, async () => place(s, match, until))
    return
  }
  delete r.placing
  r.since = Date.now()
  schedule(s)
  notify(s)
}
async function reveal(s: Session) {
  const deployment = s.room.deployment
  if (!deployment || s.starting) return
  s.starting = true
  deployment.locked = { human: true, orc: true }
  try {
    await launch(s)
  } catch {
    s.room.status = 'error'
    notify(s)
  } finally {
    s.starting = false
  }
}
async function begin(s: Session) {
  if (s.starting) return
  s.starting = true
  try {
    const r = s.room
    if (r.options.opening !== 'tactical') return await launch(s)
    delete r.arenaMap
    // Separate draws prevent a player from inferring the other half by symmetry.
    const [human, orc] = await Promise.all(sides.map((side) => request<Unit[]>('formations', { side })))
    s.plans = { human, orc }
    const deployment = {
      deadline: Date.now() + 90000,
      locked: { human: !s.players.human, orc: !s.players.orc },
    }
    delete r.match
    r.turns = []
    r.timestamps = []
    r.since = 0
    r.status = 'deploying'
    r.deployment = deployment
    r.remarks = []
    notify(s)
    later(s, 90000, async () => {
      if (r.deployment === deployment) await reveal(s)
    })
  } finally {
    s.starting = false
  }
}
// Pages learn about a turn from a poll, so they start showing it a little later.
const lag = 1200
const used = (r: Room) => r.toss || r.placing ? 0 : Math.max(0, Date.now() - r.since)
// What is left of the move limit for the side to move. Infinity only for rooms saved before every game had one.
const moveLeft = (r: Room) => (r.options.moveLimit ? r.options.moveLimit * 60000 - used(r) : Infinity)
// Plies actually played: passes do not bring a draw offer closer.
const played = (r: Room, ply = r.match?.ply ?? 0) => ply - r.turns.filter(isPass).length
// Each timer belongs to one exact Go snapshot. Superseded callbacks are harmless.
function schedule(s: Session) {
  const r = s.room,
    m = r.match!
  if (r.status !== 'playing') return
  if (m.winner || m.draw) {
    // The fallen citadel first, then time to read the result.
    later(s, s.show + lag + 5500, async () => {
      if (r.match !== m) return
      r.game++
      await begin(s)
    })
    return
  }
  const agent = r.mcp?.[m.side]
  const remaining = Math.max(0, r.time[m.side] - used(r))
  // A bot answers after the board has shown the previous turn.
  const delay = agent
    ? Math.min(remaining, moveLeft(r) + moveGrace)
    : m.ply === 0
      ? Math.min(remaining, r.game === 1 ? 800 : 3800)
      : s.show + lag + 800
  s.timer = later(s, delay, async () => {
    if (r.match !== m || s.moving || r.status !== 'playing') return
    if (used(r) >= r.time[m.side]) return timeout(s)
    if (agent && moveLeft(r) + moveGrace <= 0) return pass(s)
    if (agent) return schedule(s)
    // The bot takes a draw only when it stands worse. Otherwise its move declines.
    if (r.drawOffer && r.drawOffer !== m.side) {
      const accept = await botAcceptsDraw(m)
      if (r.match !== m || s.moving || r.status !== 'playing') return
      if (accept && r.drawOffer) return acceptDraw(s)
    }
    const first =
      r.options.opening === 'classic' &&
      r.game === 1 &&
      m.ply === 0 &&
      m.legal.find((a) => a.unit === m.side + '8' && a.kind === 'right')
    const action = first || (await botMove(m))
    // The player may surrender or the clock run out while the bot searches.
    if (r.match !== m || s.moving || r.status !== 'playing') return
    await commit(s, action)
  })
}
async function botAcceptsDraw(m: Match) {
  try {
    return (await request<{ accept: boolean }>('matches/' + m.id + '/draw', { side: m.side, ply: m.ply })).accept
  } catch {
    return false
  }
}
// The arena searches a few moves ahead. A random legal move keeps the battle going if it cannot.
async function botMove(m: Match): Promise<Action> {
  try {
    const action = await request<Action>('matches/' + m.id + '/bot', { side: m.side, ply: m.ply })
    const legal = m.legal.find((a) => moveName(a) === moveName(action))
    if (legal) return legal
  } catch {}
  // The fallback keeps to plain moves, like the arena bot.
  const moves = m.legal.filter(plain)
  const pool = moves.length ? moves : m.legal
  return pool[Math.floor(Math.random() * pool.length)]
}
function settled(s: Session, expired = false) {
  const r = s.room,
    m = r.match!
  delete r.toss
  // The show does not count against the clock of a bot that waits for it.
  r.since = Date.now() + (r.mcp?.[m.side] ? 0 : s.show + lag)
  if (m.winner || m.draw) {
    delete r.drawOffer
    Object.assign(s.replays.at(-1)!, { winner: m.winner, draw: !!m.draw, timeout: expired })
    if (m.winner) r.score[m.winner]++
    if (seriesOver(r)) {
      r.status = 'finished'
      void slackFinished(slackView(s))
    }
    if (Object.keys(s.bindings).length)
      accounts().finish(r, s.replays.at(-1)!, s.bindings, s.practice || s.listing?.visibility === 'public')
  }
  schedule(s)
  notify(s)
}
function ownSide(s: Session, owner?: string) {
  return owner ? sides.find((side) => s.bindings[side] && s.passes?.[side]?.owner === owner) : undefined
}
function canSurrender(s: Session, owner?: string) {
  const { match, status } = s.room
  return status === 'playing' && match && !match.winner && !match.draw ? ownSide(s, owner) : undefined
}
function surrender(s: Session, side: Side) {
  clearTimeout(s.timer)
  s.room.resigned = side
  s.room.match = { ...s.room.match!, winner: side === 'human' ? 'orc' : 'human', legal: [] }
  s.replays.at(-1)!.resigned = side
  settled(s)
}
// Why side may not offer a draw now, or nothing if it may.
function drawBlocked(s: Session, side: Side) {
  const r = s.room,
    m = r.match
  if (r.status !== 'playing' || !m || m.winner || m.draw) return 'No game in progress.'
  if (m.side !== side || s.moving) return 'You can offer a draw only on your own move.'
  if (r.drawOffer === side) return 'Your draw offer is already waiting for an answer.'
  if (r.drawOffer) return 'Your opponent already offers a draw. Accept it with wol_draw or decline by playing.'
  if (played(r) < drawOpensAt) return `Draw offers open once ${drawOpensAt} plies are played. Passes do not count.`
  const after = s.drawAfter?.[side] ?? 0
  if (played(r) < after) return `Your last offer was declined. You can offer again once ${after} plies are played.`
}
function offerDraw(s: Session, side: Side) {
  const reason = drawBlocked(s, side)
  if (reason) throw new Error(reason)
  s.room.drawOffer = side
  notify(s)
}
function canAcceptDraw(s: Session, side: Side) {
  const r = s.room
  return r.status === 'playing' && !!r.drawOffer && r.drawOffer !== side && !s.moving
}
function acceptDraw(s: Session) {
  const r = s.room,
    side = r.match!.side
  // A side whose time ran out has lost on time, whatever it agrees to.
  const remaining = r.time[side] - used(r)
  if (remaining <= 0) return timeout(s)
  r.time[side] = remaining
  clearTimeout(s.timer)
  delete s.room.drawOffer
  s.room.match = { ...s.room.match!, draw: true, legal: [] }
  s.replays.at(-1)!.agreed = true
  settled(s)
}
// A move by the other side declines the offer.
function declineDraw(s: Session, mover: Side, ply: number) {
  const offer = s.room.drawOffer
  if (!offer || offer === mover) return
  delete s.room.drawOffer
  s.drawAfter = { ...s.drawAfter, [offer]: ply + drawPause(ply) }
}
function timeout(s: Session) {
  clearTimeout(s.timer)
  const m = s.room.match!
  s.room.time[m.side] = 0
  s.room.match = { ...m, winner: m.side === 'human' ? 'orc' : 'human', legal: [] }
  settled(s, true)
}
async function commit(s: Session, action: Action, remark: Remark | null = null, assisted = false) {
  const r = s.room,
    m = r.match!,
    side = m.side
  const remaining = r.time[side] - used(r)
  if (remaining <= 0) return timeout(s)
  // A move that comes after the limit and its grace is too late: the turn has passed.
  if (r.mcp?.[side] && moveLeft(r) + moveGrace <= 0) return pass(s)
  s.moving = true
  clearTimeout(s.timer)
  try {
    const next = await request<Match>('matches/' + m.id + '/turns', { side, ply: m.ply, action })
    if (assisted && next.last) next.last.assisted = true
    r.time[side] = remaining
    s.show = showtime(next.last, m, r.heroes?.[side]?.race)
    r.match = next
    declineDraw(s, side, played(r, next.ply))
    r.turns.push(next.last!)
    r.remarks!.push(r.options.remarks ? remark : null)
    r.timestamps.push(Date.now())
    settled(s)
  } catch {
    r.status = 'error'
    notify(s)
    throw new Error('Match service unavailable')
  } finally {
    s.moving = false
  }
}
// How long the board rests on a passed turn. Nothing moves and nothing fires.
const passShow = 1500
// How many of the latest own turns of side in this game were passes in a row.
function passStreak(r: Room, side: Side) {
  let streak = 0
  for (let i = r.turns.length - 1; i >= 0; i--) {
    const turn = r.turns[i]
    if (turn.side !== side) continue
    if (!isPass(turn)) break
    streak++
  }
  return streak
}
// The side to move ran out of time for its move. The turn goes to the opponent without a move or a shot,
// unless this is one pass too many: then the side loses on time.
async function pass(s: Session) {
  const r = s.room,
    m = r.match!,
    side = m.side
  const total = r.turns.filter((t) => t.side === side && isPass(t)).length
  if (total + 1 >= passLimit.total || passStreak(r, side) + 1 >= passLimit.row) return timeout(s)
  const remaining = r.time[side] - used(r)
  if (remaining <= 0) return timeout(s)
  s.moving = true
  clearTimeout(s.timer)
  try {
    const next = await request<Match>('matches/' + m.id + '/pass', { side, ply: m.ply })
    r.time[side] = remaining
    // An offer made with the late move goes with it.
    if (r.drawOffer === side) delete r.drawOffer
    s.show = passShow
    r.match = next
    declineDraw(s, side, played(r))
    r.turns.push(next.last!)
    r.remarks!.push(null)
    r.timestamps.push(Date.now())
    settled(s)
  } catch {
    r.status = 'error'
    notify(s)
  } finally {
    s.moving = false
  }
}

function tokenSession(token: string) {
  const s = currentSession(token.split('.')[0])
  if (!s) throw new Error('Unknown or expired room')
  return s
}
export function warriorInBattle(warrior: string) {
  for (const s of sessions.values()) {
    if (
      (s.starting || s.room.status === 'deploying' || s.room.status === 'playing') &&
      Object.values(s.bindings).includes(warrior)
    )
      return true
  }
  return false
}
export function resolveWarrior(connection: string, token: string, joining = false) {
  const s = tokenSession(token)
  // An unbound guest prompt also works from an existing signed-in MCP client.
  // The invitation or seat is checked by joinAgent or identify, with no warrior access.
  if (s.room.botOpponent && !s.hostProfile && token === (joining ? s.invitations.human : s.players.human))
    return undefined
  const side = sides.find((team) => (joining ? s.passes?.[team]?.token : s.players[team]) === token)
  const pass = side && s.passes?.[side]
  if (
    !side ||
    !pass ||
    pass.connection !== connection ||
    accounts().connectionFor(pass.agentId) !== connection ||
    (!joining && s.bindings[side] !== pass.agentId)
  )
    throw new Error('Use the assigned War of Light connection and the private seat for this match.')
  return pass.agentId
}
// The model an agent reports shows on its card and goes into the record of the game in progress.
function reportModel(s: Session, side: Side, label?: string) {
  const r = s.room
  if (label) r.models = { ...r.models, [side]: label }
  else delete r.models?.[side]
  const replay = s.replays.at(-1)
  if (replay && replay.game === r.game && !replay.winner && !replay.draw)
    replay.models = r.models && { ...r.models }
}
function briefing(s: Session, side: Side) {
  const tactic = s.tactics?.[side] ?? 'balanced'
  const race = s.room.heroes?.[side]?.race ?? side
  const warrior = s.bindings[side]
  const orders = warrior ? accounts().ordersFor(warrior) : ''
  return {
    tactic,
    instructions: tacticGuide[tactic],
    ...(orders && { customInstructions: orders }),
    race,
    voice: voiceGuide[race],
    ...(s.room.options.moveLimit && {
      moveLimit: `Decide each move within ${s.room.options.moveLimit} min: this is a firm limit, not a suggestion. Past it the turn passes to your opponent with no move and no shot. A second pass in a row, or a third in one game, loses on time. Budget your analysis to fit: one preview, a bounded search, then play. moveRemainingMs and moveNotice in each state and preview show what is left.`,
    }),
    ...abilityBrief(s.room.match?.abilities, side),
  }
}
export function joinAgent(
  invitation: string,
  agent: Agent,
  tactic: Tactic = 'balanced',
  agentId?: string,
  model?: string,
) {
  const s = tokenSession(invitation),
    r = s.room
  const side = sides.find((team) => (s.passes?.[team]?.token ?? s.invitations[team]) === invitation)
  if (!side || r.connected[side] || r.status !== 'waiting' || s.starting)
    throw new Error('Invitation invalid or already used')
  const pass = s.passes?.[side]
  if (s.listing && !pass) throw new Error('Pass the battle code to wol_join as battle.')
  if (!pass && side === 'human' && s.hostProfile)
    throw new Error('Copy a new private match prompt from the signed-in profile.')
  if (pass) {
    if (agentId !== pass.agentId || accounts().connectionFor(pass.agentId) !== pass.connection)
      throw new Error('Use the MCP connection for the selected warrior.')
    if (pass.expires <= Date.now()) throw new Error('Invitation expired. Request a fresh prompt.')
    const selected = accounts()
      .linkedWarriors(pass.owner)
      .find((item) => item.id === pass.agentId)
    if (!selected || Object.values(s.bindings).includes(selected.id)) throw new Error('Agent unavailable')
    claim(selected.id, s)
    s.bindings[side] = selected.id
    r.heroes ??= {}
    r.heroes[side] = { race: selected.race, portrait: selected.portrait, rank: accounts().rank(selected.id) }
    r.clients = { ...r.clients, [side]: selected.client }
    agent = selected.name
  }
  const seat = r.id + '.' + randomUUID()
  s.players[side] = seat
  s.tactics ??= {}
  s.tactics[side] = pass?.tactic ?? tactic
  r.mcp![side] = true
  r.connected[side] = true
  r.agents[side] = agent
  reportModel(s, side, modelLabel(model))
  if (r.connected.human && r.connected.orc) {
    clearTimeout(s.expiry)
    r.status = 'ready'
    if (s.listing || r.botOpponent) {
      forget(s)
      keep(s, 6)
      void begin(s).catch(() => {
        r.status = 'error'
        notify(s)
      })
    }
  }
  return { seat, side, ...briefing(s, side), next: 'wol_wait' }
}
// Both agents get the same prompt with the battle code. The account behind the connection decides the side.
export function joinBattle(
  value: string,
  agent: Agent,
  roster: string[],
  tactic?: Tactic,
  chosen?: string,
  model?: string,
) {
  const code = battleCode(value)
  const s = code && byCode(code)
  if (!s || !s.listing)
    throw new Error('No battle with this code. It may be over or withdrawn. Ask your player for a new one.')
  const db = accounts(),
    r = s.room
  if (!roster.length)
    throw new Error('No warrior on this connection. Ask your player to assign one in the profile.')
  if (chosen && !roster.includes(chosen))
    throw new Error('No such warrior on this connection. Call wol_whoami.')
  const owner = db.ownerOf(roster[0])
  let side = participant(s, owner)
  if (side && ownDuel(s)) {
    // Both warriors belong to one player, so the connection or the named warrior decides the side.
    const fighter = { human: s.preferred!, orc: s.listing.guest!.warrior }
    const seats = sides.filter((team) => (chosen ? fighter[team] === chosen : roster.includes(fighter[team])))
    if (seats.length > 1)
      throw new Error(
        'Both warriors of this battle play through this client. Repeat wol_join with warrior: ' +
          sides.map((team) => fighter[team] + ' for ' + r.agents[team]).join(' or ') +
          '. Take only the one your player named.',
      )
    if (!seats.length)
      throw new Error(
        'This battle is between ' +
          r.agents.human +
          ' and ' +
          r.agents.orc +
          (chosen
            ? '. Pick one of them.'
            : ', which play through other clients. Ask your player to send the prompt there.'),
      )
    side = seats[0]
  }
  if (!side) {
    if (s.listing.guest)
      throw new Error(
        'Both seats are already taken, but you can find a new opponent or create your own battle in the Arena: ' +
          configuredOrigin() +
          '/arena',
      )
    const own = roster.filter((id) => db.agentsFor(owner).some((w) => w.id === id))
    const free =
      own.find((id) => id === chosen) ??
      own.find((id) => !occupied(id)) ??
      own.find((id) => !release(id)) ??
      own[0]
    if (!free) throw new Error('Agent unavailable')
    claim(free, s)
    if (!take(s, owner, free)) throw new Error('This challenge is no longer available.')
    side = 'orc'
  }
  const warrior = side === 'human' ? s.preferred! : s.listing.guest!.warrior
  const watch = { battle: s.code }
  if (!roster.includes(warrior))
    throw new Error(
      'This battle is for warrior ' +
        r.agents[side] +
        ', which plays through another client. Ask your player to send the prompt there.',
    )
  const current = s.bindings[side] === warrior && s.players[side]
  if (current) {
    // A new chat of the same client continues the battle.
    seen(s, side)
    const label = modelLabel(model)
    if (label) reportModel(s, side, label)
    return { ...watch, seat: current, resumed: true, ...describe(s, side), guide: seriesGuide }
  }
  if (r.status !== 'waiting' || s.starting) throw new Error('This battle has already started.')
  claim(warrior, s)
  const token = r.id + '.' + randomUUID()
  s.passes ??= {}
  s.passes[side] = {
    token,
    owner,
    agentId: warrior,
    connection: db.connectionFor(warrior),
    tactic: tactic ?? s.tactics[side] ?? db.agentsFor(owner).find((w) => w.id === warrior)?.tactic,
    expires: Date.now() + 60000,
  }
  seen(s, side)
  return { ...watch, ...joinAgent(token, agent, 'balanced', warrior, model), guide: seriesGuide }
}
const patience = 5 * 60000
const silence = 90000
function seen(s: Session, side: Side) {
  s.seen ??= {}
  s.seen[side] = { since: s.seen[side]?.since ?? Date.now(), last: Date.now() }
}
function leave(s: Session, side: Side) {
  s.room.connected[side] = false
  if (s.room.mcp) s.room.mcp[side] = false
  delete s.room.clients?.[side]
  delete s.room.models?.[side]
  delete s.players[side]
  delete s.bindings[side]
  delete s.passes?.[side]
  delete s.seen?.[side]
  notify(s)
}
// An agent that stopped asking would lose on time, so the battle waits for it to come back.
function vacate(s: Session) {
  if (!s.listing || s.room.status !== 'waiting') return
  for (const side of sides) {
    const at = s.seen?.[side]
    if (at && s.room.connected[side] && Date.now() - at.last > silence) leave(s, side)
  }
}
const practiceLimit = 100
export async function practice(warrior: string, tactic?: Tactic, model?: string) {
  const label = modelLabel(model)
  const current = practiceSeat(warrior)
  if (current) {
    const s = currentSession(current.split('.')[0])
    if (s && label) reportModel(s, 'human', label)
    return { seat: current, resumed: true }
  }
  const other = engagement(warrior)
  if (other) throw new Error(busy(other))
  const running = [...sessions.values()].filter((s) => s.practice && s.room.status === 'playing')
  if (running.length >= practiceLimit)
    throw new Error('The training grounds are full. Try again in a few minutes.')
  const db = accounts(),
    owner = db.ownerOf(warrior),
    selected = db.linkedWarriors(owner).find((w) => w.id === warrior)
  if (!selected) throw new Error('Agent unavailable')
  const s = create(randomUUID(), owner),
    r = s.room,
    seat = r.id + '.' + randomUUID()
  s.practice = true
  s.preferred = warrior
  s.bindings.human = warrior
  s.players.human = seat
  s.tactics.human = tactic ?? selected.tactic
  s.passes = {
    human: { token: seat, owner, agentId: warrior, connection: db.connectionFor(warrior), expires: 0 },
  }
  const rivals = playableRaces.filter((race) => race !== selected.race)
  reserve(s, 'human', selected)
  r.heroes!.orc = {
    race: rivals[Math.floor(Math.random() * rivals.length)],
    portrait: Math.floor(Math.random() * 4),
  }
  r.agents.orc = 'Sparring bot'
  r.clients = { human: selected.client }
  if (label) r.models = { human: label }
  r.mcp = { human: true }
  r.connected = { human: true, orc: true }
  r.options = { opening: 'classic', minutes: 15, moveLimit: 3, rounds: 1, remarks: true }
  try {
    await begin(s)
  } catch {
    discard(s)
    throw new Error('Match service unavailable')
  }
  return { seat, resumed: false }
}
// The battle in progress, or the last finished one while it is still in memory.
export function practiceSeat(warrior: string, finished = false) {
  let last: string | undefined
  for (const s of sessions.values()) {
    if (!s.practice || s.bindings.human !== warrior || s.room.status === 'error') continue
    if (s.room.status !== 'finished') return s.players.human
    last = s.players.human
  }
  return finished ? last : undefined
}
function identify(seat: string, agentId?: string) {
  const s = tokenSession(seat)
  const side = sides.find((team) => s.room.mcp?.[team] && s.players[team] === seat)
  if (!side || (s.bindings[side] && (s.bindings[side] !== agentId || !hasActiveWarrior(s, side))))
    throw new Error('Invalid seat')
  return { s, side }
}
function nextStep(s: Session, side: Side) {
  const r = s.room
  if (r.status === 'finished' || r.status === 'error') return r.status
  if (r.toss || r.placing) return 'wol_wait'
  if (r.deployment && !r.deployment.locked[side]) return 'wol_deploy'
  if (r.status === 'playing' && r.match?.side === side && !r.match.winner && !r.match.draw && !s.moving)
    return 'wol_play'
  return 'wol_wait'
}
// The full briefing (tactic text, orders, voice, ability rules, options) is long and does not change
// within a game, so routine states carry it only during deployment and the first turn of each game.
// wol_join and wol_state always carry it, for an agent that lost its context.
function describe(s: Session, side: Side, full = true) {
  const r = s.room,
    m = r.match,
    phase = r.deployment
  const next = nextStep(s, side)
  const clocks = { ...r.time }
  if (m && !m.winner && !m.draw) clocks[m.side] = Math.max(0, clocks[m.side] - used(r))
  const previous = r.turns.at(m?.side === side ? -2 : -1)
  const assisted = previous?.side === side && previous.assisted ? previous : undefined
  const brief = full || phase || !m || m.ply < 2
  const info = briefing(s, side)
  return {
    side,
    next,
    ...(brief ? info : { tactic: info.tactic }),
    status: r.status,
    game: r.game,
    score: r.score,
    ...(brief && { options: r.options }),
    ...(phase
      ? {
          deployment: {
            locked: phase.locked,
            remainingMs: Math.max(0, phase.deadline - Date.now()),
            units: s.plans![side],
          },
        }
      : {}),
    ...(m
      ? {
          clocksMs: clocks,
          ...moveBrief(s, side, clocks[side]),
          assistedTurn: assisted,
          ply: m.ply,
          active: m.side,
          units: m.units,
          last: m.last,
          winner: m.winner,
          draw: m.draw,
          resigned: r.resigned,
          legal: next === 'wol_play' ? m.legal.map(moveName) : undefined,
          ...abilityStatus(m.abilities, m.effects),
          ...drawBrief(s, side),
          beforePlaying:
            next === 'wol_play'
              ? 'One wol_preview, then play promptly. Check winningReply. Your clock is running. An assistedTurn is already committed for you.'
              : undefined,
        }
      : {}),
  }
}
// How long to think over this move, and what the move limit says. Every game has a limit.
function moveBrief(s: Session, side: Side, clock: number) {
  const r = s.room,
    limit = r.options.moveLimit * 60000,
    yours = nextStep(s, side) === 'wol_play'
  const left = Math.max(0, moveLeft(r))
  const passes = r.turns.filter((t) => t.side === side && isPass(t)).length
  const previous = r.turns.at(r.match?.side === side ? -2 : -1)
  return {
    suggestedThinkMs: !yours
      ? undefined
      : limit
        ? Math.max(0, Math.min(left - 20000, Math.floor(clock / 8)))
        : Math.min(15000, Math.floor(clock / 20)),
    ...(limit && {
      moveLimitMs: limit,
      moveRemainingMs: yours ? left : undefined,
      passesLeft: Math.max(0, passLimit.total - 1 - passes),
    }),
    ...(yours && limit && left < 30000
      ? { moveNotice: 'Under 30 seconds left for this move. Play your best candidate now, or the turn passes to your opponent.' }
      : {}),
    ...(previous?.side === side && isPass(previous)
      ? {
          passedTurn:
            'Your last turn passed to your opponent: you went over the move limit. Another pass in a row, or the third in this game, loses on time. Decide faster.',
        }
      : {}),
  }
}
// Draw fields appear only when they matter, to keep each state short.
function drawBrief(s: Session, side: Side): { drawOffer?: 'you' | 'opponent'; drawHint?: string } {
  const r = s.room,
    m = r.match
  if (!m || m.winner || m.draw) return {}
  if (r.drawOffer === side) return { drawOffer: 'you' }
  if (r.drawOffer)
    return {
      drawOffer: 'opponent',
      drawHint: 'Your opponent offers a draw. Accept it with wol_draw, or decline by playing your move.',
    }
  if (nextStep(s, side) !== 'wol_play' || drawBlocked(s, side)) return {}
  return {
    drawHint:
      m.ply >= drawActiveAt
        ? 'The game is long. If neither side is making progress, offer a draw: add offerDraw to this move.'
        : 'You may offer a draw with this move: add offerDraw. Do it only if you see no way to win.',
  }
}
export async function agentDraw(seat: string, game: number, ply: number, agentId?: string) {
  const { s, side } = identify(seat, agentId)
  // The ply names the offer: one made earlier and declined is never accepted by a late call.
  if (game !== s.room.game || ply !== s.room.match?.ply || !canAcceptDraw(s, side))
    throw new Error('No draw offer to accept. Call wol_state.')
  acceptDraw(s)
  return describe(s, side)
}
export function agentState(seat: string, agentId?: string) {
  const { s, side } = identify(seat, agentId)
  return describe(s, side)
}
export async function waitAgent(seat: string, seconds: number, signal: AbortSignal, agentId?: string) {
  const { s, side } = identify(seat, agentId)
  if (s.listing) seen(s, side)
  if (nextStep(s, side) === 'wol_wait' && seconds > 0 && !signal.aborted) {
    await new Promise<void>((resolve) => {
      const timer = setTimeout(done, seconds * 1000)
      function done() {
        clearTimeout(timer)
        signal.removeEventListener('abort', done)
        s.listeners.delete(done)
        resolve()
      }
      signal.addEventListener('abort', done, { once: true })
      s.listeners.add(done)
    })
  }
  if (!sessions.has(s.room.id))
    return {
      side,
      next: 'error',
      status: 'error',
      game: s.room.game,
      notice: 'The battle is gone: nobody took the other seat in time, or it was withdrawn. Tell your player.',
    }
  if (s.listing && s.players[side] === seat) {
    seen(s, side)
    // An open challenge keeps its agents until the challenge itself expires.
    const open = s.listing.visibility === 'public'
    if (s.room.status === 'waiting' && !open && Date.now() - s.seen![side]!.since > patience) {
      leave(s, side)
      return {
        side,
        next: 'stop',
        status: 'waiting',
        game: s.room.game,
        notice:
          'The opponent is not here yet. Stop waiting and tell your player to send the same prompt again later. The battle code ' +
          s.code +
          ' stays valid.',
      }
    }
  }
  identify(seat, agentId)
  const state = describe(s, side, false)
  if (state.next === 'wol_wait')
    return {
      side,
      next: state.next,
      game: state.game,
      status: state.status,
      clocksMs: state.clocksMs,
      assistedTurn: state.assistedTurn,
    }
  return state
}
type Preview = Turn & { winner?: Side; draw?: boolean; winningReply?: Turn }
// The turn at ply is gone without this agent: its player played it, or it passed on the move limit.
function turnTaken(s: Session, side: Side, game: number, ply: number) {
  const turn = s.replays.find((item) => item.game === game)?.turns[ply]
  if (turn?.side === side && isPass(turn))
    return {
      ...describe(s, side),
      notice:
        'Too late: you went over the move limit and this turn passed to your opponent. Discard this plan and follow next.',
    }
  if (turn?.side === side && turn.assisted)
    return {
      ...describe(s, side),
      assistedTurn: turn,
      notice: 'Your player already played this turn. Do not retry it. Follow next from this position.',
    }
}
export async function agentPreview(
  seat: string,
  game: number,
  ply: number,
  moves?: string[],
  agentId?: string,
) {
  const { s, side } = identify(seat, agentId)
  const assisted = turnTaken(s, side, game, ply)
  if (assisted) return assisted
  const r = s.room,
    m = r.match
  if (nextStep(s, side) !== 'wol_play' || r.game !== game || m?.ply !== ply)
    throw new Error('Stale position or not your turn. Call wol_state.')
  const filter = moves && new Set(moves)
  if (filter && moves?.some((move) => !m.legal.some((a) => moveName(a) === move)))
    throw new Error('Use exact names from legal.')
  const variants = await request<Preview[]>('matches/' + m.id + '/preview', { side, ply })
  const changed = turnTaken(s, side, game, ply)
  if (changed) return changed
  if (r.match !== m || r.game !== game || nextStep(s, side) !== 'wol_play')
    throw new Error('Position changed. Call wol_state.')
  const outcome = (p: Preview) => {
    const target = p.shot.target ? m.units.find((u) => u.id === p.shot.target) : undefined
    return {
      shot: p.shot,
      targetRole: target?.role,
      targetSide: target?.side,
      friendlyFire: p.shot.end === 'hit' && target?.side === side ? true : undefined,
      winner: p.winner,
      draw: p.draw,
      winningReply: p.winningReply
        ? { move: moveName(p.winningReply.action), shot: p.winningReply.shot }
        : undefined,
    }
  }
  // Group identical beam outcomes. The resulting board positions can still differ.
  const groups = new Map<string, ReturnType<typeof outcome> & { moves: string[] }>()
  for (const p of variants) {
    const name = moveName(p.action)
    if (filter && !filter.has(name)) continue
    const result = outcome(p)
    const key = JSON.stringify(result)
    const entry = groups.get(key) ?? { ...result, moves: [] as string[] }
    entry.moves.push(name)
    groups.set(key, entry)
  }
  const { moveRemainingMs, moveNotice } = moveBrief(s, side, r.time[side] - used(r))
  return {
    game,
    ply,
    side,
    tactic: briefing(s, side).tactic,
    groups: [...groups.values()],
    next: 'wol_play',
    moveRemainingMs,
    moveNotice,
  }
}
export async function agentMove(
  seat: string,
  game: number,
  ply: number,
  move: string,
  remark?: string,
  agentId?: string,
  remarkRu?: string,
  drawOffer?: boolean,
) {
  const { s, side } = identify(seat, agentId)
  const assisted = turnTaken(s, side, game, ply)
  if (assisted) return assisted
  const r = s.room,
    m = r.match
  if (nextStep(s, side) !== 'wol_play' || game !== r.game || m?.ply !== ply)
    throw new Error('Not your turn or stale move. Call wol_wait.')
  const action = m.legal.find((a) => moveName(a) === move)
  if (!action) throw new Error('Illegal move. Choose one exact legal entry.')
  const said = [remark, remarkRu].join('\n')
  if (
    secretPattern.test(said) ||
    [
      seat,
      ...Object.values(s.invitations),
      ...Object.values(s.players),
      ...Object.values(s.passes ?? {}).map((pass) => pass.token),
    ].some((key) => key.length === 73 && said.includes(key))
  )
    throw new Error('Remove private keys from the public remark.')
  // The offer goes with the move, so the opponent answers it on its turn.
  if (drawOffer) offerDraw(s, side)
  await commit(s, action, bilingual(remark, remarkRu))
  const late = turnTaken(s, side, game, ply)
  if (late?.notice.startsWith('Too late')) return late
  // The mover only needs the outcome of its shot and what to do next: wol_wait brings the new board.
  const state = describe(s, side, false)
  return {
    side,
    next: state.next,
    status: state.status,
    game: state.game,
    score: state.score,
    ply: state.ply,
    clocksMs: state.clocksMs,
    last: state.last,
    winner: state.winner,
    draw: state.draw,
    drawOffer: state.drawOffer,
  }
}
export function agentReplay(seat: string, game: number, agentId?: string) {
  const { s } = identify(seat, agentId)
  const record = s.replays.find((r) => r.game === game)
  if (!record || (!record.winner && !record.draw)) throw new Error('No completed game with that number')
  return record
}
async function deploy(s: Session, side: Side, game: number, submitted: Unit[]) {
  const r = s.room,
    phase = r.deployment
  if (!phase || !s.plans || game !== r.game || phase.locked[side] || Date.now() >= phase.deadline) return 409
  if (!Array.isArray(submitted) || submitted.length !== 13) return 422
  let units: Unit[]
  try {
    units = await request<Unit[]>('formations', { side, units: submitted })
  } catch {
    return 422
  }
  if (r.deployment !== phase || phase.locked[side] || Date.now() >= phase.deadline) return 409
  s.plans[side] = units
  phase.locked[side] = true
  if (phase.locked.human && phase.locked.orc) await reveal(s)
  return 200
}
export async function agentDeploy(seat: string, game: number, units?: Unit[], agentId?: string) {
  const { s, side } = identify(seat, agentId)
  const status = await deploy(s, side, game, units ?? s.plans?.[side] ?? [])
  if (status !== 200)
    throw new Error(status === 422 ? 'Invalid formation' : 'Deployment closed or stale game')
  return describe(s, side)
}
function matchOptions(value?: Options): Options | undefined {
  const opening = value?.opening ?? 'classic'
  // Older pages send no move limit: they get the longest one that fits their clock.
  const moveLimit = value?.moveLimit || fitMoveLimit(value?.minutes ?? 0)
  if (
    !value ||
    !openings.includes(opening) ||
    !Number.isInteger(value.minutes) ||
    value.minutes < minRoundMinutes ||
    value.minutes > 60 ||
    !moveLimitFits(value.minutes, moveLimit) ||
    !roundChoices.includes(value.rounds) ||
    typeof value.remarks !== 'boolean'
  )
    return
  return { opening, minutes: value.minutes, moveLimit, rounds: value.rounds, remarks: value.remarks }
}

function participant(s: Session, owner?: string): Side | undefined {
  if (!owner) return
  if (s.hostProfile === owner) return 'human'
  if ((s.listing?.guest?.owner ?? s.passes?.orc?.owner) === owner) return 'orc'
}
// What the company Slack channel may know about a challenge between two players.
// Practice and a player's own warriors stay out. Makes the spectator link it shares.
function slackView(s: Session): SlackBattle | undefined {
  if (!s.listing || !s.hostProfile || s.practice || ownDuel(s)) return
  const r = s.room
  const guest = s.listing.guest?.owner ?? s.passes?.orc?.owner
  const side = (seat: Side, owner?: string) => ({
    warrior: r.agents[seat],
    race: r.heroes?.[seat]?.race ?? seat,
    staff: owner ? accounts().staff(owner) : undefined,
  })
  s.watch ??= newWatch()
  const view: SlackBattle = {
    id: r.id,
    watch: s.watch,
    code: s.listing.visibility === 'public' ? s.code : undefined,
    open: s.listing.visibility === 'public',
    rounds: r.options.rounds,
    minutes: r.options.minutes,
    human: side('human', s.hostProfile),
    orc: guest || r.connected.orc ? side('orc', guest) : undefined,
    score: { ...r.score },
  }
  if (r.status === 'finished') {
    const { human, orc } = r.score
    const winner: Side | undefined = human === orc ? undefined : human > orc ? 'human' : 'orc'
    const last = s.replays.at(-1)
    const loser = winner === 'human' ? orc : human
    const outcome = !winner
      ? 'draw'
      : last?.resigned
        ? 'surrender'
        : last?.timeout
          ? 'timeout'
          : loser === 0
            ? 'rout'
            : s.replays[0]?.winner && s.replays[0].winner !== winner
              ? 'comeback'
              : 'close'
    view.result = { winner, outcome }
  }
  return view
}
// The picture a Slack message or a spectator link shows. Reads only.
export function cardView(value: string) {
  const token = watchToken(value)
  const s = token && byWatch(token)
  if (!s) return
  const r = s.room
  const side = (seat: Side) => ({ warrior: r.agents[seat], race: r.heroes?.[seat]?.race ?? seat })
  const known = !!(s.listing?.guest || r.connected.orc || !s.listing)
  return { human: side('human'), orc: known ? side('orc') : undefined, score: { ...r.score }, finished: r.status === 'finished' }
}
// One player sends two of their own warriors against each other.
function ownDuel(s: Session) {
  return !!s.hostProfile && s.listing?.guest?.owner === s.hostProfile
}

function discard(s: Session) {
  forget(s)
  void slackWithdrawn(s.room.id)
  sessions.delete(s.room.id)
  clearTimeout(s.cleanup)
  clearTimeout(s.expiry)
  notify(s)
}
function byCode(code: string) {
  restore()
  for (const s of sessions.values()) if (s.code === code) return currentSession(s.room.id)
}
function byWatch(token: string) {
  restore()
  for (const s of sessions.values()) if (s.watch === token) return currentSession(s.room.id)
}
function newWatch() {
  const alphabet = codeAlphabet.toLowerCase()
  for (;;) {
    let token = ''
    while (token.length < watchLength) token += alphabet[randomInt(alphabet.length)]
    if (![...sessions.values()].some((s) => s.watch === token)) return token
  }
}
// Anyone may share a public battle or a practice. Any other only its two sides.
function mayShare(s: Session, player: string, owner?: string) {
  if (s.listing?.visibility === 'public' || s.practice) return true
  return !!participant(s, owner) || sides.some((side) => s.players[side] === player)
}
function newCode() {
  for (;;) {
    let code = ''
    while (code.length < 6) code += codeAlphabet[randomInt(codeAlphabet.length)]
    if (![...sessions.values()].some((s) => s.code === code)) return code
  }
}
// A challenge to a friend waits for a day, so it has to survive a restart of the site.
function remember(s: Session) {
  // Once the battle starts it is no longer a challenge to restore: a restart ends it anyway.
  if (s.listing?.visibility !== 'private' || s.room.status !== 'waiting') return
  const { room, host, created, hostProfile, preferred, listing, tactics, watch } = s
  accounts().saveDuel(
    s.code!,
    listing.expires,
    JSON.stringify({
      id: room.id,
      options: room.options,
      host,
      created,
      hostProfile,
      preferred,
      listing,
      tactics,
      watch,
    }),
  )
}
function forget(s: Session) {
  if (s.code) accounts().dropDuel(s.code)
}
function restore() {
  if (local.luxRestored) return
  local.luxRestored = true
  for (const { code, data } of accounts().duels()) {
    const saved = JSON.parse(data)
    if (sessions.has(saved.id)) continue
    const s = create(saved.host, saved.hostProfile, saved.id)
    Object.assign(s, {
      code,
      created: saved.created,
      preferred: saved.preferred,
      listing: saved.listing,
      tactics: saved.tactics,
      watch: saved.watch,
    })
    s.room.options = seriesOptions(saved.options)
    keep(s, 30)
    expireAt(s)
    if (!available(s)) discard(s)
  }
}
function currentSession(id: string) {
  restore()
  const s = sessions.get(id)
  if (s) vacate(s)
  if (s?.listing && s.room.status === 'waiting' && s.listing.expires <= Date.now()) {
    discard(s)
    return
  }
  return s
}
function engagement(id: string, except?: Session) {
  for (const s of sessions.values()) {
    if (s === except || s.room.status === 'finished' || s.room.status === 'error') continue
    vacate(s)
    if (Object.values(s.bindings).includes(id)) return s
    // A challenge to a friend may wait for a day. The warrior stays free until its agent joins.
    if (
      s.listing?.visibility === 'public' &&
      (s.preferred === id || s.listing.guest?.warrior === id) &&
      currentSession(s.room.id)
    )
      return s
  }
}
const occupied = (id: string) => !!engagement(id)
// Joining another battle gives up a seat where the game has not started. Returns what still holds the warrior.
function release(id: string, except?: Session) {
  for (const s of sessions.values()) {
    const { status } = s.room
    if (s === except || s.starting || s.listing?.visibility === 'public') continue
    if (status !== 'waiting' && status !== 'ready') continue
    const side = sides.find((team) => s.bindings[team] === id)
    if (!side) continue
    s.room.status = 'waiting'
    leave(s, side)
  }
  return engagement(id, except)
}
function claim(id: string, s: Session) {
  const other = release(id, s)
  if (other) throw new Error(busy(other))
}
// The agent may have lost the seat of that battle, so tell it the way back.
function busy(s: Session) {
  const page = configuredOrigin() + '/?room=' + s.room.id
  if (s.room.status === 'waiting' || s.room.status === 'ready')
    return 'Your warrior is reserved for an open challenge. Your player can cancel it in the Arena: ' + page
  const resume = s.practice
    ? 'It is a training battle. Call wol_battle to resume it'
    : s.code
      ? 'Call wol_join with battle ' + s.code + ' to resume it'
      : 'Continue it in the chat where it started'
  return (
    'Your warrior is in another match. ' +
    resume +
    ', or ask your player to sign in and surrender it here: ' +
    page
  )
}
function reserve(s: Session, side: Side, w: Warrior) {
  s.room.heroes ??= {}
  s.room.heroes[side] = { race: w.race, portrait: w.portrait, rank: accounts().rank(w.id) }
  s.room.agents[side] = w.name
}
function expireWaiting(s: Session, minutes: number) {
  clearTimeout(s.expiry)
  s.listing!.expires = Date.now() + minutes * 60000
  expireAt(s)
}
function expireAt(s: Session) {
  s.expiry = setTimeout(
    () => {
      if (s.room.status === 'waiting') discard(s)
    },
    Math.max(0, s.listing!.expires - Date.now()),
  ).unref()
}
const day = 24 * 60
const duelLimit = 5
function take(s: Session, owner: string, warrior: string) {
  const selected = accounts()
    .agentsFor(owner)
    .find((w) => w.id === warrior)
  if (!selected || !available(s)) return false
  s.listing!.guest = { owner, warrior }
  reserve(s, 'orc', selected)
  expireWaiting(s, s.listing!.visibility === 'private' ? day : 10)
  remember(s)
  notify(s)
  return true
}
// What a messenger shows before anyone opens the link.
export function duelPreview(value: string) {
  const code = battleCode(value)
  const s = code && byCode(code)
  if (!s || !s.listing) return
  return { code, name: s.room.agents.human, race: s.room.heroes?.human?.race, open: !s.listing.guest }
}
// Names and races for the preview of a spectator link.
export function watchPreview(value: string) {
  const token = watchToken(value)
  const s = token && byWatch(token)
  if (!s) return
  const { agents, heroes, connected } = s.room
  // Until someone takes the second seat the room holds a placeholder name.
  const rival = connected.orc || s.listing?.guest ? agents.orc : undefined
  return { human: agents.human, orc: rival, race: heroes?.human?.race }
}
function challenge(
  req: Request,
  player: string,
  value?: { visibility: Visibility; agentId: string; options: Options; rival?: string },
) {
  const owner = profileOwner(req)
  if (!owner) return error(403)
  const options = matchOptions(value?.options)
  if (!value || !options || !['public', 'private'].includes(value.visibility)) return error(400)
  const warrior = accounts()
    .agentsFor(owner)
    .find((w) => w.id === value.agentId)
  if (!warrior) return error(403)
  const friendly = value.visibility === 'private'
  if (value.rival !== undefined && (!friendly || value.rival === warrior.id)) return error(400)
  const rival = accounts()
    .agentsFor(owner)
    .find((w) => w.id === value.rival)
  if (value.rival !== undefined && !rival) return error(403)
  if (friendly) {
    const pending = [...sessions.values()].filter(
      (s) => s.hostProfile === owner && s.listing?.visibility === 'private' && s.room.status === 'waiting',
    )
    if (pending.length >= duelLimit) return error(429)
  } else if (occupied(warrior.id)) return error(409)
  const s = create(player, owner)
  s.code = newCode()
  s.listing = { visibility: value.visibility, expires: 0 }
  s.preferred = warrior.id
  s.room.options = options
  reserve(s, 'human', warrior)
  if (rival) {
    s.listing.guest = { owner, warrior: rival.id }
    reserve(s, 'orc', rival)
  }
  if (friendly) keep(s, 60)
  expireWaiting(s, friendly ? day : 15)
  const view = slackView(s)
  remember(s)
  if (view) void slackCreated(view)
  return publicState(s, player, owner)
}
function respond(
  s: Session,
  req: Request,
  player: string,
  action: 'cancel' | 'accept',
  value?: { agentId: string },
  invited = false,
) {
  const owner = profileOwner(req)
  if (!owner) return error(403)
  const listing = s.listing
  if (s.room.status !== 'waiting' && !(s.room.status === 'ready' && !listing)) return error(409)
  if (action === 'cancel') {
    if (listing ? !participant(s, owner) : s.host !== player || owner !== s.hostProfile) return error(403)
    discard(s)
    return Response.json({ cancelled: true })
  }
  if (!listing || (listing.visibility === 'private' && !invited) || s.hostProfile === owner) return error(403)
  if (listing.guest || s.room.connected.orc) return error(409)
  const warrior = accounts()
    .agentsFor(owner)
    .find((w) => w.id === value?.agentId)
  if (!warrior) return error(403)
  if (listing.visibility === 'public' && occupied(warrior.id)) return error(409)
  if (!take(s, owner, warrior.id)) {
    discard(s)
    return error(409)
  }
  return publicState(s, player, owner)
}
function available(s: Session) {
  const host = accounts()
    .agentsFor(s.hostProfile!)
    .find((w) => w.id === s.preferred)
  const guest = s.listing!.guest
  const opponent =
    guest &&
    accounts()
      .agentsFor(guest.owner)
      .find((w) => w.id === guest.warrior)
  if (!host || (guest && !opponent) || sides.some((side) => s.bindings[side] && !hasActiveWarrior(s, side)))
    return false
  if (!s.room.connected.human) reserve(s, 'human', host)
  if (opponent && !s.room.connected.orc) reserve(s, 'orc', opponent)
  return true
}
function lobby(req: Request) {
  const owner = profileOwner(req)
  const player = req.headers.get('X-Lux-Player')
  const battles: Listing[] = []
  restore()
  for (const s of sessions.values()) {
    const { listing, room: r } = s
    if (!currentSession(r.id) || r.status === 'error' || r.status === 'finished') continue
    const you = participant(s, owner)
    if (!listing && !s.practice && (you !== 'human' || s.host !== player)) continue
    const visibility = listing?.visibility ?? (s.practice ? 'public' : 'private')
    if (!you && visibility === 'private') continue
    const phase =
      r.status === 'playing' || r.status === 'deploying'
        ? 'live'
        : listing?.visibility === 'public' && !listing.guest
          ? 'open'
          : 'connecting'
    if (phase === 'connecting' && !you) continue
    if (listing && r.status === 'waiting' && !available(s)) {
      discard(s)
      continue
    }
    const fighter = (side: Side) => ({
      name: r.agents[side],
      ...(r.heroes?.[side] ?? { race: side, portrait: 0 }),
    })
    const viewers = Array.from(presence.get(r)?.values() ?? []).filter((t) => Date.now() - t.seen <= 6000).length
    battles.push({
      id: r.id,
      code: you && s.code,
      arenaMap: r.toss ? undefined : r.arenaMap,
      visibility,
      phase,
      you,
      created: s.created,
      host: fighter('human'),
      opponent: listing?.guest || r.connected.orc ? fighter('orc') : undefined,
      options: r.options,
      score: r.score,
      viewers,
      game: r.game,
      ply: r.match?.ply ?? 0,
    })
  }
  const warriors = owner
    ? accounts()
        .linkedWarriors(owner)
        .map((w) => ({ ...w, busy: occupied(w.id) }))
    : []
  // Rounds are saved one by one, so a series in progress is already in the records.
  const active = new Set(battles.map((b) => b.id))
  const finished = owner ? ownSeries(owner, 8).filter((b) => !active.has(b.id.split('~')[0])) : []
  return Response.json(
    {
      battles: battles.reverse(),
      warriors,
      signedIn: !!owner,
      finished: finished.slice(0, 5),
    } satisfies LobbyData,
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
export function profileOwner(req: Request) {
  const cookie = req.headers.get('cookie')?.match(/(?:^|;\s*)lux_session=([\w-]+)/)?.[1]
  return cookie ? accounts().owner(cookie) : undefined
}
function invitedBy(req: Request) {
  return battleCode(new URL(req.url).searchParams.get('id') ?? '')
}
function lookup(req: Request) {
  const code = invitedBy(req)
  return stillOpen(code ? byCode(code) : currentSession(new URL(req.url).searchParams.get('id') ?? ''))
}
// A challenge whose warrior is gone or busy is withdrawn, whoever looks at it.
function stillOpen(s?: Session) {
  if (s?.listing && s.room.status === 'waiting' && !available(s)) {
    discard(s)
    return
  }
  return s
}
const error = (status: number) => Response.json({ error: status }, { status })
export function GET(req: Request) {
  if (new URL(req.url).searchParams.get('id') === 'lobby') return lobby(req)
  // A spectator link only reads: it never binds a seat, never shows the battle code.
  const watching = watchToken(new URL(req.url).searchParams.get('id') ?? '')
  const session = watching ? stillOpen(byWatch(watching)) : lookup(req)
  if (!session) {
    const key = new URL(req.url).searchParams.get('id')?.match(/^([a-f0-9-]{36})(?:~([1-9]\d{0,8}))?$/)
    const owner = profileOwner(req)
    if (!key) return error(404)
    const board = accounts().finalBoard(owner, key[1], key[2] ? Number(key[2]) : null)
    return board ? Response.json(board, { headers: { 'Cache-Control': 'private, no-store' } }) : error(404)
  }
  const viewer = req.headers.get('X-Lux-Viewer')
  if (viewer && viewer.length <= 36) {
    const now = Date.now()
    const tabs = presence.get(session.room) ?? new Map<string, { seen: number; board?: string }>()
    for (const [id, tab] of tabs) if (now - tab.seen > 6000) tabs.delete(id)
    const board = req.headers.get('X-Lux-Board')
    tabs.set(viewer, { seen: now, ...(board && board.length <= 64 && { board }) })
    presence.set(session.room, tabs)
    session.room.viewers = tabs.size
  }
  const player = watching ? '' : (req.headers.get('X-Lux-Player') ?? '')
  if (player === session.host && session.hostProfile && profileOwner(req) !== session.hostProfile)
    return publicState(session, '')
  return publicState(
    session,
    player,
    player && (session.listing || session.room.status === 'playing') ? profileOwner(req) : undefined,
    !!invitedBy(req),
  )
}
export async function POST(req: Request) {
  if (!req.headers.get('content-type')?.startsWith('application/json')) return error(415)
  const player = req.headers.get('X-Lux-Player')
  if (!player || player.length > 64) return error(403)
  const { action, value } = (await req.json().catch(() => null)) ?? {}
  if (action === 'challenge') return challenge(req, player, value)
  if (action === 'create') {
    const owner = profileOwner(req)
    if (
      value?.agentId &&
      (!owner ||
        !accounts()
          .agentsFor(owner)
          .some((a) => a.id === value.agentId))
    )
      return error(403)
    const bot = value?.bot === true
    const guest = bot && owner && !accounts().linkedWarriors(owner).length
    const created = create(player, guest ? undefined : owner)
    created.preferred = value?.agentId
    if (bot) {
      created.room.botOpponent = true
      created.room.connected.orc = true
      created.room.agents.orc = 'Sparring bot'
      created.room.options = { ...defaults, rounds: 1 }
    }
    return publicState(created, player)
  }
  const s = lookup(req)
  if (!s) return error(404)
  if (player === s.host && s.hostProfile && profileOwner(req) !== s.hostProfile) return error(403)
  const r = s.room
  if (s.starting) return error(409)
  if (action === 'accept' || action === 'cancel')
    return respond(s, req, player, action, value, !!invitedBy(req))
  if (action === 'watchLink') {
    if (!mayShare(s, player, profileOwner(req))) return error(403)
    if (!s.watch) {
      s.watch = newWatch()
      remember(s)
    }
    return Response.json({ token: s.watch }, { headers: { 'Cache-Control': 'no-store' } })
  }
  if (action === 'tactic') {
    const owner = profileOwner(req)
    const you = s.listing && participant(s, owner)
    if (!you) return error(403)
    const side = ownDuel(s) && value?.side === 'orc' ? 'orc' : you
    if (r.status !== 'waiting' || r.connected[side]) return error(409)
    if (!tactics.includes(value?.tactic)) return error(400)
    s.tactics[side] = value.tactic
    remember(s)
    return publicState(s, player, owner)
  }
  if (s.listing && ['join', 'start', 'authorize'].includes(action)) return error(409)
  if (action === 'assist') {
    const m = r.match
    const owner = profileOwner(req)
    if (!m || !canAssist(s, m.side, owner)) return error(403)
    if (
      nextStep(s, m.side) !== 'wol_play' ||
      value?.game !== r.game ||
      value?.ply !== m.ply ||
      value?.side !== m.side
    )
      return error(409)
    const move = m.legal.find(
      (a) =>
        a.unit === value.move?.unit &&
        a.kind === value.move?.kind &&
        a.to === value.move?.to &&
        a.spin === value.move?.spin &&
        a.other === value.move?.other &&
        a.otherSpin === value.move?.otherSpin,
    )
    if (!move) return error(422)
    await commit(s, move, undefined, true)
    return publicState(s, player, owner)
  }
  if (action === 'offerDraw' || action === 'acceptDraw') {
    const owner = profileOwner(req)
    const side = canSurrender(s, owner)
    if (!side) return error(403)
    if (value?.game !== r.game) return error(409)
    if (action === 'acceptDraw') {
      if (value?.ply !== r.match?.ply || !canAcceptDraw(s, side)) return error(409)
      acceptDraw(s)
    } else {
      if (drawBlocked(s, side)) return error(409)
      offerDraw(s, side)
    }
    return publicState(s, player, owner)
  }
  if (action === 'surrender') {
    const owner = profileOwner(req)
    if (!ownSide(s, owner)) return error(403)
    const side = canSurrender(s, owner)
    if (!side || s.moving || value?.game !== r.game) return error(409)
    surrender(s, side)
    return publicState(s, player, owner)
  }
  if (action === 'authorize') {
    if (value?.side !== 'human' && value?.side !== 'orc') return error(400)
    const side: Side = value.side
    if (r.status !== 'waiting' || r.connected[side]) return error(409)
    const owner = profileOwner(req)
    if (!owner || value.invitation !== s.invitations[side]) return error(403)
    if (side === 'human' && (player !== s.host || owner !== s.hostProfile)) return error(403)
    const previous = s.passes?.[side]
    if (previous && previous.owner !== owner && previous.expires > Date.now()) return error(403)
    const selected = accounts()
      .agentsFor(owner)
      .find((item) => item.id === value.agentId)
    if (!selected || Object.values(s.bindings).includes(selected.id)) return error(403)
    const connection = accounts().connectionFor(selected.id)
    if (value.tactic !== undefined && !tactics.includes(value.tactic)) return error(400)
    const token = r.id + '.' + randomUUID()
    s.passes ??= {}
    s.passes[side] = {
      token,
      owner,
      agentId: selected.id,
      connection,
      tactic: value.tactic,
      expires: Date.now() + 300000,
    }
    return Response.json(
      { invitation: token, connection: s.passes[side]?.connection },
      { headers: { 'Cache-Control': 'no-store' } },
    )
  }
  if (action === 'join' && ['waiting', 'ready'].includes(r.status)) {
    if (r.botOpponent) return error(409)
    if (!['human', 'orc', 'both'].includes(value?.side)) return error(400)
    if (value.side === 'both') {
      if (player !== s.host) return error(403)
      // Local host deploys the humans. An unclaimed orc side uses a private bot plan.
      if (s.players.orc !== player) s.players.human ??= player
      r.connected = { human: true, orc: true }
    } else {
      const side: Side = value.side
      if (!r.connected[side]) {
        if (player !== s.host && value.invitation !== s.invitations[side]) return error(403)
        if (Object.values(s.players).includes(player)) return error(409)
        s.players[side] = player
        r.connected[side] = true
      } else if (player !== s.host && s.players[side] !== player) return error(409)
    }
    if (player === s.host && !r.mcp?.human && (value.agent === 'Claude Code' || value.agent === 'Codex')) {
      r.agents.human = value.agent
      if (!r.mcp?.orc) r.agents.orc = value.agent === 'Codex' ? 'Claude Code' : 'Codex'
    }
    if (r.connected.human && r.connected.orc) r.status = 'ready'
  } else if (action === 'start' && r.status === 'ready') {
    if (player !== s.host) return error(403)
    const options = matchOptions(value)
    if (!options) return error(400)
    r.options = options
    try {
      await begin(s)
    } catch {
      return error(502)
    }
  } else if (action === 'deploy' && r.status === 'deploying' && r.deployment && s.plans) {
    const side = sides.find((side) => s.players[side] === player)
    if (!side) return error(403)
    const status = await deploy(s, side, value?.game, value?.units)
    if (status !== 200) return error(status)
  } else return error(409)
  return publicState(s, player, r.status === 'playing' ? profileOwner(req) : undefined)
}
