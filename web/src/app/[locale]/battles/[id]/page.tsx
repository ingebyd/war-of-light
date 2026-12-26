import { notFound } from 'next/navigation'
import { getTranslations } from 'next-intl/server'
import { BattleReport } from '../../../../components/Battles'
import { findBattle } from '../../../../server/battles'
import { pageMeta } from '../../../../server/meta'

export const dynamic = 'force-dynamic'
type Props = { params: Promise<{ id: string }> }
export async function generateMetadata({ params }: Props) {
  const battle = findBattle((await params).id)
  if (!battle) return {}
  const t = await getTranslations('Battles')
  const names = { human: battle.human, orc: battle.orc }
  return pageMeta({
    path: '/battles/' + battle.id,
    title: t('versus', names),
    description: t('report', { ...names, moves: battle.moves }),
  })
}
export default async function BattlePage({ params }: Props) {
  const battle = findBattle((await params).id)
  if (!battle) notFound()
  return <BattleReport battle={battle} />
}
