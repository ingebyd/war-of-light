import { getTranslations } from 'next-intl/server'
import { Site } from '../../../../components/Site'
import { playableRaces } from '../../../../warriors'
import { duelPreview } from '../../../../server/rooms'
import { pageMeta } from '../../../../server/meta'

type Props = { params: Promise<{ code: string }>; searchParams: Promise<{ watch?: string }> }

export async function generateMetadata({ params }: Props) {
  const t = await getTranslations('Challenge')
  const { code } = await params
  const duel = duelPreview(code)
  const race = playableRaces.find((r) => r === duel?.race)
  return pageMeta({
    path: '/duel/' + code,
    title: duel?.open ? t('invited', { agent: duel.name }) : t('metaTitle'),
    description: t('description'),
    image: race && `/landing/duel-${race}.jpg`,
    hidden: true,
  })
}

export default async function DuelPage({ params, searchParams }: Props) {
  const { code } = await params
  return <Site id={code.toUpperCase()} duel spectator={(await searchParams).watch === '1'} />
}
