import type { GroveSource } from '../../../src/groveSource'
import { armyRaces, type ArmyRace } from '../../../src/armyRaces'
import { CastButtons } from './CastButtons'
import { playThroughSilentMode } from '../../../src/battleAudio'
import { prepareTicks, tick } from '../tick'
import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react'
import {
  Box,
  Check,
  ChessPawn,
  Copy,
  RotateCcw,
  Grid3X3,
  Focus,
  Clock3,
  Flag,
  Handshake,
  Hand,
  Link2,
  Maximize,
  Minimize,
  Settings,
  Timer,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { useLocale, useTranslations } from 'next-intl'
import { getPathname } from '../i18n/navigation'
import { roomRequest } from '../model'
import { watchToken } from '../battleCode'
import { Live, Modal } from './Header'
import { Board, PieceIcon } from './Board'
import { pairs, rows, type GalleryView } from '../gallery'
import { battleMusic } from '../battleMusic'
import type { ArenaMap } from '../../../src/arenaMap'
import type { Room } from '../model'
import { cell, type Side, type Action, type Match, type Turn } from '../../../src/match'
import { label } from '../../../src/optics'
import { reaction } from '../warriors'
import { Avatar, Journal } from './Journal'
import { Outcome } from './Outcome'
import { Toss } from './Toss'
import { pairedModels } from '../models'
import { loadTop, saveTop, type LogPlace } from '../layout'
import { revealed } from '../reveal'
import opening from '../opening'

function clock(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000))
  return [Math.floor(seconds / 60), seconds % 60].map((n) => String(n).padStart(2, '0')).join(':')
}
// Every army starts with the same classic set, which the engine enforces, so a loss is
// the gap between that set and what is left on the board.
const roles = ['shield', 'prism', 'mirror', 'core', 'source'] as const
const startingArmy = Object.fromEntries(
  roles.map((role) => [role, opening.units.filter((u) => u.side === 'human' && u.role === role).length]),
) as Record<(typeof roles)[number], number>
function losses(m: Match, side: Side) {
  return roles
    .map((role) => ({ role, count: startingArmy[role] - m.units.filter((u) => u.side === side && u.role === role).length }))
    .filter((l) => l.count > 0)
}
function Score({ room: r, hit, volume = 0 }: { room: Room; hit?: Match; volume?: number }) {
  const races = armyRaces(r.heroes)
  const t = useTranslations()
  const [now, setNow] = useState(Date.now)
  const m = r.match!
  useEffect(() => {
    if (!r.since || r.status !== 'playing') return
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [r.since, r.status])
  const running = !r.toss && !r.placing && r.status === 'playing' && !m.draw && !m.winner
  const elapsed = running && r.since ? Math.max(0, now - r.since) : 0
  // Each side keeps its own round clock. The move limit runs inside it.
  const limit = (r.options.moveLimit ?? 0) * 60000
  // One tick a second through the last ten seconds of the move, swelling to the end.
  // -1 while no move clock runs. 0 means the time is out: one final strike, then the turn passes.
  const second = running && limit ? Math.max(0, Math.ceil((limit - elapsed) / 1000)) : -1
  useEffect(() => {
    if (second >= 1 && second <= 15) prepareTicks(volume)
    if (second >= 0 && second <= 10) tick(volume, second)
  }, [second, volume])
  function player(side: Side) {
    const orc = side === 'orc',
      active = !r.toss && !r.placing && r.status === 'playing' && m.side === side && !m.draw && !m.winner
    // The side's own round clock, and the time of its move: running for the side to move,
    // the full limit for the other. Without a move limit the round clock is the big number.
    const round = r.time[side] - (active ? elapsed : 0)
    const time = limit ? (active ? limit - elapsed : limit) : round
    const fraction = Math.max(0, Math.min(1, limit ? time / limit : round / (r.options.minutes * 60000)))
    const Icon = active ? Timer : Clock3
    const lost = losses(m, side).reduce((sum, l) => sum + l.count, 0)
    const hero = r.heroes?.[side] ?? { race: side, portrait: 0 }
    const client = r.clients?.[side]
    const model = pairedModels(r)?.[side]
    const engine = [client, model].filter(Boolean).join(' · ')
    const reported = model ? t('Arena.modelReported', { model }) : ''
    const mood = m.winner
      ? m.winner === side
        ? 'win'
        : 'loss'
      : m.draw
        ? 'neutral'
        : hit?.id === m.id && hit.ply === m.ply && hit.last
          ? reaction(hit.last, side)
          : active
            ? 'thinking'
            : 'neutral'
    return (
      <div
        className={
          'row commander-side flex-1 h-full ' +
          'relative min-w-0 ' +
          (orc ? 'flex-row-reverse text-orc' : 'text-human')
        }
      >
        {active && (
          <span
            aria-hidden="true"
            className={
              'absolute bottom-0 h-[3px] bg-current motion-safe:transition-transform motion-safe:duration-250 motion-safe:ease-linear ' +
              (orc ? 'origin-right left-0 right-(--name-offset)' : 'origin-left left-(--name-offset) right-0')
            }
            style={{ transform: 'scaleX(' + fraction + ')' }}
          />
        )}
        <span
          role="img"
          aria-label={[r.agents[side], t(`Arena.${hero.race}`), client, reported].filter(Boolean).join(' · ')}
          className="commander-portrait absolute flex z-25"
        >
          <Avatar side={side} hero={hero} mood={mood} big />
        </span>
        <div
          className={
            'flex flex-col flex-1 min-w-0 gap-0.5 desk:gap-2 desk:items-center desk:justify-between ' +
            (orc ? 'items-end desk:flex-row-reverse' : 'desk:flex-row')
          }
        >
          <div className={orc ? 'min-w-0 max-w-full text-right' : 'min-w-0 max-w-full'}>
            <strong
              title={[r.agents[side], client, reported].filter(Boolean).join(' · ')}
              className="block truncate max-w-[23vw] desk:max-w-[15vw] text-ink font-extrabold text-[12px] min-[380px]:text-[13px] desk:text-[clamp(15px,1.53vw,18px)] leading-tight"
            >
              {r.agents[side]}
            </strong>
            <div className={'hidden desk:flex items-baseline gap-2 ' + (orc ? 'flex-row-reverse' : '')}>
              <span className="cap">{t(`Arena.${hero.race}`)}</span>
              {engine && (
                <span title={reported || undefined} className="truncate text-xs leading-4 font-semibold text-muted">
                  {engine}
                </span>
              )}
            </div>
          </div>
          <div
            className={
              'row font-mono font-semibold gap-2 text-base desk:text-[clamp(16px,1.53vw,22px)] ' +
              // Mirrored on the orc side: the move time sits nearer the score on both sides.
              (orc ? 'flex-row-reverse ' : '') +
              (!active ? 'desk:text-ink' : '')
            }
          >
            {lost > 0 && (
              <span title={t('Arena.lostPieces', { count: lost })} className="desk:hidden text-[11px] text-muted">
                −{lost}
              </span>
            )}
            {!!limit && (
              <span
                title={t('Setup.clock')}
                className={'row gap-1 text-xs desk:text-sm ' + (round < 30000 ? 'text-orc' : 'text-muted')}
              >
                <span className="sr-only">{t('Setup.clock')}</span>
                {clock(round)}
              </span>
            )}
            <Icon size={17} className={'hidden min-[1150px]:block ' + (!active ? 'text-muted' : '')} />
            <span
              key={active && limit && time < 10000 ? second : 'calm'}
              title={limit ? t('Setup.moveLimit') : undefined}
              style={active && limit && time < 10000 ? ({ '--swell': 1 + (11 - second) * 0.03 } as CSSProperties) : undefined}
              className={
                !active && limit
                  ? 'text-muted'
                  : active && limit && time < 10000
                    ? 'text-orc tick-pulse inline-block'
                    : ''
              }
            >
              {clock(time)}
            </span>
          </div>
        </div>
      </div>
    )
  }
  return (
    <div
      className="row scorebar h-(--stage-header) shrink-0 desk:rounded-t-xl"
      data-left-race={races.human}
      data-right-race={races.orc}
    >
      {player('human')}
      <div className="text-center w-14 min-[380px]:w-[72px] desk:w-[clamp(105px,11vw,158px)]">
        <div className="row justify-center gap-1.5 desk:gap-4 font-extrabold text-[23px] desk:text-[26px] leading-none">
          <span className="text-human">{r.score.human}</span>
          <span className="text-muted text-lg desk:text-[22px]">:</span>
          <span className="text-orc">{r.score.orc}</span>
        </div>
      </div>
      {player('orc')}
    </div>
  )
}
function Missed({
  turn,
  below,
  medals,
  close,
}: {
  turn: Turn
  below: boolean
  medals: boolean
  close: () => void
}) {
  const t = useTranslations()
  const { action, from, side } = turn
  const right = side === 'orc'
  return (
    <div
      role="status"
      className={
        'absolute z-11 row gap-3 w-max rounded-xl border border-gold/50 bg-panel/95 shadow-xl p-3 ' +
        (medals
          ? 'max-w-[min(340px,calc(100%-176px))] ' + (right ? 'right-[88px] ' : 'left-[88px] ')
          : 'max-w-[min(340px,calc(100%-16px))] ' + (right ? 'right-2 sm:right-4 ' : 'left-2 sm:left-4 ')) +
        (below ? 'top-14 sm:top-16' : 'top-2 sm:top-4')
      }
    >
      <Hand size={18} className="shrink-0 text-gold" />
      <div className="min-w-0 text-sm">
        <b className="block text-gold">{t('Assist.missed')}</b>
        {action.kind !== 'pass' && label(from) + ' · '}
        {t(`Log.${action.kind}`, { to: label(cell(action.to)) })}
      </div>
      <button className="icon size-7 shrink-0" onClick={close} aria-label={t('UI.close')}>
        <X size={16} />
      </button>
    </div>
  )
}
export function Arena({
  gallery,
  rootLab = false,
  castLab = false,
  previewMap,
  initialPieces = false,
  hideJournal,
  grove,
  room: r,
  assist,
  pending,
  surrender,
  draw,
}: {
  room: Room
  gallery?: boolean
  rootLab?: boolean
  castLab?: boolean
  previewMap?: ArenaMap
  initialPieces?: boolean
  hideJournal?: boolean
  grove?: GroveSource
  assist?: (move: Action) => void
  pending?: boolean
  surrender?: () => void
  draw?: () => void
}) {
  const t = useTranslations()
  const [yielding, setYielding] = useState(false)
  const demo = r.id === 'preview'
  const locale = useLocale()
  // A read-only link for a third person, shown in a popup so it can be copied by hand
  // when the browser refuses the clipboard. On a spectator page it repeats the page address.
  const [share, setShare] = useState<{ url?: string; state: 'loading' | 'copied' | 'manual' | 'denied' | 'failed' }>()
  const shareText = {
    copied: 'Arena.watchCopied',
    manual: 'Arena.watchManual',
    denied: 'Arena.watchDenied',
    failed: 'Arena.watchFailed',
  } as const
  // The copy button shows a check for a moment after each successful copy.
  const [copiedAt, setCopiedAt] = useState(0)
  useEffect(() => {
    if (!copiedAt) return
    const timer = setTimeout(() => setCopiedAt(0), 2000)
    return () => clearTimeout(timer)
  }, [copiedAt])
  const shareBox = useRef<HTMLDivElement>(null)
  async function copyWatch(url: string) {
    try {
      await navigator.clipboard.writeText(url)
      setShare({ url, state: 'copied' })
      setCopiedAt(Date.now())
    } catch {
      setShare({ url, state: 'manual' })
    }
  }
  async function shareWatch() {
    if (share) return setShare(undefined)
    setShare({ state: 'loading' })
    try {
      const page = watchToken(location.pathname.match(/\/watch\/([^/]+)\/?$/)?.[1] ?? '')
      const token = page ?? (await roomRequest<{ token: string }>(r.id, 'watchLink')).token
      await copyWatch(location.origin + getPathname({ locale, href: '/watch/' + token }))
    } catch (e) {
      setShare({ state: (e as Error).message === '403' ? 'denied' : 'failed' })
    }
  }
  useEffect(() => {
    if (!share) return
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === 'Escape' : !shareBox.current?.contains(e.target as Node))
        setShare(undefined)
    }
    addEventListener('pointerdown', close)
    addEventListener('keydown', close)
    return () => {
      removeEventListener('pointerdown', close)
      removeEventListener('keydown', close)
    }
  }, [share])
  const races = armyRaces(r.heroes)
  const map = previewMap ?? r.arenaMap ?? 'whitePass'
  const boardOnly = previewMap === 'veil' || previewMap === 'grove' || previewMap === 'hollow'
  const score = demo && grove && !previewMap && map !== 'hollow' ? 'grove' : map
  const musicSrc = r.toss || castLab || rootLab ? undefined : battleMusic[score]
  const [binding, setBinding] = useState({ bound: true, replay: false })
  const [castRequest, setCastRequest] = useState<{ race: ArmyRace }>()
  const [pieces, setPieces] = useState(initialPieces)
  const [display, setDisplay] = useState<GalleryView>('all')
  const pickRoot = useCallback((view: GalleryView) => {
    setTop(false)
    setDisplay(view)
  }, [])
  function show(next: GalleryView) {
    cameraMode('free')
    setDisplay(next)
  }
  const [hit, setHit] = useState<Match>()
  // Unlike the flash in the header, this one stays until the next hit.
  const [landed, land] = useState<Match>()
  const onHit = useCallback((match: Match) => {
    setHit(match)
    land(match)
  }, [])
  useEffect(() => {
    if (!hit) return
    const timeout = setTimeout(() => setHit(undefined), 2200)
    return () => clearTimeout(timeout)
  }, [hit])
  // The warrior does not wait for its player. Show the move it made while the player was still choosing.
  const helping = useRef<Match>(undefined)
  const [missed, miss] = useState<Turn>()
  const onHelp = useCallback((match: Match, open: boolean) => {
    if (open) {
      helping.current = match
      miss(undefined)
    } else if (helping.current?.id === match.id && helping.current.ply === match.ply) helping.current = undefined
  }, [])
  useEffect(() => {
    const before = helping.current,
      now = r.match!
    if (!before || (before.id === now.id && before.ply === now.ply)) return
    helping.current = undefined
    const turn = before.id === now.id ? r.turns[before.ply] : undefined
    if (turn && !turn.assisted) miss(turn)
  }, [r])
  useEffect(() => {
    if (!missed) return
    const timeout = setTimeout(() => miss(undefined), 10000)
    return () => clearTimeout(timeout)
  }, [missed])
  // The server knows the result before the beam lands. Keep it secret until the board has shown it.
  const m = r.match!
  const over = !!m.winner || !!m.draw
  const drawLabel = r.drawChoice?.accept
    ? 'Draw.accept'
    : r.drawOffer === r.drawChoice?.side
      ? 'Draw.offered'
      : r.drawChoice?.offer
        ? 'Draw.offer'
        : 'Draw.later'
  const [settled, onSettled] = useState<Match>()
  const [expired, expire] = useState('')
  const [result, keep] = useState<Room>()
  const settles = (match: Match) => settled?.id === match.id && settled.ply === match.ply
  useEffect(() => {
    if (over) keep(r)
  }, [over, r])
  useEffect(() => {
    if (!over) return
    // A missing 3D view or a hidden tab never finishes the animation.
    const timeout = setTimeout(() => expire(m.id), 16000)
    return () => clearTimeout(timeout)
  }, [over, m.id])
  const decided = over && (settles(m) || expired === m.id)
  // The board may still show the end of a round when the next one has started.
  const outcome = decided ? r : result && settles(result.match!) ? result : undefined
  const final: Room =
    over && !decided
      ? {
          ...r,
          status: 'playing',
          since: 0,
          score: m.winner ? { ...r.score, [m.winner]: r.score[m.winner] - 1 } : r.score,
          match: { ...m, winner: undefined, draw: false },
        }
      : r
  // The board plays queued moves one after another. Until it reaches the latest one, keep the
  // turn and the clocks where the board is, so the header does not run ahead of the beam.
  const behind = !!settled && settled.id === m.id && settled.ply < m.ply && !decided
  const shown: Room = behind
    ? { ...final, since: 0, match: { ...final.match!, side: settled.side } }
    : final
  // The move of the current round: the one being played, or the last one once the round is over.
  const moveNumber =
    r.toss || (r.status !== 'playing' && r.status !== 'finished') ? 0 : over ? m.ply : m.ply + 1
  const [top, setTop] = useState(false),
    [reset, setReset] = useState(0),
    [showSpeed, setShowSpeed] = useState(false),
    [sound, setSound] = useState(true),
    [speed, setSpeed] = useState(1),
    [expanded, setExpanded] = useState(false)
  const stage = useRef<HTMLElement>(null)
  const [log, placeLog] = useState<LogPlace>()
  function cameraMode(mode: 'free' | 'top' | 'reset') {
    setShowSpeed(false)
    setTop(mode === 'top')
    if (mode === 'reset') setReset((i) => i + 1)
    // Demo scenes choose their own view.
    else if (!demo) saveTop(mode === 'top')
  }
  useEffect(() => {
    if (!demo && loadTop()) setTop(true)
  }, [demo])
  const soundtrack = useRef<HTMLAudioElement>(null)
  const [volume, setVolume] = useState(20)
  const [effects, setEffects] = useState(65)
  const [musicError, setMusicError] = useState(false)
  useEffect(() => {
    // The audition room starts with effects only, and leaves the match mix untouched.
    if (castLab) return
    const saved = localStorage.getItem('lux-music')
    if (saved !== null && Number(saved) >= 0 && Number(saved) <= 100) setVolume(Number(saved))
    const level = localStorage.getItem('lux-effects')
    if (level !== null && Number(level) >= 0 && Number(level) <= 100) setEffects(Number(level))
    setSound(localStorage.getItem('lux-sound') !== 'off')
  }, [castLab])
  useEffect(() => {
    const track = soundtrack.current!
    track.volume = volume / 100
    const play = () => {
      if (!musicSrc || document.hidden || !sound || !volume) {
        track.pause()
        return
      }
      if (track.paused) {
        playThroughSilentMode()
        void track.play().catch((error: DOMException) => {
          if (error.name !== 'NotAllowedError' && error.name !== 'AbortError') setMusicError(true)
        })
      }
    }
    document.addEventListener('visibilitychange', play)
    window.addEventListener('click', play)
    window.addEventListener('keydown', play)
    play()
    return () => {
      document.removeEventListener('visibilitychange', play)
      window.removeEventListener('click', play)
      window.removeEventListener('keydown', play)
    }
  }, [sound, volume, musicSrc])
  useEffect(() => {
    const track = soundtrack.current!
    return () => track.pause()
  }, [])
  useEffect(() => {
    const update = () => setExpanded(!!document.fullscreenElement)
    const key = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.code === 'Escape') {
        setExpanded(false)
        setShowSpeed(false)
      }
      if (e.repeat || document.querySelector('dialog[open]')) return
      if (e.code === 'KeyF') cameraMode('free')
      if (e.code === 'KeyT') cameraMode('top')
      if (e.code === 'KeyH') cameraMode('reset')
    }
    const close = () => setShowSpeed(false)
    document.addEventListener('fullscreenchange', update)
    window.addEventListener('keydown', key)
    window.addEventListener('click', close)
    return () => {
      window.removeEventListener('keydown', key)
      document.removeEventListener('fullscreenchange', update)
      window.removeEventListener('click', close)
    }
  }, [])
  async function fullscreen() {
    if (document.fullscreenElement) return document.exitFullscreen()
    if (expanded) return setExpanded(false)
    if (!stage.current?.requestFullscreen) return setExpanded(true)
    try {
      await stage.current.requestFullscreen()
    } catch {
      setExpanded(true)
    }
  }
  return (
    <main className="stage-grid" id="arena">
      <audio ref={soundtrack} loop preload="none" src={musicSrc} onPlaying={() => setMusicError(false)} />
      <section ref={stage} className={'stage flex gap-3 desk:gap-[22px] ' + (expanded ? 'expanded' : '')}>
        <div className="panel flex-1 overflow-visible">
          {castLab ? (
            <CastButtons selected={castRequest?.race} disabled={!settled} play={setCastRequest} />
          ) : gallery ? (
            <div className="row h-(--stage-header) shrink-0 border-b border-edge bg-[#121b26] px-2 sm:px-5 gap-3">
              <div className="hidden sm:flex flex-1 items-center gap-2 font-extrabold text-ink">
                <ChessPawn className="text-gold" size={19} />
                {t(rootLab ? 'Abilities.elfName' : 'Arena.collection')}
                <span className="text-muted text-xs">{rows.length * (rootLab ? 3 : pairs.length * 2)}</span>
              </div>
              <div className="row mx-auto gap-1">
                {(['all', ...rows] as const).map((race) => (
                  <button
                    key={race}
                    className="rounded-lg px-1 min-[380px]:px-2 sm:px-3 h-9 font-bold text-xs sm:text-sm text-muted hover:text-ink aria-pressed:text-cyan aria-pressed:bg-cyan/10"
                    aria-pressed={race === (display === 'all' ? 'all' : display.race)}
                    onClick={() =>
                      show(
                        race === 'all' ? 'all' : { race, role: display === 'all' ? (rootLab ? 'shield' : 'source') : display.role },
                      )
                    }
                  >
                    {t(race === 'all' ? 'Arena.allPieces' : `Arena.${race}`)}
                  </button>
                ))}
              </div>
              <div className="hidden sm:flex flex-1 items-center justify-end gap-2 text-xs font-semibold text-muted">
                {display !== 'all' && t(`Piece.${display.role}`)}
              </div>
            </div>
          ) : boardOnly ? null : (
            <Score room={shown} hit={hit} volume={sound ? effects / 100 : 0} />
          )}
          <div className="relative flex-1 min-h-0">
            <Board
              castRequest={castRequest}
              binding={rootLab ? binding : undefined}
              onRootPick={rootLab ? pickRoot : undefined}
              key={map + '-' + races.human + '-' + races.orc}
              exhibit={gallery ? display : undefined}
              map={map}
              previewPieces={previewMap ? pieces : undefined}
              match={r.match!}
              grove={grove}
              races={races}
              side={r.you}
              top={top}
              speed={speed}
              effectsVolume={sound ? effects / 100 : 0}
              reset={reset}
              assist={assist}
              onHelp={onHelp}
              pending={pending}
              log={log}
              onHit={onHit}
              onSettled={onSettled}
            />
            {missed && <Missed turn={missed} below={!!assist} medals={!!r.match?.abilities} close={() => miss(undefined)} />}
            {outcome && !demo && <Outcome key={outcome.match!.id} room={outcome} races={races} />}
            {r.toss && <Toss key={r.toss.startedAt} toss={r.toss} room={r} demo={demo} />}
          </div>
          <footer
            onClick={(e) => e.stopPropagation()}
            className="row h-(--stage-footer) px-3 desk:px-[22px] bg-[#121b26] shrink-0 border-b desk:border-0 desk:rounded-b-xl border-edge"
          >
            {castLab ? (
              <div className="row gap-3 text-sm">
                <Live demo finished={false} />
                <span className="hidden sm:block text-muted">{t('Abilities.audition')}</span>
                {castRequest && (
                  <b className="hidden lg:block text-gold">{t(`Abilities.${castRequest.race}Name`)}</b>
                )}
              </div>
            ) : gallery ? (
              <>
                {rootLab && (
                  <div className="row mr-1 sm:mr-3">
                    <button
                      type="button"
                      disabled={!settled}
                      className="rounded-md px-2 sm:px-4 h-8 text-xs sm:text-sm font-bold bg-gold/15 text-gold hover:bg-gold/25 disabled:opacity-50"
                      onClick={() => setBinding({ bound: !binding.bound, replay: false })}
                    >
                      {t(binding.bound ? 'Abilities.release' : 'Abilities.bind')}
                    </button>
                    <button
                      className="icon"
                      title={t('Motion.replay')}
                      aria-label={t('Motion.replay')}
                      disabled={!settled}
                      onClick={() => setBinding({ bound: true, replay: true })}
                    >
                      <RotateCcw size={16} />
                    </button>
                  </div>
                )}
                {display === 'all' ? (
                  <span className="hidden sm:block text-sm text-muted">{t(rootLab ? 'Abilities.pickTarget' : 'Arena.pairHint')}</span>
                ) : (
                  <div className="row overflow-x-auto gap-1">
                    {(rootLab ? (['mirror', 'prism', 'shield'] as const) : pairs).map((role) => (
                      <button
                        key={role}
                        aria-label={t(`Piece.${role}`)}
                        title={t(`Piece.${role}`)}
                        aria-pressed={display.role === role}
                        onClick={() => show({ ...display, role })}
                        className="row justify-center shrink-0 gap-2 h-8 rounded-md px-1 sm:px-2 desk:px-3 text-xs font-semibold text-muted hover:text-ink aria-pressed:text-cyan aria-pressed:bg-cyan/10 [&_svg]:size-4"
                      >
                        <PieceIcon role={role} />
                        <span className="hidden min-[1120px]:block">{t(`Piece.${role}`)}</span>
                      </button>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <div className="hidden desk:flex items-center gap-4 mr-4">
                  <Live demo={demo} finished={shown.status === 'finished'} />
                  <i className="w-px h-4 bg-edge" />
                </div>
                <div className="flex flex-col min-[430px]:flex-row min-[430px]:items-center">
                  <b className="text-[13px] min-[370px]:text-sm desk:text-[15px]">
                    {t(`Arena.${r.toss ? 'toss' : map}`)}
                  </b>
                  {!boardOnly && (
                    <>
                      <span className="hidden desk:block mx-3 text-muted">·</span>
                      <span className="min-[430px]:max-desk:ml-2 text-xs min-[430px]:text-[13px] desk:text-sm text-muted">
                        {t('Arena.round', { number: r.game, count: r.options.rounds })}
                      </span>
                    </>
                  )}
                  {moveNumber > 0 && (
                    <>
                      <span className="hidden desk:block mx-3 text-muted">·</span>
                      <span className="hidden min-[430px]:block min-[430px]:max-desk:ml-2 text-xs min-[430px]:text-[13px] desk:text-sm text-muted tabular-nums">
                        {t('Arena.moveNumber', { number: moveNumber })}
                      </span>
                    </>
                  )}
                </div>
              </>
            )}
            <div className="row relative ml-auto">
              {r.drawChoice && !over && (
                <>
                  <button
                    className="row gap-2 h-9 px-2 rounded-md text-sm font-bold text-muted hover:text-ink aria-pressed:text-cyan disabled:opacity-60 disabled:hover:text-muted"
                    aria-label={t(drawLabel)}
                    title={t(drawLabel)}
                    aria-pressed={r.drawChoice.accept}
                    disabled={pending || !draw || (!r.drawChoice.offer && !r.drawChoice.accept)}
                    onClick={() => draw?.()}
                  >
                    <Handshake size={18} />
                    <span className="hidden desk:block">{t(drawLabel)}</span>
                  </button>
                  <i className="w-px h-[22px] bg-edge mx-1 desk:mx-2" />
                </>
              )}
              {surrender && !over && (
                <>
                  <button
                    className="row gap-2 h-9 px-2 rounded-md text-sm font-bold text-muted hover:text-orc"
                    aria-label={t('Surrender.action')}
                    onClick={() => {
                      setShowSpeed(false)
                      setYielding(true)
                    }}
                  >
                    <Flag size={18} />
                    <span className="hidden desk:block">{t('Surrender.action')}</span>
                  </button>
                  <i className="w-px h-[22px] bg-edge mx-1 desk:mx-2" />
                </>
              )}
              {previewMap && (
                <button
                  className="icon aria-pressed:text-cyan aria-pressed:bg-cyan/10"
                  title={t('Arena.pieces')}
                  aria-label={t('Arena.pieces')}
                  aria-pressed={pieces}
                  onClick={() => setPieces(!pieces)}
                >
                  <ChessPawn size={18} />
                </button>
              )}
              {(
                [
                  ['free', Box, t('Arena.camera'), 'F'],
                  ['top', Grid3X3, t('UI.top'), 'T'],
                  ['reset', Focus, t('UI.reset'), 'H'],
                ] as const
              ).map(([mode, Icon, label, key]) => (
                <button
                  key={mode}
                  className="icon aria-pressed:text-cyan aria-pressed:bg-cyan/10"
                  aria-label={label}
                  aria-keyshortcuts={key}
                  aria-pressed={mode === 'reset' ? undefined : top === (mode === 'top')}
                  title={label + ' (' + key + ')' + (mode === 'free' ? '\n' + t('Arena.cameraHelp') : '')}
                  onClick={() => cameraMode(mode)}
                >
                  <Icon size={18} />
                </button>
              ))}
              <i className="w-px h-[22px] bg-edge mx-1 desk:mx-2" />
              {/* A finished or archived board has nothing live to watch. */}
              {!demo && r.status !== 'finished' && (
                <div ref={shareBox} className="desk:relative">
                  <button
                    className="icon aria-pressed:text-cyan"
                    aria-label={t('Arena.watchLink')}
                    title={t('Arena.watchLink')}
                    aria-expanded={!!share}
                    aria-pressed={!!share || undefined}
                    onClick={() => void shareWatch()}
                  >
                    <Link2 size={18} />
                  </button>
                  {share && (
                    <div
                      role="dialog"
                      aria-label={t('Arena.watchLink')}
                      className="pop top-auto! bottom-11 w-[min(22rem,calc(100vw-2rem))] p-3 grid gap-2"
                    >
                      <b className="text-sm">{t('Arena.watchLink')}</b>
                      {share.url ? (
                        <div className="flex gap-2">
                          <input
                            readOnly
                            value={share.url}
                            aria-label={t('Arena.watchLink')}
                            className="flex-1 min-w-0 bg-black/30 border border-edge rounded-md px-2 py-1.5 text-sm font-mono"
                            onFocus={(e) => e.currentTarget.select()}
                          />
                          <button
                            className="grid place-items-center w-10 shrink-0 rounded-md bg-cyan/15 text-cyan hover:bg-cyan/25"
                            aria-label={t(copiedAt ? 'Arena.watchCopied' : 'Arena.watchCopy')}
                            title={t('Arena.watchCopy')}
                            onClick={() => void copyWatch(share.url!)}
                          >
                            {copiedAt ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
                          </button>
                        </div>
                      ) : null}
                      {/* With a link in the field the icon tells whether it was copied; the text stays for screen readers. */}
                      <span role="status" className={share.url ? 'sr-only' : 'text-sm text-muted'}>
                        {share.state !== 'loading' && t(shareText[share.state])}
                      </span>
                    </div>
                  )}
                </div>
              )}
              <button
                className="icon"
                aria-label={t('Arena.sound')}
                aria-pressed={sound}
                onClick={() => {
                  setSound(!sound)
                  if (!castLab) localStorage.setItem('lux-sound', sound ? 'off' : 'on')
                  setShowSpeed(false)
                }}
              >
                {sound ? <Volume2 size={19} /> : <VolumeX size={19} />}
              </button>
              <button
                className="icon"
                aria-label={t('Arena.settings')}
                onClick={() => setShowSpeed(!showSpeed)}
              >
                <Settings size={18} />
              </button>
              <button
                className="icon"
                aria-label={t('Arena.fullscreen')}
                onClick={() => {
                  setShowSpeed(false)
                  void fullscreen()
                }}
              >
                {expanded ? <Minimize size={19} /> : <Maximize size={19} />}
              </button>
              {showSpeed && (
                <div className="pop top-auto! bottom-11 min-w-52!">
                  <label className={castLab ? 'hidden' : 'grid gap-1 p-2 mb-1 border-b border-edge'}>
                    <span className="row justify-between gap-2">
                      {t('Lobby.music')} <span className="text-gold">{volume}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={volume}
                      className="w-full accent-cyan"
                      onChange={(e) => {
                        setVolume(Number(e.target.value))
                        localStorage.setItem('lux-music', e.target.value)
                      }}
                    />
                    {musicError && <span className="text-orc text-xs">{t('Lobby.musicFailed')}</span>}
                  </label>
                  <label className="grid gap-1 p-2 mb-1 border-b border-edge">
                    <span className="row justify-between gap-2">
                      {t('Arena.effects')} <span className="text-gold">{effects}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={effects}
                      className="w-full accent-cyan"
                      onChange={(e) => {
                        setEffects(Number(e.target.value))
                        if (!castLab) localStorage.setItem('lux-effects', e.target.value)
                      }}
                    />
                  </label>
                  <p className="text-muted px-2 py-1">{t('UI.speed')}</p>
                  {[0.5, 1, 2].map((n) => (
                    <button
                      key={n}
                      onClick={() => {
                        setSpeed(n)
                        setShowSpeed(false)
                      }}
                      className={'option ' + (n === speed ? 'text-cyan' : '')}
                    >
                      {n}×
                    </button>
                  ))}
                </div>
              )}
            </div>
          </footer>
        </div>
        {!hideJournal && <Journal onPlace={placeLog} room={shown} reveal={revealed(m, expired === m.id ? undefined : settled, landed)} />}
        {yielding && surrender && !over && (
          <Modal title={t('Surrender.title')} close={() => setYielding(false)}>
            <p>
              {t(r.options.rounds === 1 ? 'Surrender.hint' : 'Surrender.seriesHint', {
                agent: r.agents[r.surrender === 'human' ? 'orc' : 'human'],
              })}
            </p>
            <div className="grid gap-2">
              <button
                className="control text-orc"
                disabled={pending}
                onClick={() => {
                  surrender()
                  setYielding(false)
                }}
              >
                <Flag size={17} />
                {t('Surrender.action')}
              </button>
              <button className="control" onClick={() => setYielding(false)}>
                {t('Surrender.back')}
              </button>
            </div>
          </Modal>
        )}
      </section>
    </main>
  )
}
