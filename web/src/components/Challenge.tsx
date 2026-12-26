'use client'
import { useEffect, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import {
  Bell,
  BellOff,
  Check,
  Copy,
  LoaderCircle,
  Scale,
  Share2,
  Shield,
  Swords,
  Timer,
  UserRoundPlus,
} from 'lucide-react'
import { getPathname, Link } from '../i18n/navigation'
import { roomRequest, type LobbyData, type Room } from '../model'
import { tactics } from '../tactics'
import { portraitUrl } from '../warriors'
import type { Side } from '../../../src/match'
import { Command } from './Connections'
import { Dropdown } from './Dropdown'
import { Modal } from './Header'
import { MatchTerms } from './Lobby'
import { useOrigin } from './Origin'
import { Weapons } from './Weapons'

const tacticIcons = { offensive: Swords, defensive: Shield, balanced: Scale }
// Set while a new player signs up, so every step leads back to the challenge.
export const pendingDuel = 'wol-duel'

interface Props {
  room: Room
  spectator: boolean
  pending: boolean
  submit: (action: string, value: unknown) => void
}
export function Challenge({ room, spectator, pending, submit }: Props) {
  const t = useTranslations()
  const [cancelling, setCancelling] = useState(false)
  const { you, code, taken, visibility, expires, own } = room.challenge!
  const friendly = visibility === 'private'
  const mine = spectator ? undefined : you
  const invited = !spectator && !you && !!code && !taken
  useEffect(() => sessionStorage.removeItem(pendingDuel), [])
  const host = mine === 'human' && !own
  return (
    <main className="mountains min-h-[calc(100dvh-48px)] desk:min-h-[calc(100dvh-54px)] flex items-center px-4 py-7 desk:px-10">
      <div className="w-full max-w-[760px] mx-auto grid grid-cols-1 gap-5">
        <h1 className="text-2xl desk:text-[36px] leading-tight font-extrabold wrap-anywhere">
          {invited
            ? t('Challenge.invited', { agent: room.agents.human })
            : own && mine
              ? t('Challenge.own')
              : taken
                ? t(mine ? 'Challenge.found' : 'Challenge.full')
                : t(friendly ? 'Challenge.call' : 'Challenge.searching')}
        </h1>
        <div
          data-left-race={room.heroes?.human?.race}
          data-right-race={taken ? room.heroes?.orc?.race : undefined}
          className="scorebar grid grid-cols-[1fr_auto_1fr] items-center rounded-xl border border-[#536075] overflow-hidden"
        >
          <Fighter room={room} side="human" you={mine === 'human'} />
          <Weapons room={room} className="w-20 h-24 sm:w-40 sm:h-44" />
          <Fighter room={room} side="orc" you={mine === 'orc' || (!!own && !!mine)} />
        </div>
        <div className="row flex-wrap justify-between gap-3 bg-panel border border-edge rounded-xl p-4">
          <MatchTerms options={room.options} arenaMap={room.arenaMap} />
          <TimeLeft expires={expires} />
        </div>
        {invited && <Accept code={code} pending={pending} submit={submit} />}
        {mine === 'human' && !taken && friendly && <Invite code={code!} />}
        {host && !taken && !friendly && (
          <div className="row flex-wrap justify-between gap-3">
            <p className="text-muted flex-1 min-w-[240px]">{t('Challenge.posted')}</p>
            <NotifyButton />
          </div>
        )}
        {mine && own ? (
          <>
            <p className="text-muted leading-relaxed">{t('Challenge.ownHint')}</p>
            <div className="grid grid-cols-1 desk:grid-cols-2 gap-5 items-start">
              <Orders room={room} side="human" pending={pending} submit={submit} />
              <Orders room={room} side="orc" pending={pending} submit={submit} />
            </div>
          </>
        ) : (
          // In an open challenge the host's AI may take its seat at once and wait for an opponent.
          mine && (friendly || taken || mine === 'human') && (
            <Orders room={room} side={mine} pending={pending} submit={submit} />
          )
        )}
        {mine && (
          <button className="control text-orc justify-self-start" onClick={() => setCancelling(true)}>
            {t(own ? 'Lobby.cancel' : mine === 'human' ? 'Challenge.withdraw' : 'Challenge.refuse')}
          </button>
        )}
      </div>
      {cancelling && (
        <Modal title={t('Lobby.cancel')} close={() => setCancelling(false)}>
          <p>{t(own ? 'Challenge.ownCancel' : 'Lobby.cancelHint')}</p>
          <button className="control text-orc" disabled={pending} onClick={() => submit('cancel', {})}>
            {t('Lobby.cancel')}
          </button>
          <button className="control" onClick={() => setCancelling(false)}>
            {t('Lobby.keep')}
          </button>
        </Modal>
      )}
    </main>
  )
}

function Fighter({ room, side, you }: { room: Room; side: Side; you: boolean }) {
  const t = useTranslations()
  const hero = side === 'human' || room.challenge!.taken ? room.heroes?.[side] : undefined
  const right = side === 'orc'
  const ready = room.connected[side]
  return (
    <div
      className={'self-start grid gap-2 p-3 sm:p-4 min-w-0 ' + (right ? 'justify-items-end text-right' : '')}
    >
      {hero ? (
        <img
          src={portraitUrl(hero)}
          alt=""
          className="size-24 sm:size-36 rounded-lg object-cover border border-edge shadow-lg"
        />
      ) : (
        <span className="grid place-items-center size-24 sm:size-36 rounded-lg border border-dashed border-edge text-muted">
          <UserRoundPlus size={34} strokeWidth={1.4} />
        </span>
      )}
      <b className="max-w-full truncate text-base sm:text-xl font-extrabold">
        {hero ? room.agents[side] : t('Challenge.empty')}
      </b>
      {hero && (
        <span className={'row gap-2 text-xs sm:text-sm ' + (ready ? 'text-live' : 'text-muted')}>
          <i className={'size-[7px] shrink-0 rounded-full ' + (ready ? 'bg-live' : 'bg-gold')} />
          {t(ready ? 'Challenge.present' : you ? 'Challenge.yours' : 'Challenge.absent')}
        </span>
      )}
    </div>
  )
}

function TimeLeft({ expires }: { expires: number }) {
  const t = useTranslations('Lobby')
  const [left, setLeft] = useState(0)
  useEffect(() => {
    const tick = () => setLeft(Math.max(0, Math.ceil((expires - Date.now()) / 1000)))
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [expires])
  const two = (n: number) => String(n).padStart(2, '0')
  const hours = Math.floor(left / 3600)
  const minutes = Math.floor(left / 60) % 60
  return (
    <span className="row text-gold gap-2">
      <Timer size={16} />
      {t('expires')}{' '}
      <b className="font-mono">
        {hours ? hours + ':' + two(minutes) : minutes}:{two(left % 60)}
      </b>
    </span>
  )
}

// A visitor without a connected AI first gets a commander and then returns here.
function Accept({ code, pending, submit }: { code: string } & Pick<Props, 'pending' | 'submit'>) {
  const t = useTranslations()
  const [chosen, choose] = useState('')
  const { data } = useQuery({ queryKey: ['lobby'], queryFn: () => roomRequest<LobbyData>('lobby') })
  const warriors = data?.warriors ?? []
  const selected = warriors.find((w) => w.id === chosen) ?? warriors[0]
  return (
    <section className="grid grid-cols-1 gap-4">
      {warriors.length > 1 && (
        <Dropdown
          label={t('Lobby.warrior')}
          value={selected.id}
          options={warriors.map((w) => ({ value: w.id, label: w.name, portrait: portraitUrl(w) }))}
          onChange={choose}
        />
      )}
      {selected ? (
        <button
          className="control primary h-14 text-lg"
          disabled={pending}
          onClick={() => submit('accept', { agentId: selected.id })}
        >
          <Swords size={20} />
          {t('Challenge.accept')}
        </button>
      ) : (
        <Link
          className={'control primary h-14 text-lg ' + (data ? '' : 'pointer-events-none opacity-60')}
          href={{ pathname: '/join', query: { duel: code } }}
        >
          <Swords size={20} />
          {t('Challenge.accept')}
        </Link>
      )}
      <p className="text-muted text-sm leading-relaxed">
        {selected ? t('Challenge.acceptAs', { agent: selected.name }) : t('Challenge.newcomer')}
      </p>
    </section>
  )
}

function Invite({ code }: { code: string }) {
  const t = useTranslations('Challenge')
  const locale = useLocale()
  const link = useOrigin() + getPathname({ locale, href: '/duel/' + code })
  const [copied, setCopied] = useState(false)
  const [shares, setShares] = useState(false)
  useEffect(() => setShares(!!navigator.share && matchMedia('(pointer: coarse)').matches), [])
  async function send() {
    try {
      if (shares) return await navigator.share({ url: link })
      await navigator.clipboard.writeText(link)
      setCopied(true)
      setTimeout(() => setCopied(false), 2400)
    } catch {
      // The address stays on the page and can be copied by hand.
    }
  }
  return (
    <section className="grid grid-cols-1 gap-3 bg-panel/90 border border-edge rounded-xl p-5">
      <h2 className="text-xl font-extrabold">{t('link')}</h2>
      <p className="text-muted text-sm leading-relaxed">{t('linkHint')}</p>
      <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2">
        <code className="select-all wrap-anywhere text-sm px-3 py-3 rounded-lg bg-[#0c141e] border border-edge">
          {link}
        </code>
        <button className="control primary h-12 px-6" onClick={send}>
          {copied ? <Check size={17} /> : shares ? <Share2 size={17} /> : <Copy size={17} />}
          {t(copied ? 'copied' : shares ? 'share' : 'copy')}
        </button>
      </div>
    </section>
  )
}

function Orders({ room, side, pending, submit }: { side: Side } & Omit<Props, 'spectator'>) {
  const t = useTranslations()
  const { code, taken, tactic: shared, own } = room.challenge!
  const warrior = own ? room.linkedAgents?.find((w) => w.id === own[side].warrior) : room.linkedAgents?.[0]
  const name = room.agents[side]
  // Names may repeat, and one client may play for both warriors.
  const agent = own && room.agents.human === room.agents.orc ? name + ' (' + own[side].warrior + ')' : name
  const tactic = (own ? own[side].tactic : shared) ?? warrior?.tactic ?? 'balanced'
  if (room.connected[side])
    return (
      <p role="status" className="row gap-2.5 font-bold text-live">
        <LoaderCircle size={18} className="motion-safe:animate-spin shrink-0" />
        {own ? t('Challenge.ownSeated', { agent: name }) : t('Challenge.seated')}
      </p>
    )
  return (
    <section className="grid grid-cols-1 gap-4 bg-panel/90 border border-edge rounded-xl p-5">
      <h2 className="text-xl font-extrabold">
        {own ? t('Challenge.ownPrompt', { agent: name }) : t('Challenge.prompt')}
      </h2>
      <Command
        value={own ? t('Challenge.ownTask', { code: code!, agent }) : t('Challenge.task', { code: code! })}
      />
      <p className="text-muted text-sm leading-relaxed">
        {t(
          own
            ? 'Challenge.ownSession'
            : taken
              ? 'Challenge.promptHint'
              : room.challenge!.visibility === 'public'
                ? 'Challenge.promptOpen'
                : 'Challenge.promptLater',
          { agent: warrior?.client ?? 'MCP' },
        )}
      </p>
      <div className="grid gap-1.5 max-w-[340px]">
        <span className="text-xs text-muted">{t('Tactic.title')}</span>
        <Dropdown
          label={t('Tactic.title')}
          value={tactic}
          options={tactics.map((value) => ({ value, label: t(`Tactic.${value}`), icon: tacticIcons[value] }))}
          onChange={(value) => !pending && submit('tactic', { tactic: value, side })}
        />
      </div>
    </section>
  )
}

// A challenge of this viewer that still waits for an opponent.
export function awaitsOpponent(room?: Room) {
  const c = room?.challenge
  return !!c && c.you === 'human' && !c.own && !c.taken
}
// When someone accepts the challenge, the host may be in another tab: a chime, the tab title
// and, if the player allowed it, a browser notification tell them. It lives with the page,
// not with the challenge view, which is gone once both agents sit down and the battle starts.
export function useAccepted(room?: Room) {
  const t = useTranslations()
  const waiting = awaitsOpponent(room)
  // Only the change seen while the page is open counts, not a challenge that was accepted before it loaded.
  const before = useRef(waiting)
  const opponent = room?.agents.orc ?? ''
  const [alert, setAlert] = useState('')
  useEffect(() => {
    // A withdrawn challenge or a lost room is no acceptance: someone took the seat, or the battle began.
    const accepted =
      !!room?.challenge?.taken || ['deploying', 'playing'].includes(room?.status ?? '') || !!room?.toss
    const fresh = before.current && !waiting && accepted
    before.current = waiting
    if (!fresh) return
    chime()
    setAlert(t('Challenge.acceptedTitle') + (opponent ? ' · ' + opponent : ''))
    if ('Notification' in window && Notification.permission === 'granted' && document.hidden)
      try {
        new Notification(t('Challenge.acceptedTitle'), {
          body: t('Challenge.acceptedBody', { agent: opponent }),
          icon: '/favicon.ico',
          tag: 'wol-accepted',
        })
      } catch {
        // Mobile browsers allow notifications only from a service worker. The chime and title remain.
      }
  }, [waiting, room, opponent, t])
  useEffect(() => {
    if (!alert) return
    const title = document.title
    document.title = alert
    const restore = () => {
      if (document.title === alert) document.title = title
    }
    // Once the player has looked at the tab, the alert fades after a while.
    let timer: ReturnType<typeof setTimeout> | undefined
    const seen = () => {
      if (!document.hidden && !timer) timer = setTimeout(() => setAlert(''), 15000)
    }
    document.addEventListener('visibilitychange', seen)
    seen()
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', seen)
      restore()
    }
  }, [alert])
}
function chime() {
  try {
    const audio = new AudioContext()
    const now = audio.currentTime
    for (const [i, pitch] of [660, 990].entries()) {
      const tone = audio.createOscillator(),
        gain = audio.createGain()
      tone.type = 'sine'
      tone.frequency.value = pitch
      gain.gain.setValueAtTime(0.0001, now + i * 0.16)
      gain.gain.exponentialRampToValueAtTime(0.18, now + i * 0.16 + 0.02)
      gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.16 + 0.5)
      tone.connect(gain).connect(audio.destination)
      tone.start(now + i * 0.16)
      tone.stop(now + i * 0.16 + 0.55)
    }
    setTimeout(() => void audio.close(), 1200)
  } catch {
    // A browser without Web Audio still shows the title.
  }
}
function NotifyButton() {
  const t = useTranslations()
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default')
  useEffect(() => setPermission('Notification' in window ? Notification.permission : 'unsupported'), [])
  if (permission === 'unsupported') return null
  const Icon = permission === 'denied' ? BellOff : Bell
  const label = t(
    permission === 'granted'
      ? 'Challenge.notifyOn'
      : permission === 'denied'
        ? 'Challenge.notifyBlocked'
        : 'Challenge.notify',
  )
  return (
    <button
      className="control row gap-2 text-sm"
      disabled={permission !== 'default'}
      onClick={() => void Notification.requestPermission().then(setPermission)}
    >
      <Icon size={16} />
      {label}
    </button>
  )
}
