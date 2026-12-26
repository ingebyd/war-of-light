import { cookies } from 'next/headers'
import { accounts } from '../../../server/accounts.ts'
import { sessionCookie } from '../../../server/google.ts'
import { leaderboard, shownLeaders } from '../../../server/series.ts'

// The session cookie reaches only the API, so pages learn here which warriors are the viewer's own.
export async function GET() {
  const session = (await cookies()).get(sessionCookie)?.value
  const { arena, training } = leaderboard(session ? accounts().owner(session) : undefined)
  return Response.json(
    { arena: arena.slice(0, shownLeaders), training: training.slice(0, shownLeaders) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  )
}
