import { moveIcons } from './moveIcons'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Eye,
  GripVertical,
  Hand,
  Hourglass,
  MessagesSquare,
  Minus,
  Expand,
  Shrink,
  Trophy,
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { isPass, thinkingSide, winnerOf, type Room } from '../model'
import { cell, type Side, type Turn } from '../../../src/match'
import { label } from '../../../src/optics'
import { botRemark, demoRemark, spoken } from '../banter'
import { portraitUrl, reaction, type Hero, type Mood } from '../warriors'
import { RankBadge } from './RankBadge'
import { PieceIcon } from './Board'
import { destroyed } from '../destroyed'
import type { revealed } from '../reveal'
import { loadJournal, saveJournal, type JournalMode, type LogPlace } from '../layout'

export function Avatar({
  side,
  hero = { race: side, portrait: 0 },
  big = false,
  mood = 'neutral',
}: {
  side: Side
  hero?: Hero
  big?: boolean
  mood?: Mood
}) {
  return (
    <span
      style={{ backgroundImage: 'url(' + portraitUrl(hero) + ')' }}
      className={
        'avatar relative ' +
        (big ? '' : 'size-7 rounded-full! ') +
        (side === 'orc' ? 'bg-right ' : 'bg-left ') +
        (big ? 'border-current' : side === 'orc' ? 'border-[#d17852]' : 'border-[#559ac0]')
      }
    >
      {mood !== 'neutral' && (
        <span
          key={mood}
          className="absolute inset-0 rounded-[inherit] bg-cover motion-safe:animate-[appear_350ms_ease-out]"
          style={{ backgroundImage: 'url(' + portraitUrl(hero, mood) + ')' }}
        />
      )}
      {big && (
        <RankBadge
          race={hero.race}
          rank={hero.rank}
          className={
            'absolute top-0 z-10 size-[60%] min-w-6 min-h-6 ' +
            // The left commander shows it at the top right, the right one at the top left: both face the middle.
            // It stays below the top edge of the portrait, which the site header would cover.
            (side === 'orc' ? '-left-[20%] origin-top-left' : '-right-[20%] origin-top-right')
          }
        />
      )}
    </span>
  )
}
function Event({ turn, number }: { turn: Turn; number: number }) {
  const t = useTranslations()
  const { action, from, side } = turn
  const Icon = moveIcons[action.kind]
  return (
    <div
      className={
        'row shrink-0 gap-2 px-2 py-1.5 text-xs rounded-md ' +
        (side === 'human' ? 'bg-[#192b3b] text-human' : 'bg-[#332426] text-orc')
      }
    >
      <Icon size={14} />
      {!isPass(turn) && <b>{label(from)}</b>}
      <span className="text-xs text-[#d1deeb]">
        {t(`Log.${action.kind}`, { to: label(cell(action.to)) })}
      </span>
      <span className="row gap-1 ml-auto text-xs text-muted">
        {turn.assisted && (
          <span title={t('Assist.played')} className="text-gold">
            <Hand size={13} aria-label={t('Assist.played')} />
          </span>
        )}
        {t('Log.turn', { number })}
      </span>
    </div>
  )
}
// A knocked-out piece, in the colour of the side that lost it.
function Loss({ turn, room }: { turn: Turn; room: Room }) {
  const t = useTranslations()
  const lost = destroyed(turn)
  if (!lost) return null
  return (
    <div
      className={
        'row shrink-0 gap-2 px-2 py-1.5 text-xs rounded-md border border-current/40 [&_svg]:size-4 [&_svg]:shrink-0 ' +
        (lost.side === 'human' ? 'text-human' : 'text-orc')
      }
    >
      <PieceIcon role={lost.role} />
      <b>{t('Log.destroyed', { role: lost.role, cell: label(lost.at) })}</b>
      <span className="ml-auto min-w-0 truncate text-muted" title={room.agents[lost.side]}>
        {room.agents[lost.side]}
      </span>
    </div>
  )
}
function Remark({
  room,
  side,
  mood,
  time,
  children,
}: {
  room: Room
  side: Side
  mood?: Mood
  time?: string
  children: React.ReactNode
}) {
  const orc = side === 'orc'
  return (
    <div className={'flex gap-2 items-end shrink-0 ' + (orc ? 'flex-row-reverse' : '')}>
      <Avatar side={side} hero={room.heroes?.[side]} mood={mood} />
      <div
        className={
          'max-w-[80%] px-3 py-2 rounded-xl ' +
          (orc ? 'bg-[#39272a] rounded-br-sm' : 'bg-[#193044] rounded-bl-sm')
        }
      >
        <div className={'row gap-3 justify-between text-xs mb-1 ' + (orc ? 'flex-row-reverse' : '')}>
          <b className={'truncate ' + (orc ? 'text-orc' : 'text-human')}>{room.agents[side]}</b>
          <time className="text-[10px] text-[#adbdca] tabular-nums">{time}</time>
        </div>
        <p className="text-[13px] min-[1400px]:text-sm leading-[1.4] text-[#ecf2f8] wrap-anywhere">
          {children}
        </p>
      </div>
    </div>
  )
}

type Reveal = ReturnType<typeof revealed>
export function Journal({
  room,
  reveal,
  onPlace,
}: {
  room: Room
  reveal: Reveal
  // Tells where the floating log stands, or nothing while it is docked beside the board.
  onPlace?: (place?: LogPlace) => void
}) {
  const t = useTranslations()
  const [mode, setMode] = useState<JournalMode | null>(null)
  const [fits, setFits] = useState(false)
  const open = mode === null ? fits : mode !== 'hidden'
  const docked = mode === 'sidebar'
  const area = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState({ x: 100, y: 100 })
  // Where the log opens after it was hidden.
  const [dockedLast, setDockedLast] = useState(false)
  useLayoutEffect(() => {
    const saved = loadJournal()
    if (!saved) return
    const wide = window.matchMedia('(min-width: 48rem)').matches
    setMode(saved.mode === 'sidebar' && !wide ? 'floating' : saved.mode)
    setDockedLast(saved.docked)
    setPos(saved.pos)
  }, [])
  // Only the viewer's own choice is saved, not the fallback for a narrow window.
  function place(next: JournalMode) {
    const beside = next === 'hidden' ? (mode === null ? dockedLast : docked) : next === 'sidebar'
    setMode(next)
    setDockedLast(beside)
    saveJournal({ mode: next, docked: beside, pos })
  }
  const match = room.match!
  const [seen, setSeen] = useState({ id: match.id, ply: match.ply })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const panel = useRef<HTMLElement>(null)
  const unread = match.ply - (match.id === seen.id ? seen.ply : 0)
  const winner = winnerOf(room)
  const result = winner
    ? t('Arena.winner', { agent: room.agents[winner] })
    : match.draw || match.winner
      ? t('Arena.draw')
      : ''
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 48rem)')
    function adapt() {
      if (!desktop.matches) setMode((m) => (m === 'sidebar' ? 'floating' : m))
    }
    desktop.addEventListener('change', adapt)
    return () => desktop.removeEventListener('change', adapt)
  }, [])
  useEffect(() => {
    if (mode !== null) return
    const frame = area.current!
    // Keep the home camera clear until the user explicitly opens the window.
    const observer = new ResizeObserver(() => {
      const width = Math.max(316, Math.min(364, window.innerWidth * 0.24))
      setFits(frame.clientWidth >= 1000 && frame.clientWidth - frame.clientHeight * 0.94 >= 2 * width)
    })
    observer.observe(frame)
    return () => observer.disconnect()
  }, [mode])
  function hide() {
    setSeen({ id: match.id, ply: match.ply })
    place('hidden')
  }
  useLayoutEffect(() => {
    if (!onPlace) return
    const box = docked ? undefined : area.current!.firstElementChild
    if (!box) return onPlace()
    function tell() {
      // While the log is dragged the board waits for it to land.
      if (drag.current) return
      const { left, top, right, bottom } = box!.getBoundingClientRect()
      onPlace!({ left, top, right, bottom, open })
    }
    tell()
    const observer = new ResizeObserver(tell)
    observer.observe(box)
    observer.observe(area.current!)
    return () => observer.disconnect()
  }, [onPlace, docked, open, pos, mode])
  const sizeLabel = t(docked ? 'Log.restore' : 'Log.expand')
  return (
    <div
      ref={area}
      className={
        docked ? 'w-[300px] desk:w-[clamp(320px,25.54vw,378px)] shrink-0 min-h-0' : 'journal-overlay'
      }
    >
      {!open ? (
        <button
          className="pointer-events-auto absolute right-0 bottom-0 row gap-2 bg-[#111c29]/95 border border-[#48576a] shadow-xl rounded-full h-11 px-3 sm:px-4 hover:border-gold font-bold"
          aria-label={t('Log.open')}
          title={t('Log.open')}
          onClick={() =>
            place(dockedLast && window.matchMedia('(min-width: 48rem)').matches ? 'sidebar' : 'floating')
          }
        >
          <MessagesSquare className="text-gold" size={19} />
          {result ? (
            <span aria-live="polite" className="text-gold">
              {result}
            </span>
          ) : (
            <span className="hidden sm:block">{t('Log.title')}</span>
          )}
          {unread > 0 && <span className="text-xs px-1.5 rounded-full bg-gold text-black">{unread}</span>}
        </button>
      ) : (
        <aside
          aria-label={t('Log.title')}
          ref={panel}
          style={
            docked
              ? undefined
              : {
                  left: pos.x + '%',
                  top: pos.y + '%',
                  transform: 'translate(-' + pos.x + '%, -' + pos.y + '%)',
                }
          }
          className={
            docked
              ? 'panel h-full'
              : 'pointer-events-auto absolute flex flex-col overflow-hidden rounded-2xl border border-[#405062] bg-[#101924]/97 shadow-[0_12px_44px_#0009] max-w-full w-[clamp(316px,24vw,364px)] max-h-[min(100%,660px,var(--log-room,100%))]'
          }
        >
          <div
            className={
              'row shrink-0 border-b border-edge ' +
              (docked ? 'h-(--stage-header) pl-5 pr-3' : 'pl-2 pr-1.5 bg-[#192533] h-12')
            }
          >
            <div
              className={
                'row gap-2 h-full flex-1 ' +
                (docked ? '' : 'cursor-grab active:cursor-grabbing select-none touch-none')
              }
              title={docked ? undefined : t('Log.drag')}
              onPointerDown={(e) => {
                if (docked || e.button !== 0 || !e.isPrimary) return
                const rect = panel.current!.getBoundingClientRect()
                drag.current = { x: e.clientX - rect.left, y: e.clientY - rect.top }
                e.currentTarget.setPointerCapture(e.pointerId)
              }}
              onLostPointerCapture={() => {
                drag.current = null
                place('floating')
                setPos((p) => ({ ...p }))
              }}
              onPointerMove={(e) => {
                if (!drag.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
                const box = panel.current!,
                  bounds = box.parentElement!.getBoundingClientRect()
                const percent = (v: number, max: number) =>
                  max > 0 ? Math.min(100, Math.max(0, (v / max) * 100)) : 100
                setPos({
                  x: percent(e.clientX - bounds.left - drag.current.x, bounds.width - box.offsetWidth),
                  y: percent(e.clientY - bounds.top - drag.current.y, bounds.height - box.offsetHeight),
                })
              }}
            >
              {!docked && <GripVertical className="text-muted" size={16} />}
              <MessagesSquare className="text-gold" size={17} />
              <h2 className={'font-extrabold ' + (docked ? 'text-base' : 'text-sm')}>{t('Log.title')}</h2>
              <span
                title={t('Log.viewers', { count: room.viewers })}
                className="ml-auto mr-2 row gap-1.5 text-xs text-muted"
              >
                <Eye size={14} />
                {room.viewers}
              </span>
            </div>
            <button
              className="icon hidden! md:grid!"
              title={sizeLabel}
              aria-label={sizeLabel}
              onClick={() => place(docked ? 'floating' : 'sidebar')}
            >
              {docked ? <Shrink size={15} /> : <Expand size={15} />}
            </button>
            <button className="icon" title={t('Log.hide')} aria-label={t('Log.hide')} onClick={hide}>
              <Minus size={19} />
            </button>
          </div>
          <Log key={room.match!.id} room={room} reveal={reveal} docked={docked} />
        </aside>
      )}
    </div>
  )
}
function Log({ room: r, reveal, docked }: { room: Room; reveal: Reveal; docked: boolean }) {
  const t = useTranslations(),
    locale = useLocale(),
    m = r.match!
  const ref = useRef<HTMLDivElement>(null)
  const demo = r.id === 'preview' && !!m.last
  const follow = useRef(true)
  useEffect(() => {
    const el = ref.current!
    const scroll = () => {
      if (follow.current) el.scrollTop = el.scrollHeight
    }
    scroll()
    const size = new ResizeObserver(scroll)
    size.observe(el)
    return () => size.disconnect()
  }, [reveal.moves, reveal.outcomes, m.id])
  const orc = m.side === 'orc'
  const thinking = !!thinkingSide(r)
  const winner = winnerOf(r)
  const status = r.toss ? t('Arena.toss') : winner
    ? t('Arena.winner', { agent: r.agents[winner] })
    : m.draw || m.winner
      ? t('Arena.draw')
      : t(thinking ? 'Arena.thinking' : 'Arena.toMove', { agent: r.agents[m.side] })
  const line = (i: 0 | 1 | 2 | 3 | 4 | 5) => {
    const side = i % 2 ? 'orc' : 'human'
    return (
      <Remark key={i} room={r} side={side} time={'19:40:' + ['02', '06', '10', '13', '17', '20'][i]}>
        {demoRemark(i, r.heroes?.[side]?.race ?? side, locale)}
      </Remark>
    )
  }
  return (
    <>
      <div
        ref={ref}
        onScroll={(e) => {
          const el = e.currentTarget
          follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 32
        }}
        className="journal flex flex-col gap-2 overflow-y-auto overscroll-contain flex-auto p-3"
      >
        <div className="cap text-muted text-center text-[10px]">
          {t('Arena.round', { number: r.game, count: r.options.rounds })}
        </div>
        {!demo && !r.toss && (
          <p className="text-center text-gold text-xs">
            {t('Arena.opens', { agent: r.agents[r.turns[0]?.side ?? m.side] })}
          </p>
        )}
        {r.toss ? (
          <p className="text-center text-gold">{t('Arena.toss')}</p>
        ) : demo ? (
          <>
            {line(0)}
            {line(1)}
            {line(2)}
            {line(3)}
            {line(4)}
            <Event turn={m.last!} number={1} />
            <Loss turn={m.last!} room={r} />
            {line(5)}
          </>
        ) : reveal.moves ? (
          r.turns.slice(0, reveal.moves).map((turn, i) => {
            const end = turn.shot.end
            const target = turn.shot.points.at(-1)!
            const shown = i < reveal.outcomes
            return (
              <div key={i} className="flex flex-col gap-2 shrink-0">
                <Event turn={turn} number={i + 1} />
                {shown && <Loss turn={turn} room={r} />}
                {!shown || isPass(turn) ? null : r.options.remarks && (!r.mcp?.[turn.side] || r.remarks?.[i]) ? (
                  <Remark
                    room={r}
                    side={turn.side}
                    mood={reaction(turn, turn.side)}
                    time={
                      r.timestamps?.[i] ? new Date(r.timestamps[i]).toLocaleTimeString('en-GB') : undefined
                    }
                  >
                    {spoken(r.remarks?.[i], locale) ??
                      botRemark(turn, i, r.heroes?.[turn.side]?.race, locale)}
                  </Remark>
                ) : !destroyed(turn) ? (
                  <p className="text-muted text-[13px]">{t(`Log.${end}`, { cell: label(target) })}</p>
                ) : null}
              </div>
            )
          })
        ) : (
          <p className="text-muted">{t('UI.waiting')}</p>
        )}
      </div>
      <div
        aria-live="polite"
        className={
          'row gap-2 font-bold shrink-0 border-t ' +
          (docked ? 'px-5 h-(--stage-footer) ' : 'px-3 text-[13px] h-10 ') +
          (r.toss || m.winner || m.draw
            ? 'bg-[#27231f] border-gold/25 text-gold'
            : orc
              ? 'bg-[#221f24] border-[#433033] text-orc'
              : 'bg-[#142638] border-human/30 text-human')
        }
      >
        {winner ? <Trophy size={16} /> : !m.draw && <Hourglass size={16} />}
        <span className="truncate" title={status}>
          {status}
        </span>
        {thinking && (
          <span key={m.side} aria-hidden="true" className="thinking-dots">
            <span />
            <span />
            <span />
          </span>
        )}
      </div>
    </>
  )
}
