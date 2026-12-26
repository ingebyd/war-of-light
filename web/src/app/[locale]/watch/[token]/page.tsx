import { getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import { watchToken } from '../../../../battleCode'
import { Site } from '../../../../components/Site'
import { playableRaces } from '../../../../warriors'
import { watchPreview } from '../../../../server/rooms'
import { pageMeta } from '../../../../server/meta'

type Props = { params: Promise<{ token: string }> }

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations('Watch')
  const { token } = await params
  const battle = watchPreview(token)
  const race = playableRaces.find((r) => r === battle?.race)
  return pageMeta({
    path: '/watch/' + token,
    title: battle?.orc ? t('title', { human: battle.human, orc: battle.orc }) : t('metaTitle'),
    description: t('description'),
    image: race && `/landing/duel-${race}.jpg`,
    hidden: true,
  })
}

// A read-only link to a battle. The token never lets the visitor take a seat.
export default async function WatchPage({ params }: Props) {
  // Only a real spectator token: a battle code or room id here would act as an invitation.
  const token = watchToken((await params).token)
  if (!token) notFound()
  return <Site id={token} duel spectator />
}
