import { z } from 'zod'
import { authorized, play, position } from '../../../../server/guests.ts'

const input = z.object({
  ply: z.number().int().min(0),
  move: z.string().max(48),
  remark: z.string().max(200).optional(),
  remarkRu: z.string().max(200).optional(),
  offerDraw: z.boolean().optional(),
})
export function POST(req: Request) {
  return authorized(req, async (warrior, origin) => {
    const parsed = input.safeParse(await req.json().catch(() => null))
    if (!parsed.success) throw new Error('Send JSON like {"ply": 0, "move": "human8 right"}.')
    const { ply, move, remark, remarkRu, offerDraw } = parsed.data
    await play(warrior, ply, move, remark, remarkRu, offerDraw)
    return position(warrior, origin, req.signal)
  })
}
