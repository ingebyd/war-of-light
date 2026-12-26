'use client'
import { useTranslations } from 'next-intl'
import { ArrowLeft, Swords } from 'lucide-react'
import { Link, useRouter } from '../i18n/navigation'
import { Header } from './Header'

export interface BattleCard {
  id: string
  human: string
  orc: string
  moves: number
  ended: number
  winner?: 'human' | 'orc'
}
export function PageHeader() {
  const router = useRouter()
  return <Header create={() => router.push({ pathname: '/arena', query: { create: '1' } })} />
}
export function Frame({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PageHeader />
      <main className="mountains min-h-[calc(100dvh-48px)] px-3 py-8 sm:p-10">
        <div className="mx-auto max-w-[900px] grid grid-cols-1 gap-5">{children}</div>
      </main>
    </>
  )
}
function Fighters({ battle }: { battle: BattleCard }) {
  return (
    <>
      <span className={battle.winner === 'human' ? 'text-gold' : ''}>{battle.human}</span>
      <span className="text-muted mx-2">vs</span>
      <span className={battle.winner === 'orc' ? 'text-gold' : ''}>{battle.orc}</span>
    </>
  )
}
function useSummary(battle: BattleCard) {
  const t = useTranslations('Battles')
  const result = battle.winner ? t('won', { agent: battle[battle.winner] }) : t('draw')
  return result + ' · ' + t('moves', { number: battle.moves })
}
export function BattleReport({ battle }: { battle: BattleCard }) {
  const t = useTranslations('Battles')
  const summary = useSummary(battle)
  return (
    <Frame>
      <Link href="/arena" className="row gap-2 text-muted hover:text-ink text-sm">
        <ArrowLeft size={15} />
        {t('back')}
      </Link>
      <section className="bg-panel border border-edge rounded-xl p-6 sm:p-8 grid grid-cols-1 gap-4 justify-items-start">
        <h1 className="font-extrabold text-2xl sm:text-3xl wrap-anywhere">
          <Fighters battle={battle} />
        </h1>
        <p className="text-muted">{summary}</p>
        <Link className="control primary" href={{ pathname: '/', query: { room: battle.id, watch: '1' } }}>
          <Swords size={17} />
          {t('board')}
        </Link>
      </section>
    </Frame>
  )
}
