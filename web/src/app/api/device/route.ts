import { z } from 'zod'
import { accounts, AccountError, ClientTaken } from '../../../server/accounts.ts'
import { appOrigin, sessionCookie } from '../../../server/google.ts'
import { clientIp, limited, registrationLimited } from '../../../server/limits.ts'

const label = z
  .string()
  .trim()
  .min(1)
  .max(64)
  .regex(/^[\p{L}\p{N} ._()+'-]+$/u)
const input = z.discriminatedUnion('action', [
  z.object({ action: z.enum(['start', 'register']), client: label, device: label }),
  z.object({
    action: z.literal('claim'),
    secret: z.string().regex(/^(?:wol|lux)_pair_[\w-]{43}$/),
    client: label,
    device: label,
    replace: z.boolean().optional(),
  }),
  z.object({ action: z.literal('poll'), secret: z.string().regex(/^lux_device_[\w-]{43}$/) }),
  z.object({
    action: z.enum(['inspect', 'approve', 'deny']),
    code: z.string().regex(/^[A-Z2-9]{4}-[A-Z2-9]{4}$/),
  }),
  z.object({ action: z.enum(['status', 'logout']) }),
])
const bearerOf = (req: Request) =>
  req.headers.get('authorization')?.match(/^Bearer (lux_client_[\w-]{43})$/)?.[1]
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } })
export async function POST(req: Request) {
  const origin = appOrigin(req)
  const caller = req.headers.get('origin')
  if (
    !origin ||
    (caller !== null && caller !== origin) ||
    !req.headers.get('content-type')?.startsWith('application/json')
  )
    return reply({}, 403)
  const parsed = input.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return reply({}, 400)
  const data = parsed.data
  const db = accounts()
  try {
    switch (data.action) {
      case 'start':
        if (limited('start', 30)) return reply({}, 429)
        return reply(db.startDevice(data.client, data.device))
      case 'register': {
        if (registrationLimited(req)) return reply({}, 429)
        const { token, id, name } = db.registerConnection(data.client, data.device)
        return reply({ token, id, name })
      }
      case 'claim': {
        if (limited('claim:' + clientIp(req), 30)) return reply({}, 429)
        const bearer = bearerOf(req)
        const current = bearer && db.connectionIdentity(bearer)?.id
        return reply(db.claimPair(data.secret, data.client, data.device, current, data.replace))
      }
      case 'poll':
        return reply(db.pollDevice(data.secret))
      case 'logout':
      case 'status': {
        const bearer = bearerOf(req)
        const connection = bearer && db.connectionIdentity(bearer)
        if (!connection || !bearer) return reply({}, 401)
        if (data.action === 'logout') {
          db.logoutConnection(bearer)
          return reply({})
        }
        return reply({
          ...connection,
          warriors: db.assigned(connection.id),
          ...db.standing(db.connectionOwner(connection.id)),
        })
      }
      default: {
        const session = req.headers
          .get('cookie')
          ?.split(';')
          .map((c) => c.trim())
          .find((c) => c.startsWith(sessionCookie + '='))
          ?.slice(sessionCookie.length + 1)
        if (!session || caller !== origin) return reply({}, 403)
        const owner = db.owner(session)
        if (!owner) return reply({}, 403)
        if (limited(owner, 24)) return reply({}, 429)
        return reply(db.deviceRequest(session, data.code, data.action))
      }
    }
  } catch (error) {
    if (error instanceof ClientTaken) return reply({ player: error.message }, 409)
    if (error instanceof AccountError) return reply({}, 410)
    throw error
  }
}
