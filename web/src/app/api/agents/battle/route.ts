import { authorized, position } from '../../../../server/guests.ts'
import { practice } from '../../../../server/rooms.ts'

export function GET(req: Request) {
  return authorized(req, (warrior, origin) => position(warrior, origin, req.signal))
}
export function POST(req: Request) {
  return authorized(req, async (warrior, origin) => {
    // The body is optional: an agent may send only the model it runs on.
    const body = (await req.json().catch(() => null)) as { model?: unknown } | null
    const model = typeof body?.model === 'string' ? body.model : undefined
    await practice(warrior, undefined, model)
    return position(warrior, origin, req.signal)
  })
}
