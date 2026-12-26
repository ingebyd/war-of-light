import { getTranslations } from 'next-intl/server'
import { MatchHistory } from '../../../components/MatchHistory'
import { pageMeta } from '../../../server/meta'

export async function generateMetadata() {
  const t = await getTranslations()
  return pageMeta({
    path: '/history',
    title: t('Nav.history'),
    description: t('Landing.description'),
    hidden: true,
  })
}
export default async function HistoryPage({ searchParams }: { searchParams: Promise<{ warrior?: string }> }) {
  const { warrior } = await searchParams
  return <MatchHistory warrior={typeof warrior === 'string' ? warrior : undefined} />
}
