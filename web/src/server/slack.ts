import { configuredOrigin } from './origin.ts'
import { endLines, raceStartLines, startLines, type EndOutcome, type SlackRace } from './slackLines.ts'

// The company channel hears about battles where at least one side is a colleague.
// Each battle is one thread: the challenge, its start and its result.

type Side = 'human' | 'orc'
export interface SlackSide {
  warrior: string
  race: string
  // A colleague's first name ('' when Google gave none). Undefined for anyone else.
  staff?: string
}
export interface SlackBattle {
  id: string
  // The spectator token: the only way into a battle that Slack ever shows.
  watch: string
  // The battle code. Only an open challenge passes it on.
  code?: string
  open: boolean
  rounds: number
  minutes: number
  human: SlackSide
  orc?: SlackSide
  score: Record<Side, number>
  result?: { winner?: Side; outcome: EndOutcome }
}

const raceNames: Record<string, string> = {
  human: 'Humans',
  orc: 'Orcs',
  elf: 'Elves',
  undead: 'Undead',
  beast: 'Beastfolk',
}
export const raceName = (race: string) => raceNames[race] ?? 'Humans'
// "Marko (ShadowWarrior)" for a colleague, the warrior alone for anyone else.
export function display(side: SlackSide) {
  return side.staff ? `${side.staff} (${side.warrior})` : side.warrior
}
export function hasStaff(b: SlackBattle) {
  return b.human.staff !== undefined || b.orc?.staff !== undefined
}
// Slack reads <, > and & as markup.
const escape = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
function fill(line: string, values: Record<string, string>) {
  return line.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? values[key] : all))
}
const pick = <T>(list: T[], random: () => number) => list[Math.floor(random() * list.length)]

const card = (origin: string, b: SlackBattle, kind: 'start' | 'end') =>
  `${origin}/api/card/${b.watch}?v=${kind}${kind === 'end' ? `-${b.score.human}-${b.score.orc}` : ''}`
const watchUrl = (origin: string, b: SlackBattle) => `${origin}/watch/${b.watch}`
const terms = (b: SlackBattle) =>
  `${b.rounds === 1 ? '1 round' : `${b.rounds} rounds`}, ${b.minutes} min per side`
const names = (b: SlackBattle) => `*${escape(display(b.human))}* vs *${escape(display(b.orc!))}*`

type Block = Record<string, unknown>
export interface SlackMessage {
  text: string
  blocks: Block[]
}
const section = (text: string): Block => ({ type: 'section', text: { type: 'mrkdwn', text } })
const image = (url: string, alt: string): Block => ({ type: 'image', image_url: url, alt_text: alt })

// The thread's first message while the challenge waits for an opponent.
export function challengeMessage(b: SlackBattle, origin: string): SlackMessage {
  const host = `*${escape(display(b.human))}* (${raceName(b.human.race)})`
  const links = [
    b.open && b.code ? `<${origin}/duel/${b.code}|Accept the challenge>` : '',
    `<${watchUrl(origin, b)}|Watch>`,
  ].filter(Boolean)
  const text = b.open
    ? `${host} is looking for an opponent: ${terms(b)}.`
    : `${host} called out a friend to a private battle: ${terms(b)}.`
  return {
    text,
    blocks: [section(`${text}\n${links.join('  ·  ')}`), image(card(origin, b, 'start'), text)],
  }
}
// The same first message once both sides are known.
export function headerMessage(b: SlackBattle, origin: string): SlackMessage {
  const over = b.result
  const state = over ? `finished ${b.score.human} : ${b.score.orc}` : 'live now'
  const text = `${names(b)}: ${state}.`
  return {
    text,
    blocks: [section(`${text}\n<${watchUrl(origin, b)}|${over ? 'See the board' : 'Watch'}>`)].concat(
      over ? [] : [image(card(origin, b, 'start'), text)],
    ),
  }
}
export function startMessage(b: SlackBattle, origin: string, random = Math.random): SlackMessage {
  const races = [b.human.race, b.orc!.race].filter((r): r is SlackRace => r in raceStartLines)
  const flavour = races.length && random() < 0.3 ? raceStartLines[pick(races, random)] : startLines
  const line = fill(pick(flavour, random), {
    human: display(b.human),
    orc: display(b.orc!),
    humanRace: raceName(b.human.race),
    orcRace: raceName(b.orc!.race),
  })
  // The thread reply is posted when the second player joins, so it names them first.
  const joined = `*${escape(display(b.orc!))}* (${raceName(b.orc!.race)}) joined the battle.`
  const text = `${joined}\n${escape(line)}`
  return { text, blocks: [section(`${text}\n<${watchUrl(origin, b)}|Watch live>`)] }
}
export function endMessage(b: SlackBattle, origin: string, random = Math.random): SlackMessage {
  const { winner, outcome } = b.result!
  const loser = winner === 'human' ? 'orc' : 'human'
  const sides = { human: b.human, orc: b.orc! }
  const line = fill(pick(endLines[outcome], random), {
    human: display(b.human),
    orc: display(b.orc!),
    winner: winner ? display(sides[winner]) : '',
    loser: winner ? display(sides[loser]) : '',
    winnerRace: winner ? raceName(sides[winner].race) : '',
    loserRace: winner ? raceName(sides[loser].race) : '',
    score: `${b.score.human} : ${b.score.orc}`,
  })
  const text = escape(line)
  return { text, blocks: [section(text), image(card(origin, b, 'end'), text)] }
}

// Delivery. Nothing here may stop or slow a battle: errors are logged and dropped.
interface Thread {
  ts?: string
  started?: boolean
  queue: Promise<void>
}
const local = globalThis as typeof globalThis & { luxSlack?: Map<string, Thread> }
const threads = (local.luxSlack ??= new Map())
function settings() {
  const token = process.env.SLACK_BOT_TOKEN,
    channel = process.env.SLACK_CHANNEL
  if (!token || !channel) return
  const origin = configuredOrigin()
  // Slack fetches the cards from the site, so a local copy of the game stays quiet.
  if (!origin.startsWith('https:')) return
  return { token, channel, origin }
}
async function call(method: string, body: Record<string, unknown>) {
  const s = settings()!
  const response = await fetch('https://slack.com/api/' + method, {
    method: 'POST',
    headers: { Authorization: 'Bearer ' + s.token, 'Content-Type': 'application/json; charset=utf-8' },
    body: JSON.stringify({ channel: s.channel, unfurl_links: false, unfurl_media: false, ...body }),
  })
  const data = (await response.json()) as { ok: boolean; ts?: string; error?: string }
  if (!data.ok) throw new Error('Slack ' + method + ': ' + data.error)
  return data
}
// Messages of one battle go out in order, so a reply never comes before its thread.
function queue(id: string, task: (thread: Thread, origin: string) => Promise<void>) {
  const s = settings()
  if (!s) return
  const thread = threads.get(id) ?? { queue: Promise.resolve() }
  threads.set(id, thread)
  thread.queue = thread.queue.then(() => task(thread, s.origin)).catch((e: unknown) => console.warn((e as Error).message))
  return thread.queue
}
async function post(thread: Thread, message: SlackMessage) {
  thread.ts = (await call('chat.postMessage', { ...message })).ts
}
const update = (thread: Thread, message: SlackMessage) =>
  thread.ts ? call('chat.update', { ts: thread.ts, ...message }) : Promise.resolve()
// The start line stays in the thread: the header above already says the battle is live.
// The result is also sent to the channel, so people see who won without opening the thread.
const reply = (thread: Thread, message: SlackMessage, broadcast = false) =>
  call('chat.postMessage', { thread_ts: thread.ts, ...(broadcast && { reply_broadcast: true }), ...message })

export function slackCreated(b?: SlackBattle) {
  if (!b || !hasStaff(b)) return
  return queue(b.id, (thread, origin) => post(thread, challengeMessage(b, origin)))
}
export function slackStarted(b?: SlackBattle) {
  if (!b || !hasStaff(b) || !b.orc) return
  return queue(b.id, async (thread, origin) => {
    if (thread.started) return
    thread.started = true
    if (thread.ts) await update(thread, headerMessage(b, origin))
    else await post(thread, headerMessage(b, origin))
    await reply(thread, startMessage(b, origin))
  })
}
export function slackFinished(b?: SlackBattle) {
  if (!b || !hasStaff(b) || !b.orc || !b.result) return
  return queue(b.id, async (thread, origin) => {
    if (!thread.ts) await post(thread, headerMessage(b, origin))
    else await update(thread, headerMessage(b, origin))
    await reply(thread, endMessage(b, origin), true)
    threads.delete(b.id)
  })
}
// A challenge cancelled or expired before the start.
export function slackWithdrawn(id: string) {
  const thread = threads.get(id)
  if (!thread || thread.started) return threads.delete(id)
  return queue(id, async (t) => {
    if (!t.ts) return void threads.delete(id)
    await call('chat.update', {
      ts: t.ts,
      text: 'This challenge was withdrawn.',
      blocks: [section('_This challenge was withdrawn._')],
    })
    threads.delete(id)
  })
}
