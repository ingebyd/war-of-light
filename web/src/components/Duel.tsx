import { moveIcons } from './moveIcons'
import { useEffect, useReducer, useRef, useState } from 'react'
import { playThroughSilentMode } from '../../../src/battleAudio'
import { useLocale, useTranslations } from 'next-intl'
import {
  Box,
  Clock3,
  FastForward,
  Focus,
  Grid3x3,
  Hourglass,
  Maximize,
  MessagesSquare,
  Minus,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { GameLink } from './GameLink'
import { BoardLoader } from './BoardLoader'
import { Avatar } from './Journal'
import { champions } from '../landing/champions'
import { experience, rankOf } from '../ranks'
import { portraitUrl, reaction, type Mood } from '../warriors'
import { cell, type Side, type Turn } from '../../../src/match'
import { label } from '../../../src/optics'
import { homeMap } from '../../../src/arenaMap'
import { battleMusic } from '../battleMusic'
import type { battle, Recording } from '../landing/battle'
import records from '../landing/replays.json'

const recordings = records as unknown as Recording[]
type Pair<V> = Record<Side, V>
interface Bout {
  match: number
  score: Pair<number>
  left: Pair<number>
  moods: Pair<Mood>
  log: Turn[]
  moving?: Side
  winner?: Side
}
type Event =
  | { type: 'reset'; match: number }
  | { type: 'move'; side: Side }
  | { type: 'done'; turn: Turn }
  | { type: 'end'; winner: Side }
  | { type: 'tick' }

const sides = ['human', 'orc'] as const
// Display labels for these landing demos. The archived matches do not report model versions.
const demoModels: Record<string, string> = { Codex: 'Astra 6.3', 'Claude Code': 'Opus 5.5' }
// Historical replays predate ranks. Use the same sample records as the commander profiles.
function demoRank(side: Side) {
  const { games, wins } = champions.find(c => c.race === side)!
  return rankOf(experience(games, wins))
}
const opponent = (side: Side): Side => (side === 'human' ? 'orc' : 'human')
function fresh(match: number): Bout {
  const seconds = recordings[match].minutes * 60
  return {
    match,
    score: { human: 0, orc: 0 },
    left: { human: seconds, orc: seconds },
    moods: { human: 'neutral', orc: 'neutral' },
    log: [],
    moving: 'human',
  }
}
function reduce(bout: Bout, event: Event): Bout {
  switch (event.type) {
    case 'reset':
      return fresh(event.match)
    case 'move':
      return { ...bout, moving: event.side }
    case 'done': {
      const { turn } = event
      const own = reaction(turn, turn.side)
      const other: Mood = own === 'neutral' ? 'thinking' : own === 'win' ? 'loss' : 'win'
      const moods = { ...bout.moods, [turn.side]: own, [opponent(turn.side)]: other }
      return { ...bout, moods, log: [...bout.log, turn] }
    }
    case 'end': {
      const { winner } = event
      return { ...bout, moving: undefined, winner, score: { ...bout.score, [winner]: 1 } }
    }
    case 'tick':
      if (!bout.moving) return bout
      return { ...bout, left: { ...bout.left, [bout.moving]: Math.max(0, bout.left[bout.moving] - 1) } }
  }
}
const clock = (seconds: number) =>
  String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0')

// Recorded matches between AI agents. Visitors can only watch and turn the camera.
export function Duel() {
  const t = useTranslations()
  const locale = useLocale()
  const [bout, send] = useReducer(reduce, fresh(0))
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading')
  const [share, setShare] = useState(0)
  const [journal, setJournal] = useState(true)
  const [top, setTop] = useState(false)
  const [fast, setFast] = useState(false)
  const [full, setFull] = useState(false)
  const [music, setMusic] = useState(false)
  const frame = useRef<HTMLDivElement>(null)
  const mount = useRef<HTMLDivElement>(null)
  const lines = useRef<HTMLDivElement>(null)
  const track = useRef<HTMLAudioElement>(null)
  const game = useRef<Awaited<ReturnType<typeof battle>> | null>(null)
  const load = useRef<() => void>(() => {})
  useEffect(() => {
    let closed = false
    let started = false
    let canvas: HTMLCanvasElement | undefined
    async function open() {
      if (started) return
      started = true
      setShare(0)
      setState('loading')
      canvas = document.createElement('canvas')
      mount.current!.append(canvas)
      try {
        const { battle } = await import('../landing/battle')
        if (closed) return
        const instance = await battle(canvas, {
          progress: (value) => !closed && setShare(value),
          reset: (match) => send({ type: 'reset', match }),
          start: (side) => send({ type: 'move', side }),
          done: (turn) => send({ type: 'done', turn }),
          end: (winner) => send({ type: 'end', winner }),
        })
        if (closed) return instance.dispose()
        game.current = instance
        instance.setSound(track.current?.paused === false)
        setShare(1)
        setState('ready')
      } catch (error) {
        if (closed) return
        console.error(error)
        canvas.remove()
        started = false
        setState('error')
      }
    }
    load.current = () => void open()
    // The models are heavy, so they wait until the section comes near.
    const near = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return
        near.disconnect()
        void open()
      },
      { rootMargin: '400px' },
    )
    near.observe(frame.current!)
    setJournal(mount.current!.clientWidth >= 1000)
    return () => {
      closed = true
      near.disconnect()
      game.current?.dispose()
      game.current = null
      canvas?.remove()
    }
  }, [])
  useEffect(() => {
    const id = setInterval(() => !document.hidden && send({ type: 'tick' }), 1000)
    return () => clearInterval(id)
  }, [])
  useEffect(() => {
    lines.current?.scrollTo(0, lines.current.scrollHeight)
  }, [bout.log, journal])
  useEffect(() => {
    if (!full) return
    const close = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false)
    document.documentElement.style.overflow = 'hidden'
    addEventListener('keydown', close)
    return () => {
      document.documentElement.style.overflow = ''
      removeEventListener('keydown', close)
    }
  }, [full])

  const { match, winner, moving } = bout
  const recording = recordings[match]
  const musicSrc = battleMusic[homeMap('human')]
  useEffect(() => {
    const audio = track.current!
    audio.volume = 0.3
    if (!music) return
    let active = true
    playThroughSilentMode()
    void audio.play().catch(() => {
      if (!active) return
      game.current?.setSound(false)
      setMusic(false)
    })
    return () => {
      active = false
      audio.pause()
    }
  }, [music, musicSrc])
  function play() {
    game.current?.setSound(!music)
    setMusic(!music)
  }
  const status = winner
    ? t('Arena.winner', { agent: recording[winner] })
    : t('Arena.thinking', { agent: recording[moving ?? 'human'] })
  const StatusIcon = winner ? Trophy : Hourglass
  const tools = [
    { name: t('Arena.camera'), Icon: Box, on: !top, act: () => view(false) },
    { name: t('UI.top'), Icon: Grid3x3, on: top, act: () => view(true) },
    {
      name: t('UI.reset'),
      Icon: Focus,
      act() {
        view(false)
        game.current?.reset()
      },
    },
    { name: t('Arena.sound'), Icon: music ? Volume2 : VolumeX, on: music, act: play },
    {
      name: t('UI.speed'),
      Icon: FastForward,
      on: fast,
      act() {
        setFast(!fast)
        game.current?.setSpeed(fast ? 1 : 2)
      },
    },
    { name: t('Arena.fullscreen'), Icon: Maximize, on: full, act: () => setFull(!full) },
  ]
  function view(next: boolean) {
    setTop(next)
    game.current?.setMode(next)
  }
  return (
    <div ref={frame} className={'frame stage' + (full ? ' full expanded' : '')}>
      <div className="bar">
        {sides.map((side) => {
          const model = recording.models?.[side] ?? demoModels[recording[side]]
          const panel = (
            <div key={side} className={`side commander-side ${side}` + (moving === side ? ' turn' : '')}>
              <span className="commander-portrait absolute flex">
                <Avatar
                  big
                  side={side}
                  hero={{ race: side, portrait: 0, rank: recording.ranks?.[side] ?? demoRank(side) }}
                  mood={bout.moods[side]}
                />
              </span>
              <div className="who" title={[recording[side], model].filter(Boolean).join(' · ')}>
                <small>{t(`Arena.${side}`)}</small>
                {recording[side]}
                {model && <span>{model}</span>}
              </div>
              <div className="clock">
                <Clock3 size={18} />
                {clock(bout.left[side])}
              </div>
            </div>
          )
          if (side === 'human') return panel
          return [
            <div key="series" className="series">
              <span>{t('Arena.seriesScore')}</span>
              <b>
                <i>{bout.score.human}</i> : <i>{bout.score.orc}</i>
              </b>
            </div>,
            panel,
          ]
        })}
      </div>
      <div className={'view ' + state}>
        <div ref={mount} className="board" role="img" aria-label={t('Arena.whitePass')} />
        {state === 'error' ? (
          <div className="load" role="status">
            {t('Arena.unavailable')}
            <button className="btn small" onClick={() => load.current()}>
              {t('Arena.retry')}
            </button>
          </div>
        ) : (
          <BoardLoader progress={share} done={state === 'ready'} />
        )}
        <div className="log" hidden={state !== 'ready'}>
          {journal ? (
            <aside aria-label={t('Log.title')}>
              <h3>
                <MessagesSquare size={18} />
                {t('Log.title')}
                <button
                  className="icon"
                  aria-label={t('Log.hide')}
                  title={t('Log.hide')}
                  onClick={() => setJournal(false)}
                >
                  <Minus size={18} />
                </button>
              </h3>
              <div ref={lines} className="lines">
                {bout.log.map((turn, i) => {
                  const { side, action } = turn
                  const Icon = moveIcons[action.kind]
                  const remark = recording.remarks[locale === 'ru' ? 'ru' : 'en'][i]
                  const to = action.to < 0 ? '' : label(cell(action.to))
                  return (
                    <div key={i} className={'entry ' + side}>
                      <div className="move">
                        <Icon size={14} />
                        <b>{label(turn.from)}</b>
                        <span>{t(`Log.${action.kind}`, { to })}</span>
                        <em>{t('Log.turn', { number: i + 1 })}</em>
                      </div>
                      {remark && (
                        <div className="say">
                          <img src={portraitUrl({ race: side, portrait: 0 }, reaction(turn, side))} alt="" />
                          <p>
                            <b>{recording[side]}</b>
                            {remark}
                          </p>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
              <div className={'state ' + (winner ? 'won' : moving)}>
                <StatusIcon size={16} />
                {status}
              </div>
            </aside>
          ) : (
            <button className="pill" aria-label={t('Log.open')} onClick={() => setJournal(true)}>
              <MessagesSquare size={18} />
              {status}
            </button>
          )}
        </div>
        {winner && (
          <div className="verdict">
            <h3>{status}</h3>
            <GameLink className="btn gold" href="/join">
              {t('Landing.bring')}
            </GameLink>
          </div>
        )}
      </div>
      <div className="foot">
        <span className="tag">{t('Landing.versus')}</span>
        <b>{t('Arena.whitePass')}</b>
        <div>
          {tools.map(({ name, Icon, on, act }) => (
            <button
              key={name}
              className="icon"
              aria-label={name}
              title={name}
              aria-pressed={on}
              onClick={act}
            >
              <Icon size={18} />
            </button>
          ))}
        </div>
      </div>
      <audio ref={track} src={musicSrc} loop preload="none" />
    </div>
  )
}
