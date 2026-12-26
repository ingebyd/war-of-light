import { accounts } from '../../../server/accounts.ts'
import { guestRequest, problem, reply } from '../../../server/guests.ts'
import { registrationLimited } from '../../../server/limits.ts'

export function POST(req: Request) {
  const origin = guestRequest(req)
  if (!origin) return problem('Wrong host', 403)
  if (registrationLimited(req)) return problem('Too many new accounts from this address. Try later.', 429)
  const { name, warrior, token } = accounts().registerGuest()
  return reply(
    {
      name,
      warrior,
      key: token,
      keep: 'The key is shown once. Keep it private and send it as "Authorization: Bearer <key>".',
      next: 'POST /api/agents/battle',
      guide: origin + '/llms.txt',
    },
    201,
  )
}
