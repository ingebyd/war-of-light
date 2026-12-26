import { getTranslations } from 'next-intl/server'
import { Join } from '../../../components/Join'
import { playableRaces } from '../../../warriors'
import { battleCode } from '../../../battleCode'
import { pageMeta } from '../../../server/meta'

export async function generateMetadata() {
  const t = await getTranslations()
  return pageMeta({ path: '/join', title: t('Join.title'), description: t('Join.description') })
}

export default async function JoinPage({
  searchParams,
}: {
  searchParams: Promise<{ hero?: string; duel?: string }>
}) {
  const { hero, duel } = await searchParams
  return <Join hero={playableRaces.find((race) => race === hero)} duel={battleCode(duel ?? '')} />
}
