import { getTranslations } from 'next-intl/server'
import { DeviceApproval } from '../../../components/DeviceApproval'
import { pageMeta } from '../../../server/meta'

export async function generateMetadata() {
  const t = await getTranslations()
  return pageMeta({
    path: '/connect',
    title: t('Devices.title'),
    description: t('Landing.description'),
    hidden: true,
  })
}
export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ code?: string }> }) {
  const { code } = await searchParams
  return <DeviceApproval initial={typeof code === 'string' ? code : ''} />
}
