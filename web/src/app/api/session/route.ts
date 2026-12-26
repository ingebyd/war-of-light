import { siteOrigin } from '../../../server/origin.ts'
import { profileOwner } from '../../../server/rooms.ts'

// The landing page is on another domain and may ask only whether the visitor is signed in.
export function GET(req: Request) {
  return Response.json(
    { signedIn: !!profileOwner(req) },
    {
      headers: {
        'Cache-Control': 'private, no-store',
        'Access-Control-Allow-Origin': siteOrigin(),
        'Access-Control-Allow-Credentials': 'true',
        Vary: 'Origin',
      },
    },
  )
}
