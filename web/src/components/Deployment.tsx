import { useEffect, useState } from 'react'
import {
  ArrowUp,
  Check,
  ChevronRight,
  Crown,
  Diamond,
  LockKeyhole,
  PanelTop,
  RotateCcw,
  RotateCw,
  Shield,
  Sun,
  Timer,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import type { Room } from '../model'
import type { Side, Unit } from '../../../src/match'
import { label, type Point } from '../../../src/optics'
import { Avatar } from './Journal'
import { pairedModels } from '../models'

const icons = { source: Sun, core: Crown, shield: Shield, mirror: PanelTop, prism: Diamond }
const turns = ['rotate-0', 'rotate-90', 'rotate-180', '-rotate-90']
const diagonal = ['rotate-45', 'rotate-135', '-rotate-135', '-rotate-45']
const axes = ['↑', '→', '↓', '←']
const corners = ['↗', '↘', '↙', '↖']

function allowed(u: Unit, cell: Point) {
  const depth = u.side === 'human' ? cell[1] : 9 - cell[1]
  if (u.role === 'source') return false
  return depth >= 0 && depth < (u.role === 'core' ? 2 : 5)
}
function rotate(u: Unit, delta: number) {
  if (u.role === 'source') return u.facing ^ 1
  if (u.role === 'core') return u.facing
  return (u.facing + delta + 4) % 4
}
function Piece({ unit: u }: { unit: Unit }) {
  const Icon = icons[u.role]
  const slant = u.role === 'mirror' || u.role === 'prism'
  const angle = (slant ? diagonal : turns)[u.facing]
  return (
    <span className="relative grid place-items-center size-full">
      <Icon
        className={
          'size-[54%] ' + (u.role === 'core' ? 'text-gold fill-gold/20' : u.role === 'prism' ? '' : angle)
        }
        strokeWidth={1.8}
      />
      {u.role !== 'core' && (
        <span className={'absolute inset-0 flex flex-col justify-between items-center ' + angle}>
          <ArrowUp className="size-[25%]" strokeWidth={3} />
          {u.role === 'prism' && <ArrowUp className="size-[25%] rotate-180" strokeWidth={3} />}
        </span>
      )}
    </span>
  )
}
interface Props {
  room: Room
  pending: boolean
  confirm: (units: Unit[]) => void
}
export function Deployment({ room, pending, confirm }: Props) {
  const t = useTranslations()
  const phase = room.deployment!
  const { side, locked, deadline } = phase
  const [now, setNow] = useState(Date.now)
  const [draft, setDraft] = useState<Unit[] | null>(null)
  const units = draft ?? phase.units ?? []
  const [selected, select] = useState('')
  const current = units.find((u) => u.id === selected)
  const facing = current ? (current.facing + (side === 'orc' ? 2 : 0)) % 4 : 0
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000))
  const readOnly = !side || locked[side] || !seconds || pending
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [])
  const columns = Array.from({ length: 10 }, (_, i) => (side === 'orc' ? 9 - i : i))
  const rows = side === 'orc' ? [5, 6, 7, 8, 9] : [4, 3, 2, 1, 0]
  function turn(delta: number) {
    if (!current || readOnly) return
    setDraft(units.map((u) => (u === current ? { ...u, facing: rotate(u, delta) } : u)))
  }
  function selectCell(cell: Point, other?: Unit) {
    if (readOnly) return
    if (current && current === other) {
      select('')
      return
    }
    if (!current || !allowed(current, cell) || (other && !allowed(other, current.at))) {
      select(other?.id ?? '')
      return
    }
    setDraft(
      units.map((u) => (u === current ? { ...u, at: cell } : u === other ? { ...u, at: current.at } : u)),
    )
    select('')
  }
  function status(team: Side) {
    return (
      <div className={'row gap-2 text-xs sm:text-sm ' + (team === 'human' ? 'text-human' : 'text-orc')}>
        {locked[team] ? <Check size={15} /> : <Timer size={15} />}
        <b>{t(`Arena.${room.heroes?.[team]?.race ?? team}`)}</b> ·{' '}
        {t(locked[team] ? 'Deploy.locked' : 'Deploy.editing')}
      </div>
    )
  }
  // Spectators see nothing of the hidden armies, so the commanders face each other while they deploy.
  function commander(team: Side) {
    const orc = team === 'orc'
    const hero = room.heroes?.[team] ?? { race: team, portrait: orc ? 1 : 0 }
    const engine = [room.clients?.[team], pairedModels(room)?.[team]].filter(Boolean).join(' · ')
    return (
      <div
        className={
          'flex flex-col sm:flex-row items-center gap-3 sm:gap-5 min-w-0 text-center ' +
          (orc ? 'sm:flex-row-reverse sm:text-right text-orc' : 'sm:text-left text-human')
        }
      >
        <span className="commander-portrait deploy-portrait shrink-0">
          <Avatar side={team} hero={hero} mood={locked[team] ? 'neutral' : 'thinking'} big />
        </span>
        <div className="grid gap-1 min-w-0 max-w-full">
          <strong className="truncate text-ink font-extrabold text-sm sm:text-xl">{room.agents[team]}</strong>
          <span className="cap">{t(`Arena.${hero.race}`)}</span>
          {engine && <span className="hidden sm:block truncate text-xs font-semibold text-muted">{engine}</span>}
          <span
            className={
              'row gap-1.5 text-xs sm:text-sm font-semibold justify-center ' +
              (orc ? 'sm:justify-end' : 'sm:justify-start')
            }
          >
            {locked[team] ? <Check size={15} /> : <Timer size={15} />}
            {t(locked[team] ? 'Deploy.locked' : 'Deploy.editing')}
          </span>
        </div>
      </div>
    )
  }
  return (
    <main className="mountains min-h-[calc(100dvh-54px)] flex items-center p-3 sm:p-7">
      <div className="w-full max-w-[1120px] mx-auto grid gap-5">
        <div className="row justify-between">
          <div>
            <div className="cap text-gold mb-1">
              {t(`Arena.${room.arenaMap ?? 'byOpener'}`)}　/　{t('Arena.game', { number: room.game })}　/　
              {t('Deploy.tactical')}
            </div>
            <h1 className="text-xl sm:text-3xl font-extrabold">
              {t(!side ? 'Deploy.watch' : locked[side] ? 'Deploy.standby' : 'Deploy.title')}
            </h1>
          </div>
          <span
            className={
              'row gap-2 font-mono text-xl sm:text-3xl ' + (seconds <= 15 ? 'text-orc' : 'text-gold')
            }
            aria-label={t('Deploy.clock')}
          >
            <Timer size={20} />
            {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
          </span>
        </div>
        <div className="panel rounded-xl border border-edge">
          <div className="row scorebar justify-between py-4 px-3 sm:px-6">
            {status('human')}
            {status('orc')}
          </div>
          {side ? (
            <div className="grid desk:grid-cols-[1fr_320px]">
              <div className="p-2 sm:p-6 flex flex-col justify-center">
                <div className="row gap-2 text-muted text-xs sm:text-sm mb-4">
                  <LockKeyhole size={15} className="text-gold" />
                  {t('Deploy.secret')}
                </div>
                <div
                  aria-label={t('Deploy.board')}
                  className="grid grid-cols-[16px_repeat(10,minmax(0,1fr))] sm:gap-1 gap-0.5 font-mono text-muted text-xs"
                >
                  {rows.map((y) => (
                    <div className="contents" key={y}>
                      <span className="grid place-items-center">{y + 1}</span>
                      {columns.map((x) => {
                        const at: Point = [x, y]
                        const occupant = units.find((u) => u.at[0] === x && u.at[1] === y)
                        const chosen = occupant?.id === selected
                        const target =
                          current &&
                          !chosen &&
                          allowed(current, at) &&
                          (!occupant || allowed(occupant, current.at))
                        const name =
                          label(at) + ' · ' + (occupant ? t(`Deploy.${occupant.role}`) : t('Deploy.empty'))
                        return (
                          <button
                            key={x}
                            data-cell={label(at)}
                            title={name}
                            aria-label={name}
                            aria-pressed={chosen}
                            className={
                              'rounded-[4px] sm:rounded-lg aspect-square border relative disabled:opacity-100 hover:enabled:border-gold ' +
                              (chosen
                                ? 'bg-gold/20 border-gold text-gold'
                                : occupant
                                  ? side === 'human'
                                    ? 'text-human bg-[#17344e] border-human/60'
                                    : 'text-orc bg-[#462722] border-orc/60'
                                  : target
                                    ? 'bg-gold/10 border-gold/60'
                                    : (x + y) % 2
                                      ? 'bg-[#223144] border-edge'
                                      : 'bg-[#192431] border-edge')
                            }
                            onClick={() => selectCell(at, occupant)}
                            disabled={readOnly || (!occupant && !target)}
                          >
                            {occupant && (
                              <span
                                className={side === 'orc' ? 'block size-full rotate-180' : 'block size-full'}
                              >
                                <Piece unit={occupant} />
                              </span>
                            )}
                          </button>
                        )
                      })}
                    </div>
                  ))}
                  <span />
                  {columns.map((x) => (
                    <span className="text-center pt-1" key={x}>
                      {String.fromCharCode(65 + x)}
                    </span>
                  ))}
                </div>
                {!locked[side] && (
                  <p className="text-muted mt-3 text-xs sm:text-sm">{t('Deploy.instructions')}</p>
                )}
              </div>
              <div className="p-4 sm:p-6 border-t desk:border-t-0 desk:border-l border-edge grid gap-4 content-center bg-[#131e2b]">
                {locked[side] ? (
                  <div className="row gap-3 text-lg text-gold font-bold">
                    <Check size={18} />
                    {t('Deploy.locked')}
                  </div>
                ) : (
                  <>
                    <p className="cap text-muted">{t(current ? 'Deploy.selected' : 'Deploy.board')}</p>
                    <div className="row gap-3 text-lg font-bold">
                      {current ? (
                        <>
                          <span className="text-gold font-mono">{label(current.at)}</span>
                          {t(`Deploy.${current.role}`)}
                          <span className="ml-auto text-gold text-xl">
                            {current.role === 'core'
                              ? ''
                              : current.role === 'mirror' || current.role === 'prism'
                                ? corners[facing]
                                : axes[facing]}
                          </span>
                        </>
                      ) : (
                        t('Deploy.choose')
                      )}
                    </div>
                    <div className="row gap-2">
                      {[-1, 1].map((d) => (
                        <button
                          key={d}
                          className="control flex-1 px-1"
                          aria-label={t(d === 1 ? 'Log.right' : 'Log.left')}
                          title={t(d === 1 ? 'Log.right' : 'Log.left')}
                          disabled={readOnly || !current || current.role === 'core'}
                          onClick={() => turn(d)}
                        >
                          {d === 1 ? <RotateCw size={18} /> : <RotateCcw size={18} />}
                        </button>
                      ))}
                      <button
                        className="control"
                        disabled={!draft || readOnly}
                        onClick={() => {
                          setDraft(null)
                          select('')
                        }}
                      >
                        {t('Deploy.reset')}
                      </button>
                    </div>
                    <p className="text-muted">{t('Deploy.limit')}</p>
                    <p className="text-muted text-xs">{t('Deploy.timeout')}</p>
                    <button
                      id="confirm-deployment"
                      className="control primary h-12"
                      onClick={() => confirm(units)}
                      disabled={readOnly}
                    >
                      {t('Deploy.confirm')}
                      <ChevronRight size={18} />
                    </button>
                  </>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3 sm:gap-8 px-3 py-8 sm:px-10 sm:py-12">
              {commander('human')}
              <div className="grid gap-3 place-items-center text-center text-sm text-muted">
                <LockKeyhole size={28} className="text-gold" />
                <span className="hidden sm:block max-w-40">{t('Deploy.watch')}</span>
              </div>
              {commander('orc')}
            </div>
          )}
        </div>
      </div>
    </main>
  )
}
