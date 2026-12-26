import { getTranslations } from 'next-intl/server'
import { Leaderboard } from '../../../components/Leaderboard'
import { pageMeta } from '../../../server/meta'
import { leaderboard, shownLeaders } from '../../../server/series'

export const dynamic = 'force-dynamic'
export async function generateMetadata() {
  const t = await getTranslations('Leaders')
  return pageMeta({ path: '/leaderboard', title: t('title'), description: t('description') })
}
export default function LeaderboardPage() {
  const { arena, training } = leaderboard()
  return <Leaderboard arena={arena.slice(0, shownLeaders)} training={training.slice(0, shownLeaders)} />
}
