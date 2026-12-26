'use client'
import { useEffect, useState } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import { ArrowLeft, Plus, Check, Copy, Pencil, Timer } from 'lucide-react'
import { useRouter } from '../i18n/navigation'
import { portraitUrl, warriorLimit, type Hero, type Warrior, type Member } from '../warriors'
import { HeroPicker } from './HeroPicker'
import { WarriorPanel, type AccessAction } from './WarriorPanel'
import { RankBadge } from './RankBadge'
import { rankOf } from '../ranks'
import { useOrigin } from './Origin'
import { Header, Modal, PlayerAvatar, type PlayerSummary } from './Header'
import { Connections, SetupAgent } from './Connections'
import { AccountSafety } from './AccountSafety'
import { EditPlayer } from './EditPlayer'
import { pendingDuel } from './Challenge'
import type { Connection as Device } from '../warriors'
import { mcpConfig, mcpEndpoint } from '../pairing'

export type Player = PlayerSummary & {
  id: string
  agents: Member[]
  connections: Device[]
  google: number
  recovery: number
}
type Issued = { id: string; token: string }

function Connection({ issued, close }: { issued: Issued; close: () => void }) {
  const origin = useOrigin()
  const t = useTranslations('Profile')
  const [copied, setCopied] = useState('')
  const [fallback, setFallback] = useState('')
  const endpoint = mcpEndpoint(origin)
  const server = 'waroflight_' + issued.id.slice(0, 8)
  async function copy(kind: string, value: string) {
    setFallback('')
    try {
      await navigator.clipboard.writeText(value)
      setCopied(kind)
      setTimeout(() => setCopied(''), 2000)
    } catch {
      setFallback(value)
    }
  }
  function icon(kind: string) {
    return copied === kind ? <Check size={16} /> : <Copy size={16} />
  }
  return (
    <div className="grid grid-cols-1 gap-4">
      <div className="row justify-between gap-2">
        <h2 className="font-bold text-lg">{t('connectAgent')}</h2>
        <span className="font-mono text-xs text-muted">{issued.id.slice(0, 8)}</span>
      </div>
      <p role="status" className="row gap-2 text-gold text-sm font-semibold">
        <Timer size={15} />
        {t('waiting')}
      </p>
      <details open className="text-sm leading-relaxed">
        <summary className="text-human cursor-pointer font-semibold">{t('setup')}</summary>
        <div className="grid grid-cols-1 gap-3 mt-3">
          <p className="text-muted">{t('configure', { agent: server })}</p>
          <button
            className="row gap-2 bg-[#0b141e] p-3 rounded-lg border border-edge hover:border-cyan"
            onClick={() => copy('url', endpoint)}
          >
            <code className="text-xs wrap-anywhere text-left mr-auto">{endpoint}</code>
            {icon('url')}
          </button>
          <button
            className="control min-h-11 h-auto py-2 text-[13px]"
            onClick={() => copy('header', 'Bearer ' + issued.token)}
          >
            {icon('header')}
            {t('header')}
          </button>
          <button
            className="row gap-2 text-human"
            onClick={() => copy('json', mcpConfig(origin, issued.token, server))}
          >
            {icon('json')}
            {t('configJson')}
          </button>
        </div>
      </details>
      {fallback && (
        <label className="text-sm text-muted">
          {t('fallback')}
          <textarea
            readOnly
            onFocus={(e) => e.target.select()}
            value={fallback}
            className="block w-full bg-[#0b141e] rounded-lg p-3 text-ink mt-2"
          />
        </label>
      )}
      <p className="text-muted text-xs leading-relaxed border-t border-edge pt-3">{t('secret')}</p>
      <button className="row gap-2 text-muted justify-center text-sm" onClick={close}>
        <ArrowLeft size={15} />
        {t('back')}
      </button>
    </div>
  )
}

export function GoogleSignIn({ ready, code, commander }: {
  ready: boolean
  code?: string
  commander?: { race: Hero['race']; name: string }
}) {
  const origin = useOrigin()
  const join = useTranslations('Join')
  const t = useTranslations('Profile'),
    locale = useLocale()
  const error = new URLSearchParams(location.search).get('auth')
  return (
    <form
      method="post"
      action={'/api/auth/google?locale=' + locale + (commander ? '&join=1' : code ? '&pair=' + encodeURIComponent(code) : '')}
      className={'grid grid-cols-1 gap-5' + (commander ? ' max-w-[440px]' : '')}
    >
      {commander && (
        <>
          <input type="hidden" name="race" value={commander.race} />
          <input type="hidden" name="name" value={commander.name} />
        </>
      )}
      <button className={commander ? 'join-google' : 'control h-11 gap-3'} disabled={!!commander && !commander.name}>
        <span className="grid place-items-center size-8 rounded-full bg-white shadow-sm">
          <svg viewBox="0 0 18 18" className="size-5" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M17.64 9.205c0-.639-.057-1.252-.164-1.841H9v3.481h4.844a4.14 4.14 0 0 1-1.796 2.716v2.258h2.909c1.701-1.566 2.683-3.874 2.683-6.614Z"
            />
            <path
              fill="#34A853"
              d="M9 18c2.43 0 4.467-.806 5.956-2.18l-2.909-2.258c-.805.54-1.835.859-3.047.859-2.344 0-4.328-1.583-5.036-3.711H.957v2.332A9 9 0 0 0 9 18Z"
            />
            <path
              fill="#FBBC05"
              d="M3.964 10.71A5.41 5.41 0 0 1 3.682 9c0-.593.102-1.17.282-1.71V4.958H.957A9 9 0 0 0 0 9c0 1.451.348 2.826.957 4.042z"
            />
            <path
              fill="#EA4335"
              d="M9 3.58c1.321 0 2.507.454 3.44 1.345l2.581-2.58C13.464.89 11.426 0 9 0A9 9 0 0 0 .957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58Z"
            />
          </svg>
        </span>
        {commander ? join('start') : t('google')}
      </button>
      {!ready ? (
        <details open={error === 'setup'} className="text-[13px] text-muted leading-relaxed">
          <summary className="text-gold cursor-pointer">{t('googleMissing')}</summary>
          <p className="mt-2">{t('googleSetup')}</p>
          <code className="block mt-2 p-2 rounded-lg select-all wrap-anywhere bg-[#0b141e] text-ink">
            {origin}/api/auth/google/callback
          </code>
        </details>
      ) : (
        error &&
        error !== 'setup' && (
          <p className="text-orc" role="alert">
            {t(error === 'cancelled' ? 'googleCancel' : 'googleError')}
          </p>
        )
      )}
    </form>
  )
}
export function Profile() {
  const router = useRouter()
  const [chosen, select] = useState('')
  const race = useTranslations('Arena')
  const t = useTranslations('Profile')
  const account = useTranslations('Account')
  const [editing, edit] = useState(false)
  const [player, setPlayer] = useState<Player | null>(null)
  const [ready, setReady] = useState<boolean>()
  const [issued, setIssued] = useState<Issued>()
  const [busy, setBusy] = useState(true)
  const [failed, setFailed] = useState(false)
  const [beforeSetup, startSetup] = useState<string[]>()
  const setup = !!beforeSetup
  const openSetup = () =>
    player?.connections.length || player?.agents.some((a) => a.status === 'linked')
      ? startSetup(player.connections.map((c) => c.id))
      : router.push('/join')
  // Everything before the first commander happens on its own page.
  const newcomer = ready !== undefined && (!player || (!player.agents.length && !player.connections.length))
  useEffect(() => {
    if (newcomer) router.replace('/join' + location.search)
  }, [newcomer, router])
  // Google and other sign-ins end here. A player who came by a challenge link goes back to it.
  const armed = !!player?.agents.some((a) => a.status === 'linked')
  useEffect(() => {
    const duel = armed && sessionStorage.getItem(pendingDuel)
    if (duel) router.replace('/duel/' + duel)
  }, [armed, router])
  const [locked, lock] = useState(false)
  const [connected, setConnected] = useState('')
  // The hero of a warrior being created. Race and portrait are final once it exists.
  const [recruit, setRecruit] = useState<Hero>()
  const waiting = player?.agents.some((a) => a.status === 'pending')
  useEffect(() => {
    if (busy && ready !== undefined) return
    const controller = new AbortController()
    let checking = false
    async function refresh() {
      if (checking || (document.hidden && ready !== undefined)) return
      checking = true
      try {
        const res = await fetch('/api/account', { cache: 'no-store', signal: controller.signal })
        if (!res.ok) throw Error()
        const data: { profile: Player | null; googleReady: boolean } = await res.json()
        if (controller.signal.aborted) return
        setPlayer(data.profile)
        if (beforeSetup) {
          const newlyAdded = data.profile?.connections?.find((c) => !beforeSetup.includes(c.id))
          if (newlyAdded) {
            setConnected(newlyAdded.client)
            startSetup(undefined)
          } else if (!data.profile) startSetup(undefined)
        }
        setReady(data.googleReady)
        setFailed(false)
        if (issued) {
          const active = data.profile?.agents.find((a) => a.id === issued.id)
          if (active?.status !== 'pending') {
            setIssued(undefined)
            if (active?.status === 'linked') setConnected(active.name)
          }
        }
      } catch {
        if (!controller.signal.aborted) setFailed(true)
      } finally {
        checking = false
        if (!controller.signal.aborted) setBusy(false)
      }
    }
    if (ready === undefined) void refresh()
    const timer = setInterval(refresh, waiting || setup ? 2000 : 8000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [ready, busy, waiting, issued, beforeSetup, setup])

  async function action(
    kind: 'create' | 'forget' | 'assign' | AccessAction | 'customize',
    id?: string,
    changes?: Warrior | Hero | { connection: string },
  ) {
    setBusy(true)
    setFailed(false)
    setConnected('')
    lock(false)
    try {
      const res = await fetch('/api/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: kind, id, ...changes }),
      })
      if (kind === 'assign' && res.status === 409) {
        lock(true)
        setFailed(true)
        return false
      }
      if (kind === 'create' && res.status === 409) {
        setPlayer((await res.json()).profile)
        return false
      }
      if (!res.ok) throw Error()
      const data = await res.json()
      setPlayer(data.profile)
      setIssued(data.issued)
      if (data.created) select(data.created)
      if (data.issued) select(data.issued.id)
      return true
    } catch {
      setFailed(true)
      return false
    } finally {
      setBusy(false)
    }
  }
  const selected = player?.agents.find((a) => a.id === chosen) ?? player?.agents[0]
  const hasAgent = !!player?.connections?.length
  const pairing = player?.agents.find((a) => a.id === issued?.id)
  function createMatch(agentId?: string) {
    router.push({ pathname: '/arena', query: { create: '1', warrior: agentId } })
  }
  return (
    <>
      <Header account={player} create={() => createMatch()} creating={busy} />
      <main className="mountains min-h-[calc(100dvh-48px)] desk:min-h-[calc(100dvh-54px)] grid grid-cols-1 place-items-center px-3 py-5 sm:p-8">
        {!player || newcomer || issued ? (
          <section className="w-full max-w-[550px] bg-panel rounded-2xl overflow-hidden border border-[#38546c] shadow-2xl">
            <div className="row h-[140px] bg-[#112739]">
              {pairing ? (
                <img
                  alt=""
                  src={portraitUrl(pairing)}
                  className="mask-r-from-55% h-full w-[36%] object-cover shrink-0"
                />
              ) : (
                <div className="commander mask-r-from-55% h-full w-[36%] bg-left shrink-0" />
              )}
              <div className="pr-4 min-w-0">
                <p className="cap text-human mb-2">War of Light　/　{t('account')}</p>
                <h1 className="font-extrabold text-xl sm:text-[28px] leading-tight wrap-anywhere">
                  {pairing?.name ?? player?.name ?? t('title')}
                </h1>
              </div>
            </div>
            <div className="grid grid-cols-1 gap-5 p-5 sm:p-8">
              {issued ? (
                <Connection issued={issued} close={() => setIssued(undefined)} />
              ) : (
                <p className="text-muted">{t('loading')}</p>
              )}
            </div>
          </section>
        ) : (
          <div className="w-full max-w-[1020px]">
            <div className="row gap-4 mb-5">
              <button
                className="group relative shrink-0 rounded-full"
                title={account('edit')}
                aria-label={account('edit')}
                onClick={() => edit(true)}
              >
                <PlayerAvatar player={player} hero />
                <span className="absolute -right-0.5 -top-0.5 size-7 grid place-items-center rounded-full border border-edge bg-panel text-muted shadow-md group-hover:text-gold group-hover:border-gold transition">
                  <Pencil size={13} />
                </span>
              </button>
              <div className="min-w-0 flex-1">
                <p className="cap text-gold mb-1">
                  War of Light　/　{t('account')}　·　{player.id.slice(0, 8)}
                </p>
                <h1 className="font-extrabold text-2xl sm:text-3xl truncate">{player.name}</h1>
              </div>
              {editing && (
                <EditPlayer
                  player={player}
                  close={() => edit(false)}
                  saved={(profile) => setPlayer(profile as Player)}
                />
              )}
            </div>
            <AccountSafety
              google={!!player.google}
              recovery={!!player.recovery}
              ready={!!ready}
              busy={busy}
              refresh={(profile) => setPlayer(profile as Player)}
            />
            {connected && (
              <p className="row gap-2 text-live mb-4" role="status">
                <Check size={16} />
                {t('connected', { agent: connected })}
              </p>
            )}
            <div className="grid grid-cols-1 desk:grid-cols-[308px_1fr] gap-4 sm:gap-6 items-start">
              <div className="grid grid-cols-1 gap-4">
                <aside className="bg-panel rounded-xl border border-edge shadow-lg p-4 grid grid-cols-1 gap-3">
                  <h2 className="font-extrabold text-lg">
                    {t('agents')}{' '}
                    <span className="text-muted ml-1 text-sm">
                      {player.agents.length} / {warriorLimit}
                    </span>
                  </h2>
                  {selected && (
                    <div className="grid grid-cols-1 min-[440px]:grid-cols-2 desk:grid-cols-1 gap-2 max-h-[36dvh] desk:max-h-[48dvh] overflow-y-auto journal">
                      {player.agents.map((a) => (
                        <button
                          key={a.id}
                          aria-pressed={selected.id === a.id}
                          onClick={() => {
                            select(a.id)
                            setConnected('')
                          }}
                          disabled={busy}
                          className="row text-left bg-[#0c141e] border border-edge hover:border-human/60 rounded-lg aria-pressed:border-human aria-pressed:bg-[#182c3c] p-2 gap-2 sm:gap-3"
                        >
                          <span className="relative shrink-0">
                            <img className="size-9 sm:size-12 rounded-md" src={portraitUrl(a)} alt="" />
                            <RankBadge
                              race={a.race}
                              rank={rankOf(a.experience)}
                              experience={a.experience}
                              className="absolute -right-2.5 -top-2.5 size-8 sm:size-9 origin-top-right"
                            />
                          </span>
                          <span className="min-w-0 flex-1">
                            <b className="block truncate">{a.name}</b>
                            <span className="block truncate text-xs text-muted">
                              {race(a.race)} · {a.id.slice(0, 4)}
                            </span>
                          </span>
                          <span
                            className={
                              'rounded-full shrink-0 size-2 ' +
                              (a.status === 'linked'
                                ? 'bg-live'
                                : a.status === 'disconnected'
                                  ? 'bg-muted'
                                  : 'bg-gold')
                            }
                            role="img"
                            title={t(a.status)}
                            aria-label={t(a.status)}
                          />
                        </button>
                      ))}
                    </div>
                  )}
                  {hasAgent &&
                    (player.agents.length >= warriorLimit ? (
                      <p role="status" className="text-xs text-muted leading-relaxed">
                        {t('limit', { count: warriorLimit })}
                      </p>
                    ) : (
                      <button
                        className={'control ' + (!selected ? 'primary' : '')}
                        disabled={busy}
                        onClick={() => setRecruit({ race: 'human', portrait: 0 })}
                      >
                        <Plus size={16} />
                        {t('add')}
                      </button>
                    ))}
                </aside>
                <Connections
                  items={player.connections ?? []}
                  setup={openSetup}
                  busy={busy}
                  forget={(id) => action('forget', id)}
                />
                {setup && <SetupAgent close={() => startSetup(undefined)} />}
              </div>
              {selected ? (
                <WarriorPanel
                  key={selected.id}
                  agent={selected}
                  connections={player.connections ?? []}
                  setup={openSetup}
                  assign={(connection) => action('assign', selected.id, { connection })}
                  busy={busy}
                  fight={() => createMatch(selected.id)}
                  save={(w) => action('customize', w.id, w)}
                  access={(kind) => action(kind, selected.id)}
                />
              ) : (
                hasAgent && (
                  <section className="row rounded-xl bg-panel border border-edge overflow-hidden">
                    <div className="commander bg-left mask-r-from-55% w-[36%] shrink-0 h-40" />
                    <p className="p-4 text-muted leading-relaxed">{t('empty')}</p>
                  </section>
                )
              )}
            </div>
          </div>
        )}
        {recruit && (
          <Modal wide title={t('newWarrior')} close={() => setRecruit(undefined)}>
            <HeroPicker value={recruit} onChange={setRecruit} />
            <button
              className="control primary mt-4 w-full sm:w-auto sm:min-w-44"
              disabled={busy}
              onClick={async () => {
                if (await action('create', undefined, recruit)) setRecruit(undefined)
              }}
            >
              <Plus size={16} />
              {t('create')}
            </button>
          </Modal>
        )}
        {failed && (
          <p
            role="alert"
            className="fixed z-50 bottom-5 max-w-sm p-4 rounded-lg border border-orc bg-panel text-orc"
          >
            {t(locked ? 'locked' : 'error')}
          </p>
        )}
      </main>
    </>
  )
}
