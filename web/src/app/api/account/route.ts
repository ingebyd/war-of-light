import { cookies } from 'next/headers'
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { avatarUrls, playableRaces } from '../../../warriors'
import { tactics } from '../../../tactics'
import { practiceSeat, warriorInBattle } from '../../../server/rooms'
import { AccountError, NameTaken, RosterFull, accounts, sessionSeconds } from '../../../server/accounts.ts'
import { loginUrl } from '../../../server/origin.ts'
import { appOrigin, googleClient, sessionCookie, sessionOptions } from '../../../server/google.ts'
import { clientIp, limited, registrationLimited } from '../../../server/limits.ts'

const entryKey = z.string().regex(/^lux_(login|recovery)_[\w-]{43}$/)
const input = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('customize'),
    id: z.uuid(),
    name: z.string().trim().min(1).max(24),
    race: z.enum(playableRaces),
    portrait: z.number().int().min(0).max(3),
    tactic: z.enum(tactics),
    orders: z.string().max(2000).optional(),
  }),
  z.object({
    action: z.literal('history'),
    id: z.uuid().optional(),
    offset: z.number().int().min(0).max(1000000),
    size: z.number().int().min(1).max(50).default(20),
  }),
  z.object({
    action: z.literal('memory'),
    id: z.uuid(),
    offset: z.number().int().min(0).max(1000000),
    size: z.number().int().min(1).max(50).default(20),
  }),
  z.object({
    action: z.literal('replay'),
    id: z.uuid().optional(),
    room: z.uuid(),
    game: z.number().int().positive(),
  }),
  z.object({
    action: z.literal('note'),
    id: z.uuid(),
    room: z.uuid(),
    game: z.number().int().positive(),
    note: z.string().max(2000),
    previous: z.string().max(2000),
  }),
  z.object({ action: z.enum(['suggest', 'signup', 'recovery']) }),
  z.object({ action: z.literal('create'), race: z.enum(playableRaces), portrait: z.number().int().min(0).max(3) }),
  z.object({
    action: z.literal('player'),
    name: z.string().trim().min(1).max(24),
    avatar: z.enum(avatarUrls).optional(),
  }),
  z.object({ action: z.literal('enlist'), race: z.enum(playableRaces), name: z.string().max(24) }),
  z.object({ action: z.enum(['pair', 'battle']), id: z.uuid() }),
  z.object({ action: z.literal('link'), language: z.enum(['en', 'ru']) }),
  z.object({ action: z.enum(['inspect', 'enter']), key: entryKey }),
  z.object({ action: z.literal('assign'), id: z.uuid(), connection: z.uuid() }),
  z.object({ action: z.literal('forget'), id: z.uuid() }),
  z.object({ action: z.enum(['rotate', 'connect', 'disconnect', 'remove']), id: z.uuid() }),
  z.object({ action: z.literal('logout') }),
])
const reply = (value: unknown, status = 200) =>
  NextResponse.json(value, { status, headers: { 'Cache-Control': 'private, no-store' } })
export async function GET(req: Request) {
  const origin = appOrigin(req)
  if (!origin) return reply({}, 403)
  const session = (await cookies()).get(sessionCookie)?.value ?? ''
  const profile = accounts().profile(session)
  return reply({ profile, googleReady: !!googleClient(origin) })
}
export async function POST(req: Request) {
  const origin = appOrigin(req)
  if (
    !origin ||
    req.headers.get('origin') !== origin ||
    !req.headers.get('content-type')?.startsWith('application/json')
  )
    return reply({}, 403)
  const parsed = input.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return reply({}, 400)
  const data = parsed.data,
    jar = await cookies(),
    db = accounts()
  const session = jar.get(sessionCookie)?.value ?? ''
  try {
    switch (data.action) {
      case 'signup': {
        if (db.owner(session)) break
        if (registrationLimited(req)) return reply({}, 429)
        const created = db.signUp()
        jar.set(sessionCookie, created, sessionOptions(origin, sessionSeconds))
        return reply({ profile: db.profile(created) })
      }
      case 'suggest':
        return reply({ name: db.freeName() })
      case 'enlist': {
        if (db.owner(session)) {
          db.recruit(session, data.race)
          break
        }
        if (registrationLimited(req)) return reply({}, 429)
        const created = db.enlist(data.race, data.name)
        jar.set(sessionCookie, created, sessionOptions(origin, sessionSeconds))
        return reply({ profile: db.profile(created) })
      }
      case 'pair':
        if (warriorInBattle(db.owned(session, data.id))) return reply({}, 409)
        return reply(db.pairCode(session, data.id))
      case 'battle':
        // The first battle may end before the player returns to the tab. Only the room id before the dot is public.
        return reply({ room: practiceSeat(db.owned(session, data.id), true)?.split('.')[0] })
      case 'link': {
        const owner = db.owner(session)
        if (!owner) return reply({}, 403)
        return reply({ url: loginUrl(origin, db.loginLink(owner), data.language) })
      }
      case 'inspect':
      case 'enter': {
        if (limited('enter:' + clientIp(req), 30)) return reply({}, 429)
        if (data.action === 'inspect')
          return reply({ player: db.inspectEntry(data.key), current: db.profile(session)?.name })
        const entered = db.enter(data.key, session)
        jar.set(sessionCookie, entered, sessionOptions(origin, sessionSeconds))
        return reply({ profile: db.profile(entered) })
      }
      case 'player':
        db.editPlayer(session, data.name, data.avatar)
        break
      case 'recovery': {
        const recovery = db.recoveryKey(session)
        return reply({ profile: db.profile(session), recovery })
      }
      case 'customize':
        db.customize(session, data)
        break
      // A page of entries with the total, so the page list can show every page.
      case 'history': {
        const warrior = data.id && db.owned(session, data.id)
        return warrior
          ? reply({ rows: db.history(warrior, data.offset, data.size), total: db.historyTotal(warrior) })
          : reply({
              rows: db.playerHistory(session, data.offset, data.size),
              total: db.playerHistoryTotal(session),
            })
      }
      case 'memory': {
        const warrior = db.owned(session, data.id)
        return reply({ rows: db.memory(warrior, data.offset, data.size), total: db.memoryTotal(warrior) })
      }
      case 'replay':
        return reply(
          data.id
            ? db.replay(db.owned(session, data.id), data.room, data.game)
            : db.playerReplay(session, data.room, data.game),
        )
      case 'note':
        return db.writeNote(db.owned(session, data.id), data.room, data.game, data.note, data.previous)
          ? reply({})
          : reply({}, 409)
      case 'create': {
        const created = db.createWarrior(session, data.race, data.portrait)
        return reply({ profile: db.profile(session), created })
      }
      case 'assign':
        db.owned(session, data.id)
        if (warriorInBattle(data.id)) return reply({}, 409)
        db.assign(session, data.id, data.connection)
        break
      case 'forget':
        db.forgetConnection(session, data.id)
        break
      case 'connect':
      case 'rotate': {
        const issued = db.issueAgentToken(session, data.id, data.action === 'connect')
        return reply({ profile: db.profile(session), issued })
      }
      case 'logout':
        db.logout(session)
        jar.set(sessionCookie, '', sessionOptions(origin, 0))
        break
      case 'disconnect':
        db.disconnect(session, data.id)
        break
      case 'remove':
        db.owned(session, data.id)
        db.revoke(session, data.id)
        break
    }
    return reply({ profile: db.profile(session) })
  } catch (error) {
    if (error instanceof RosterFull) return reply({ profile: db.profile(session) }, 409)
    if (error instanceof NameTaken) return reply({}, 409)
    if (error instanceof AccountError) return reply({}, 403)
    throw error
  }
}
