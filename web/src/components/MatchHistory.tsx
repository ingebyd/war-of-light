'use client'
import { useEffect, useState } from 'react'
import { useTranslations, useLocale } from 'next-intl'
import { ChevronDown, Hand, History, Users, Trophy } from 'lucide-react'
import { cell } from '../../../src/match'
import { label } from '../../../src/optics'
import { spoken } from '../banter'
import { destroyed } from '../destroyed'
import { portraitUrl, type Battle, type Member, type Replay } from '../warriors'
import { Link, useRouter } from '../i18n/navigation'
import { Header, type PlayerSummary } from './Header'
import { Entries, request } from './Entries'

type Player = PlayerSummary & { id: string; agents: Member[] }

export function MatchHistory({ warrior }: { warrior?: string }) {
  const t = useTranslations()
  const router = useRouter()
  const [player, setPlayer] = useState<Player | null>()
  const [failed, fail] = useState(false)
  const [retry, refresh] = useState(0)
  useEffect(() => {
    let controller: AbortController
    async function load() {
      controller?.abort()
      controller = new AbortController()
      const { signal } = controller
      try {
        const response = await fetch('/api/account', { cache: 'no-store', signal })
        if (!response.ok) throw Error()
        const data = await response.json()
        if (!signal.aborted) {
          setPlayer(data.profile)
          fail(false)
        }
      } catch {
        if (!signal.aborted) fail(true)
      }
    }
    load()
    window.addEventListener('focus', load)
    return () => {
      controller.abort()
      window.removeEventListener('focus', load)
    }
  }, [retry])
  const agents = player?.agents ?? []
  const filtered = warrior ? agents.filter((a) => a.id === warrior) : agents
  const unavailable = !!warrior && !filtered.length
  const games = filtered.reduce((n, a) => n + a.games, 0)
  const wins = filtered.reduce((n, a) => n + a.wins, 0)
  const filterStyle = (active: boolean) =>
    'row gap-2 px-3 min-h-12 border rounded-lg text-sm font-bold max-w-full ' +
    (active ? 'border-cyan text-cyan bg-[#142d3f]' : 'border-edge bg-panel hover:border-human')
  return (
    <>
      <Header
        account={player ?? null}
        create={() => router.push({ pathname: '/arena', query: { create: '1' } })}
        creating={false}
        query={warrior ? { warrior } : {}}
      />
      <main className="mountains min-h-[calc(100dvh-48px)] desk:min-h-[calc(100dvh-54px)] px-3 py-6 sm:p-8">
        <div className="mx-auto max-w-[1020px] grid grid-cols-1 gap-5">
          <div className="row flex-wrap gap-3 justify-between">
            <div>
              <div className="cap text-gold">War of Light　/　{t('Nav.arena')}</div>
              <h1 className="text-2xl sm:text-3xl font-extrabold mt-1">{t('Nav.history')}</h1>
            </div>
            {player && !unavailable && !!agents.length && (
              <div className="row gap-2 text-muted font-semibold text-sm">
                {t('Profile.games')} <b className="text-ink">{games}</b>
                <Trophy size={16} className="text-gold ml-2" />
                {t('Profile.wins')} <b className="text-gold">{wins}</b>
              </div>
            )}
          </div>
          {failed ? (
            <div role="alert" className="row gap-3 flex-wrap">
              {t('Profile.error')}
              <button className="control" onClick={() => refresh((n) => n + 1)}>
                {t('History.again')}
              </button>
            </div>
          ) : player === undefined ? (
            <p role="status">{t('Profile.fetching')}</p>
          ) : (
            <>
              {player && (agents.length > 0 || unavailable) && (
                <div className="row flex-wrap gap-2" role="group" aria-label={t('History.filter')}>
                  <Link
                    href="/history"
                    className={filterStyle(!warrior)}
                    aria-current={!warrior ? 'page' : undefined}
                  >
                    <Users size={18} />
                    {t('History.all')}
                  </Link>
                  {agents.map((a) => (
                    <Link
                      key={a.id}
                      className={filterStyle(warrior === a.id)}
                      aria-current={warrior === a.id ? 'page' : undefined}
                      href={{ pathname: '/history', query: { warrior: a.id } }}
                    >
                      <img src={portraitUrl(a)} alt="" className="rounded-md size-8" />
                      <span className="truncate">{a.name}</span>
                      {agents.some((other) => other !== a && other.name === a.name) && (
                        <small className="font-mono text-muted">{a.id.slice(0, 6)}</small>
                      )}
                      <span className="text-muted text-xs">{a.games}</span>
                    </Link>
                  ))}
                </div>
              )}
              {!player || unavailable || !games ? (
                <section className="grid justify-items-center gap-3 rounded-xl border border-edge bg-panel px-5 py-14 text-center">
                  <History size={32} className="text-gold mb-1" />
                  <h2 className="text-lg font-bold">
                    {t(
                      !player
                        ? 'History.signIn'
                        : unavailable
                          ? 'History.unavailable'
                          : warrior
                            ? 'History.noWarrior'
                            : 'History.empty',
                    )}
                  </h2>
                  {player && !unavailable && <p className="text-muted text-sm">{t('History.hint')}</p>}
                  {!unavailable && (
                    <Link className="control mt-3 text-sm" href="/profile">
                      {t('Nav.profile')}
                    </Link>
                  )}
                </section>
              ) : (
                <div className="grid grid-cols-1 gap-3">
                  <Entries<Battle>
                    key={player.id + warrior + games}
                    action="history"
                    id={warrior}
                    empty={t('History.empty')}
                    render={(b) => (
                      <Entry
                        key={b.room + b.game + b.side}
                        battle={b}
                        hero={agents.find((a) => a.id === b.warriorId)}
                      />
                    )}
                  />
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </>
  )
}
// Battles of one warrior, shown in its profile tab.
export function WarriorHistory({ agent }: { agent: Member }) {
  const t = useTranslations()
  if (!agent.games)
    return (
      <section className="grid justify-items-center gap-3 px-5 py-10 text-center">
        <History size={28} className="text-gold" />
        <h2 className="font-bold">{t('History.noWarrior')}</h2>
        <p className="text-muted text-sm">{t('History.hint')}</p>
      </section>
    )
  return (
    <div className="grid grid-cols-1 gap-3">
      <Entries<Battle>
        key={agent.id + agent.games}
        action="history"
        id={agent.id}
        empty={t('History.empty')}
        render={(b) => <Entry key={b.room + b.game + b.side} battle={b} hero={agent} />}
      />
    </div>
  )
}
function Entry({ battle: b, hero }: { battle: Battle; hero?: Member }) {
  const t = useTranslations()
  const locale = useLocale()
  const [open, toggle] = useState(false)
  const [replay, setReplay] = useState<Replay>()
  const [error, fail] = useState('')
  const ref = { id: b.warriorId, room: b.room, game: b.game }
  async function expand() {
    toggle(!open)
    if (open || replay || b.moves === null) return
    fail('')
    try {
      setReplay(await request<Replay>({ ...ref, action: 'replay' }))
    } catch {
      fail(t('Profile.error'))
    }
  }
  return (
    <div className="rounded-xl bg-panel border border-edge shadow-lg">
      <button
        onClick={expand}
        className="row gap-2 sm:gap-4 w-full text-left p-3 sm:p-5 rounded-xl hover:bg-white/5"
        aria-expanded={open}
      >
        {hero && (
          <img alt="" className="size-10 sm:size-12 rounded-lg border border-edge" src={portraitUrl(hero)} />
        )}
        <div className="flex-1 min-w-0">
          <b className="block wrap-anywhere">
            {b.warrior + ' '}
            {b.opponent ? 'vs ' + b.opponent : b.room.slice(0, 8)}
          </b>
          <p className="text-muted text-xs mt-1">
            {b.ended &&
              new Date(b.ended).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }) + ' · '}
            {t('Arena.game', { number: b.game })}
            {b.moves !== null && ' · ' + t('Profile.moves', { number: b.moves })}
          </p>
        </div>
        <b className={b.outcome === 'win' ? 'text-live' : b.outcome === 'loss' ? 'text-orc' : 'text-muted'}>
          {t(`Profile.${b.outcome}`)}
        </b>
        <ChevronDown size={16} className={open ? 'rotate-180' : ''} />
      </button>
      {open && (
        <div className="px-3 pb-4 sm:px-5 grid grid-cols-1 gap-3">
          {!!b.hasBoard && (
            <Link
              className="control"
              href={{ pathname: '/', query: { room: b.room + '~' + b.game, watch: '1' } }}
              target="_blank"
              rel="noopener"
            >
              {t('Profile.finalBoard')}
            </Link>
          )}
          {replay ? (
            <div
              role="region"
              aria-label={t('History.turns')}
              className="divide-y divide-edge border-y border-edge"
            >
              {replay.turns.map((turn, i) => {
                const { side, action, from, shot, assisted } = turn
                const lost = destroyed(turn)
                return (
                  <div key={i} className="py-3 text-sm">
                    <div className="row gap-2 flex-wrap">
                      <b className={side === 'human' ? 'text-human' : 'text-orc'}>
                        {i + 1}.{action.kind === 'pass' ? '' : ' ' + label(from)}
                      </b>
                      <span>{t(`Log.${action.kind}`, { to: label(cell(action.to)) })}</span>
                      {assisted && <Hand size={13} className="text-gold" aria-label={t('Assist.played')} />}
                      {shot.end !== 'none' && (
                        <span className="text-muted ml-auto">
                          {lost
                            ? t('Log.destroyed', { role: lost.role, cell: label(lost.at) })
                            : t(`Log.${shot.end}`, { cell: label(shot.points.at(-1)!) })}
                        </span>
                      )}
                    </div>
                    {replay.remarks?.[i] && (
                      <p className="text-muted mt-1 wrap-anywhere">{spoken(replay.remarks[i], locale)}</p>
                    )}
                  </div>
                )
              })}
              {replay.resigned && <p className="text-gold py-2 text-xs">{t('Profile.resigned')}</p>}
              {replay.timeout && <p className="text-gold py-2 text-xs">{t('Profile.timeout')}</p>}
            </div>
          ) : b.moves === null ? (
            <span>{t('Profile.legacyGame')}</span>
          ) : (
            !error && <span>{t('Profile.fetching')}</span>
          )}
          {error && (
            <span role="alert" className="text-orc text-xs">
              {error}
            </span>
          )}
        </div>
      )}
    </div>
  )
}
