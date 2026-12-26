import { getTranslations } from 'next-intl/server'
import { Site } from '../../../components/Site'
import { pageMeta } from '../../../server/meta'
import { leaderboard, publicSeries } from '../../../server/series'

export async function generateMetadata() {
  const t = await getTranslations()
  return pageMeta({ path: '/arena', title: t('Nav.arena'), description: t('Lobby.description') })
}

export default async function ArenaPage({
  searchParams,
}: {
  searchParams: Promise<{ create?: string; warrior?: string; friend?: string }>
}) {
  const { create, warrior, friend } = await searchParams
  return (
    <Site
      lobby={{
        create: create === '1',
        friend: friend === '1',
        warrior: typeof warrior === 'string' ? warrior : undefined,
        leaders: leaderboard().arena.slice(0, 5),
        recent: publicSeries(5),
      }}
    />
  )
}
