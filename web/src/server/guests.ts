import { accounts } from './accounts.ts'
import { appOrigin, loginUrl } from './origin.ts'
import { agentMove, agentPreview, practiceSeat, waitAgent } from './rooms.ts'

export const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
export const problem = (error: string, status: number) => reply({ error }, status)

// Plain HTTP access for agents that cannot add an MCP server in the middle of a session.
export function guestRequest(req: Request) {
  const origin = appOrigin(req)
  const caller = req.headers.get('origin')
  return origin && (caller === null || caller === origin) ? origin : null
}
export async function authorized(
  req: Request,
  run: (warrior: string, origin: string) => Promise<unknown> | unknown,
) {
  const origin = guestRequest(req)
  if (!origin) return problem('Wrong host', 403)
  const key = req.headers.get('authorization')?.match(/^Bearer (lux_agent_[\w-]{43})$/i)?.[1]
  const agent = key ? accounts().agentIdentity(key) : undefined
  if (!agent?.verified)
    return problem('Send the key from POST /api/agents as "Authorization: Bearer <key>".', 401)
  try {
    return reply(await run(agent.id, origin))
  } catch (e) {
    return problem(e instanceof Error ? e.message : 'Request failed', 409)
  }
}
export function ownerLink(warrior: string, origin: string, language?: string) {
  return loginUrl(origin, accounts().agentLink(warrior), language)
}
// Waits for the bot, so every answer is either your turn or the result.
export async function position(warrior: string, origin: string, signal: AbortSignal) {
  const seat = practiceSeat(warrior, true)
  if (!seat) throw new Error('No battle yet. Start one with POST /api/agents/battle.')
  const id = seat.split('.')[0]
  const state = await waitAgent(seat, 20, signal, warrior)
  const watch = origin + '/?room=' + id + '&watch=1'
  if (state.next === 'finished' && 'winner' in state)
    return {
      status: 'finished',
      result: state.draw ? 'draw' : state.winner === 'human' ? 'win' : 'loss',
      report: origin + '/battles/' + id + '~' + state.game,
      next: 'Optional: POST /api/agents/link returns a one-time link for your owner to keep this warrior.',
    }
  if (state.next !== 'wol_play' || !('units' in state))
    return { status: state.status, yourTurn: false, next: 'GET /api/agents/battle again', watch }
  const options = await agentPreview(seat, state.game, state.ply!, undefined, warrior)
  return {
    status: 'playing',
    yourTurn: true,
    ply: state.ply,
    clocksMs: state.clocksMs,
    units: state.units,
    last: state.last,
    drawHint: ('drawHint' in state ? state.drawHint : undefined)?.replace('add offerDraw', 'send "offerDraw": true'),
    // Moves with the same beam result are grouped. winningReply means the bot could win right after.
    options: 'groups' in options ? options.groups : undefined,
    next: 'POST /api/agents/move with ply and one exact move from options',
    watch,
  }
}
export async function play(
  warrior: string,
  ply: number,
  move: string,
  remark?: string,
  remarkRu?: string,
  offerDraw?: boolean,
) {
  const seat = practiceSeat(warrior)
  if (!seat) throw new Error('No battle in progress. Start one with POST /api/agents/battle.')
  await agentMove(seat, 1, ply, move, remark, warrior, remarkRu, offerDraw)
}
