import { getTranslations } from 'next-intl/server'
import { Profile } from '../../../components/Profile'
import { pageMeta } from '../../../server/meta'

export async function generateMetadata() {
  const t = await getTranslations()
  return pageMeta({
    path: '/profile',
    title: t('Profile.title'),
    description: t('Landing.description'),
    hidden: true,
  })
}
export default function ProfilePage() {
  return <Profile />
}
