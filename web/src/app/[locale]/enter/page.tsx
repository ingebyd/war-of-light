import { getTranslations } from 'next-intl/server'
import { Enter } from '../../../components/Enter'
import { pageMeta } from '../../../server/meta'

export async function generateMetadata() {
  const t = await getTranslations()
  const meta = await pageMeta({
    path: '/enter',
    title: t('Nav.profile'),
    description: t('Landing.description'),
    hidden: true,
  })
  return { ...meta, referrer: 'no-referrer' as const }
}
export default function EnterPage() {
  return <Enter />
}
