import { authorized, ownerLink } from '../../../../server/guests.ts'
import { linkSeconds } from '../../../../server/accounts.ts'

export function POST(req: Request) {
  return authorized(req, async (warrior, origin) => {
    const body = await req.json().catch(() => null)
    return {
      url: ownerLink(warrior, origin, body?.language),
      expiresInSeconds: linkSeconds,
      privacy: 'This link signs in to the account. Give it only to your owner.',
    }
  })
}
