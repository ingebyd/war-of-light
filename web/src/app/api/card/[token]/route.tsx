import { cardView } from '../../../../server/rooms'
import { cardImage } from '../../../../server/cardImage'
import { saveCard, savedCard } from '../../../../server/cardStore'

// The picture of a battle for Slack. Only a spectator token opens it.
// A battle that has left memory is served from the copy stored when its card was drawn.
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token
  const v = new URL(req.url).searchParams.get('v') ?? 'start'
  const battle = cardView(token)
  if (!battle) {
    const saved = await savedCard(token, v)
    if (!saved) return new Response(null, { status: 404 })
    return new Response(new Uint8Array(saved), {
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400' },
    })
  }
  const image = await cardImage(battle)
  const bytes = new Uint8Array(await image.arrayBuffer())
  // The battle, not the link, decides what is kept: the start card, and once it is over
  // the one result card with its real score. Any other version is drawn but not stored.
  const end = battle.finished ? `end-${battle.score.human}-${battle.score.orc}` : undefined
  if (v === 'start' || v === end)
    await saveCard(token, v, bytes, battle.finished).catch((e: unknown) => console.warn('card:', (e as Error).message))
  return new Response(bytes, { headers: image.headers })
}
