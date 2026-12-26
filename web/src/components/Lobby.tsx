'use client'

import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useLocale, useTranslations } from 'next-intl'
import {
  ArrowRight,
  Bot,
  Eye,
  Globe,
  LockKeyhole,
  MountainSnow,
  Radio,
  Swords,
  Timer,
  TimerOff,
  Trophy,
  UserRoundPlus,
  X,
} from 'lucide-react'
import { Link, useRouter } from '../i18n/navigation'
import {
  defaults,
  minRoundMinutes,
  moveLimitFits,
  moveLimits,
  openings,
  roomRequest,
  roundChoices,
  type Listing,
  type LobbyData,
  type Options,
  type SeriesCard,
  type Visibility,
} from '../model'
import { portraitUrl, type Race } from '../warriors'
import { Header, Modal } from './Header'
import { Dropdown } from './Dropdown'
import { LeaderRows } from './Leaderboard'
import type { Leader } from '../server/series'

export interface LobbyProps {
  create: boolean
  friend?: boolean
  warrior?: string
  leaders: Leader[]
  recent: SeriesCard[]
}

export function MatchTerms({ options, arenaMap }: Pick<Listing, 'options' | 'arenaMap'>) {
  const t = useTranslations()
  return (
    <div className="row gap-x-5 gap-y-2 flex-wrap text-sm text-muted" aria-label={t('Lobby.terms')}>
      <span className="row gap-2">
        <MountainSnow size={16} className="text-gold" />
        {t(`Arena.${arenaMap ?? 'byOpener'}`)} · {t(`Deploy.${options.opening}`)}
      </span>
      <span className="row gap-2">
        <Timer size={16} className="text-gold" />
        {t('Setup.minutes', { count: options.minutes })}
      </span>
      {!!options.moveLimit && (
        <span className="row gap-2">
          <TimerOff size={16} className="text-gold" />
          {t('Setup.moveLimit')}: {t('Setup.minutes', { count: options.moveLimit })}
        </span>
      )}
      <span className="row gap-2">
        <Trophy size={16} className="text-gold" />
        {t('Setup.rounds', { count: options.rounds })}
      </span>
      {!options.remarks && <span>{t('Lobby.disabled')}</span>}
    </div>
  )
}

function raceStyle(race: Race) {
  if (race === 'beast') return { border: 'border-beast/60', text: 'text-beast' }
  if (race === 'orc') return { border: 'border-orc/60', text: 'text-orc' }
  if (race === 'elf') return { border: 'border-elf/60', text: 'text-elf' }
  if (race === 'undead') return { border: 'border-undead/60', text: 'text-undead' }
  return { border: 'border-human/60', text: 'text-human' }
}
function Fighter({ hero, created }: { hero: Listing['host']; created?: number }) {
  const t = useTranslations()
  const locale = useLocale()
  const style = raceStyle(hero.race)
  return (
    <div className="row gap-2.5 sm:gap-4 min-w-0">
      <img
        src={portraitUrl(hero)}
        alt=""
        className={'size-12 sm:size-16 rounded-lg border shadow-lg ' + style.border}
      />
      <div className="min-w-0">
        <b className="block truncate text-base sm:text-lg font-extrabold" title={hero.name}>
          {hero.name}
        </b>
        <span className={'font-bold text-xs sm:text-sm ' + style.text}>{t(`Arena.${hero.race}`)}</span>
        {created && (
          <time className="text-xs text-muted" dateTime={new Date(created).toISOString()}>
            {' '}
            · {new Date(created).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' })}
          </time>
        )}
      </div>
    </div>
  )
}

function BattleRow({
  match: m,
  fight,
  cancel,
  pending,
}: {
  match: Listing
  fight: () => void
  cancel: () => void
  pending: boolean
}) {
  const t = useTranslations()
  const live = m.phase === 'live'
  const href =
    m.code && m.visibility === 'private'
      ? '/duel/' + m.code
      : {
          pathname: '/',
          query: { room: m.id, ...(!m.you ? { watch: '1' } : m.you === 'orc' ? { join: 'orc' } : {}) },
        }
  return (
    <article className="rounded-xl border border-edge bg-linear-to-r from-[#142233] to-panel hover:border-[#48627e] p-4 sm:p-5 grid items-center grid-cols-1 sm:grid-cols-[minmax(0,1fr)_auto] gap-4 shadow-lg">
      {m.phase === 'open' ? (
        <div className="grid grid-cols-1 gap-3">
          <Fighter hero={m.host} created={m.created} />
          <MatchTerms options={m.options} arenaMap={m.arenaMap} />
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3">
          <div className="row gap-3 flex-wrap text-muted text-xs">
            {m.visibility === 'private' && (
              <span className="row gap-1">
                <LockKeyhole size={13} />
                {t('Lobby.private')}
              </span>
            )}
            {live ? (
              <>
                <span className="row gap-1.5 cap text-live">
                  <Radio size={15} />
                  {t('Arena.live')}
                </span>
                <span>
                  {t('Arena.round', { number: m.game, count: m.options.rounds })} ·{' '}
                  {t('Log.turn', { number: m.ply })}
                </span>
                <span className="row gap-1">
                  <Eye size={14} />
                  {m.viewers}
                </span>
              </>
            ) : (
              t('Lobby.reserved')
            )}
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 sm:gap-8 max-w-2xl">
            <Fighter hero={m.host} />
            {live ? (
              <b className="text-xl sm:text-2xl text-gold font-mono">
                {m.score.human} : {m.score.orc}
              </b>
            ) : (
              <Swords className="text-gold" size={18} />
            )}
            {m.opponent ? (
              <Fighter hero={m.opponent} />
            ) : (
              <span className="text-muted">{t('Connect.waiting')}</span>
            )}
          </div>
          <MatchTerms options={m.options} arenaMap={m.arenaMap} />
        </div>
      )}
      <div className="row gap-2 justify-end desk:min-w-40">
        {m.you && !live && (
          <button
            className="icon"
            title={t('Lobby.cancel')}
            aria-label={t('Lobby.cancel')}
            onClick={cancel}
            disabled={pending}
          >
            <X size={18} />
          </button>
        )}
        {m.you || live ? (
          <Link className="control min-w-28 max-desk:flex-1" href={href}>
            {m.you ? <ArrowRight size={17} /> : <Eye size={17} />}
            {t(m.you ? 'Lobby.enter' : 'Lobby.watch')}
          </Link>
        ) : (
          <button className="control primary h-11 min-w-32 max-desk:flex-1" onClick={fight}>
            <Swords size={18} />
            {t('Lobby.fight')}
          </button>
        )}
      </div>
    </article>
  )
}

type Command = { action: 'challenge' | 'accept' | 'cancel' | 'create'; id?: string; value?: object }
function MatchDialog({
  data,
  match,
  warrior,
  friend,
  pending,
  submit,
}: {
  friend: boolean
  data: LobbyData
  match?: Listing
  warrior?: string
  pending: boolean
  submit: (cmd: Command) => void
}) {
  const t = useTranslations()
  const [mode, access] = useState<Visibility | 'own'>(friend ? 'private' : 'public')
  // A battle between two own warriors is a private one with both seats taken at once.
  const own = !match && mode === 'own'
  const visibility = mode === 'public' ? 'public' : 'private'
  const [options, set] = useState<Options>(defaults)
  const [chosen, pick] = useState(warrior)
  // A challenge to a friend may wait for a day, so a warrior can finish its current battle first.
  const available = data.warriors.filter((w) => !w.busy || (!match && visibility === 'private'))
  const selected = available.find((w) => w.id === chosen) ?? available[0]
  const [second, pickSecond] = useState('')
  const rivals = available.filter((w) => w.id !== selected?.id)
  const rival = own ? (rivals.find((w) => w.id === second) ?? rivals[0]) : undefined
  const choice = (list: typeof available) =>
    list.map((w) => ({
      value: w.id,
      label:
        w.name +
        ' · ' +
        (w.client || t(`Arena.${w.race}`)) +
        (available.some((a) => a.id !== w.id && w.name === a.name) ? ' · ' + w.id.slice(0, 4) : ''),
      portrait: portraitUrl(w),
    }))
  const [custom, setCustom] = useState(false)
  const valid =
    Number.isInteger(options.minutes) &&
    options.minutes >= minRoundMinutes &&
    options.minutes <= 60 &&
    moveLimitFits(options.minutes, options.moveLimit || 1) &&
    (!own || !!rival)
  return (
    <>
      {match && (
        <div className="grid gap-3 pb-4 border-b border-edge">
          <Fighter hero={match.host} />
          <MatchTerms options={match.options} arenaMap={match.arenaMap} />
        </div>
      )}
      {selected ? (
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            if (valid && !pending)
              submit(
                match
                  ? { action: 'accept', id: match.id, value: { agentId: selected.id } }
                  : {
                      action: 'challenge',
                      value: { visibility, options, agentId: selected.id, rival: rival?.id },
                    },
              )
          }}
        >
          <div className="grid gap-1.5">
            <b>{t('Lobby.warrior')}</b>
            <Dropdown
              label={t('Lobby.warrior')}
              value={selected.id}
              options={choice(available)}
              onChange={pick}
            />
          </div>
          {!match && (
            <>
              <div className="grid gap-2">
                <div
                  role="group"
                  aria-label={t('Lobby.visibility')}
                  className="grid grid-cols-1 min-[420px]:grid-cols-3 gap-2"
                >
                  {(['public', 'private', 'own'] as const).map((v) => (
                    <button
                      key={v}
                      type="button"
                      aria-pressed={mode === v}
                      onClick={() => access(v)}
                      className="control px-2 aria-pressed:text-gold aria-pressed:border-gold aria-pressed:bg-[#302b25]"
                    >
                      {v === 'public' ? (
                        <Globe size={16} />
                      ) : v === 'private' ? (
                        <LockKeyhole size={16} />
                      ) : (
                        <Swords size={16} />
                      )}
                      {t(`Lobby.${v}`)}
                    </button>
                  ))}
                </div>
                <p className="text-muted text-xs">{t(`Lobby.${mode}Hint`)}</p>
              </div>
              {own && (
                <div className="grid gap-1.5">
                  <b>{t('Lobby.rival')}</b>
                  {rival ? (
                    <Dropdown
                      label={t('Lobby.rival')}
                      value={rival.id}
                      options={choice(rivals)}
                      onChange={pickSecond}
                    />
                  ) : (
                    <p role="status" className="text-sm text-orc">
                      {t('Lobby.alone')}{' '}
                      <Link href="/profile" className="underline">
                        {t('Nav.profile')}
                      </Link>
                    </p>
                  )}
                </div>
              )}
              <div className="grid gap-2">
                <div className="row justify-between gap-2">
                  <b>{t('Deploy.label')}</b>
                  <span className="row gap-1.5 text-xs text-muted">
                    <MountainSnow size={15} />
                    {t('Arena.byOpener')}
                  </span>
                </div>
                <Dropdown
                  label={t('Deploy.label')}
                  value={options.opening}
                  options={openings.map((value) => ({ value, label: t(`Deploy.${value}`) }))}
                  onChange={(opening) => set({ ...options, opening })}
                />
                <p className="text-xs text-muted">{t(`Deploy.${options.opening}Hint`)}</p>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-2 content-start">
                  <b>{t('Setup.clock')}</b>
                  <Dropdown
                    label={t('Setup.clock')}
                    value={custom ? 'custom' : String(options.minutes)}
                    options={[5, 10, 15, 30, 60]
                      .map((count) => ({ value: String(count), label: t('Setup.minutes', { count }) }))
                      .concat({ value: 'custom', label: t('Setup.custom') })}
                    onChange={(v) => {
                      setCustom(v === 'custom')
                      if (v !== 'custom') set({ ...options, minutes: Number(v) })
                    }}
                  />
                  {custom && (
                    <input
                      type="number"
                      aria-label={t('Setup.minutes', { count: 1 })}
                      min={minRoundMinutes}
                      max="60"
                      required
                      className="min-w-0 w-full rounded-lg bg-[#0c141e] border border-edge h-10 px-3"
                      value={options.minutes || ''}
                      onChange={(e) => set({ ...options, minutes: Number(e.target.value) })}
                    />
                  )}
                </div>
                <div className="grid gap-2 content-start">
                  <b>{t('Setup.format')}</b>
                  <Dropdown
                    label={t('Setup.format')}
                    value={String(options.rounds)}
                    options={roundChoices.map((count) => ({
                      value: String(count),
                      label: t('Setup.rounds', { count }),
                    }))}
                    onChange={(v) => set({ ...options, rounds: Number(v) })}
                  />
                </div>
                <p className="text-xs text-muted col-span-2">{t('Setup.drawHint')}</p>
                <div className="grid gap-2 content-start col-span-2">
                  <b>{t('Setup.moveLimit')}</b>
                  <Dropdown
                    label={t('Setup.moveLimit')}
                    value={String(options.moveLimit || 1)}
                    options={moveLimits.map((count) => ({
                      value: String(count),
                      label: t('Setup.minutes', { count }),
                    }))}
                    onChange={(v) => set({ ...options, moveLimit: Number(v) })}
                  />
                  <p className={'text-xs ' + (moveLimitFits(options.minutes, options.moveLimit || 1) ? 'text-muted' : 'text-orc')}>
                    {t(
                      moveLimitFits(options.minutes, options.moveLimit || 1)
                        ? 'Setup.moveLimitHint'
                        : 'Setup.moveLimitTooLong',
                    )}
                  </p>
                </div>
              </div>
              <button
                className="row justify-between font-bold"
                type="button"
                role="switch"
                aria-checked={options.remarks}
                onClick={() => set({ ...options, remarks: !options.remarks })}
              >
                {t('Setup.remarks')}
                <span className={'rounded-full w-10 p-1 ' + (options.remarks ? 'bg-cyan' : 'bg-edge')}>
                  <span
                    className={'block rounded-full bg-panel size-3.5 ' + (options.remarks ? 'ml-auto' : '')}
                  />
                </span>
              </button>
            </>
          )}
          <button className="control primary h-11" disabled={!valid || pending}>
            <Swords size={17} />
            {t(
              match
                ? 'Lobby.fight'
                : own
                  ? 'Lobby.duel'
                  : visibility === 'public'
                    ? 'Lobby.send'
                    : 'Challenge.create',
            )}
          </button>
        </form>
      ) : (
        <>
          <p className="text-muted">
            {t(!data.signedIn ? 'Lobby.signIn' : data.warriors.length ? 'Lobby.busy' : 'Lobby.need')}
          </p>
          <Link className="control primary" href={data.warriors.length ? '/arena' : '/profile'}>
            {t(data.warriors.length ? 'Lobby.mine' : data.signedIn ? 'Nav.profile' : 'SignIn.start')}
          </Link>
        </>
      )}
      {!match && !friend && (
        <button
          onClick={() => submit({ action: 'create', value: { bot: true, agentId: selected?.id } })}
          className="row gap-2 justify-center text-sm text-muted hover:text-cyan"
          disabled={pending}
        >
          <Bot size={17} />
          {t('Lobby.practice')}
        </button>
      )}
    </>
  )
}

function SeriesRow({ series: s }: { series: SeriesCard }) {
  const t = useTranslations()
  const locale = useLocale()
  const outcome = !s.winner ? 'draw' : s.winner === s.you ? 'win' : 'loss'
  const name = (side: 'human' | 'orc') => (
    <span
      className={
        'row gap-2 min-w-0 ' +
        (side === 'orc' ? 'flex-row-reverse text-right ' : '') +
        (s.winner === side ? 'text-gold' : '')
      }
    >
      <img
        src={portraitUrl(s.heroes[side])}
        alt=""
        className="size-9 rounded-md border border-edge shrink-0"
      />
      <b className="truncate" title={s.names[side]}>
        {s.names[side]}
      </b>
    </span>
  )
  return (
    <Link
      href={{ pathname: '/', query: { room: s.id, watch: '1' } }}
      className="block rounded-lg border border-edge bg-panel hover:border-[#48627e] p-3"
    >
      <span className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
        {name('human')}
        <b className="font-mono text-lg tabular-nums">
          {s.score.human} : {s.score.orc}
        </b>
        {name('orc')}
      </span>
      <span className="row justify-center gap-2 text-xs text-muted mt-2">
        {s.you && (
          <b className={outcome === 'win' ? 'text-live' : outcome === 'loss' ? 'text-orc' : ''}>
            {t(`Profile.${outcome}`)}
          </b>
        )}
        <time dateTime={new Date(s.ended).toISOString()} suppressHydrationWarning>
          {new Date(s.ended).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' })}
        </time>
      </span>
    </Link>
  )
}
function Section({
  title,
  more,
  children,
}: {
  title: string
  more?: { href: '/history' | '/leaderboard'; label: string }
  children: React.ReactNode
}) {
  return (
    <section className="grid grid-cols-1 gap-3 content-start">
      <div className="row justify-between gap-3">
        <h2 className="font-extrabold text-lg">{title}</h2>
        {more && (
          <Link href={more.href} className="row gap-1.5 text-sm text-human hover:text-cyan shrink-0">
            {more.label}
            <ArrowRight size={15} />
          </Link>
        )}
      </div>
      {children}
    </section>
  )
}
const blank = 'rounded-lg border border-dashed border-edge text-muted text-sm px-4 py-5'

export function Lobby({ create, friend = false, warrior, leaders, recent }: LobbyProps) {
  const t = useTranslations(),
    locale = useLocale(),
    router = useRouter(),
    cache = useQueryClient()
  const [target, choose] = useState<{ match: Listing; cancel: boolean }>()
  const listing = useQuery({
    queryKey: ['lobby'],
    queryFn: () => roomRequest<LobbyData>('lobby'),
    refetchInterval: 3500,
    retry: 1,
  })
  const { data } = listing
  const showLeaders = leaders.length > 0 || data?.signedIn
  const change = useMutation({
    mutationFn: ({ id = '', action, value }: Command) =>
      roomRequest(id, action, value, action === 'accept' ? 'orc' : 'host'),
    onSettled: () => {
      void cache.invalidateQueries({ queryKey: ['lobby'] })
    },
    onSuccess: (room, cmd) => {
      choose(undefined)
      if (cmd.action === 'challenge' && room.challenge?.visibility === 'private')
        router.replace('/duel/' + room.challenge.code)
      else if (cmd.action !== 'cancel')
        router.replace({
          pathname: '/',
          query: { room: room.id, ...(cmd.action === 'accept' ? { join: 'orc' } : {}) },
        })
    },
  })
  const open = (extra: Record<string, string> = {}) => {
    change.reset()
    choose(undefined)
    router.push({ pathname: '/arena', query: { create: '1', ...extra } }, { scroll: false })
  }
  const start = () => open()
  const close = () => {
    if (change.isPending) return
    change.reset()
    choose(undefined)
    if (create) router.replace('/arena', { scroll: false })
  }
  const battles = data?.battles ?? []
  const now = battles.filter((b) => !b.you)
  const mine = battles.filter((b) => b.you)
  const finished = data?.finished ?? []
  // My own battles are already in their section.
  const others = recent.filter((s) => !finished.some((f) => f.id === s.id))
  const row = (m: Listing) => (
    <BattleRow
      match={m}
      key={m.id}
      pending={change.isPending}
      fight={() => {
        change.reset()
        choose({ match: m, cancel: false })
      }}
      cancel={() => {
        change.reset()
        choose({ match: m, cancel: true })
      }}
    />
  )
  return (
    <>
      <Header
        create={start}
        creating={change.isPending}
        query={{
          ...(create ? { create: '1', ...(friend ? { friend: '1' } : {}) } : {}),
          ...(warrior ? { warrior } : {}),
        }}
      />
      <main className="min-h-[calc(100dvh-54px)] bg-[#0b111a]">
        <section className="lobby-hero relative isolate overflow-hidden flex flex-col items-center justify-center text-center h-[250px] sm:h-[240px]">
          <div className="absolute inset-0 -z-10 lobby-art" />
          <h1
            className={
              'font-bold uppercase text-[40px] sm:text-[66px] tracking-widest leading-tight text-white drop-shadow-lg ' +
              (locale === 'en' ? "font-['Cinzel']" : 'font-serif')
            }
          >
            {t('Nav.arena')}
          </h1>
          <p className="text-ink/85 text-sm sm:text-base drop-shadow mt-1 mb-5 px-4">{t('Lobby.intro')}</p>
          <div className="row flex-wrap justify-center gap-2">
            <button className="control primary h-11 px-5 shadow-xl text-[15px]" onClick={start}>
              <Swords size={18} />
              {t('Lobby.find')}
            </button>
            <button className="control h-11 px-5 shadow-xl text-[15px]" onClick={() => open({ friend: '1' })}>
              <UserRoundPlus size={18} />
              {t('Challenge.create')}
            </button>
          </div>
        </section>
        <div className={'mx-auto max-w-[1168px] px-3 sm:px-6 py-6 sm:py-8 grid grid-cols-1 gap-8 items-start' +
          (showLeaders ? ' desk:grid-cols-[minmax(0,1fr)_340px]' : '')}>
          <div className="grid grid-cols-1 gap-8">
            <Section title={t('Lobby.now')}>
              {data ? (
                now.length ? (
                  now.map(row)
                ) : (
                  <p className={blank}>{t(mine.length ? 'Lobby.onlyYou' : 'Lobby.quiet')}</p>
                )
              ) : listing.isError ? (
                <div className={blank + ' row flex-wrap gap-3'}>
                  {t('Lobby.error')}
                  <button className="control" onClick={() => listing.refetch()}>
                    {t('History.again')}
                  </button>
                </div>
              ) : (
                <p className={blank}>{t('Arena.loading')}</p>
              )}
            </Section>
            {data?.signedIn && (
              <Section
                title={t('Lobby.mine')}
                more={finished.length ? { href: '/history', label: t('Nav.history') } : undefined}
              >
                {mine.map(row)}
                {finished.map((s) => (
                  <SeriesRow key={s.id} series={s} />
                ))}
                {!mine.length && !finished.length && <p className={blank}>{t('Lobby.emptyMine')}</p>}
              </Section>
            )}
            {others.length > 0 && (
              <Section title={t('Lobby.recent')}>
                {others.map((s) => (
                  <SeriesRow key={s.id} series={s} />
                ))}
              </Section>
            )}
          </div>
          {showLeaders && (
            <Section
              title={t('Leaders.title')}
              more={leaders.length ? { href: '/leaderboard', label: t('Leaders.all') } : undefined}
            >
              {leaders.length ? (
                <LeaderRows list="arena" leaders={leaders} compact />
              ) : (
                <p className={blank}>{t('Leaders.empty')}</p>
              )}
            </Section>
          )}
        </div>
      </main>
      {(create || target) && (
        <Modal
          close={close}
          title={t(
            target?.cancel
              ? 'Lobby.cancel'
              : target
                ? 'Lobby.fight'
                : friend
                  ? 'Challenge.create'
                  : 'Setup.title',
          )}
        >
          {target?.cancel ? (
            <>
              <p>{t('Lobby.cancelHint')}</p>
              <div className="grid gap-2">
                <button
                  className="control text-orc"
                  disabled={change.isPending}
                  onClick={() => change.mutate({ action: 'cancel', id: target.match.id })}
                >
                  {t('Lobby.cancel')}
                </button>
                <button className="control" onClick={close}>
                  {t('Lobby.keep')}
                </button>
              </div>
            </>
          ) : data ? (
            <MatchDialog
              key={String(friend)}
              friend={friend}
              warrior={warrior}
              data={data}
              match={target?.match}
              pending={change.isPending}
              submit={(cmd) => change.mutate(cmd)}
            />
          ) : (
            <p>{t(listing.isError ? 'Lobby.error' : 'Arena.loading')}</p>
          )}
          {change.isError && (
            <p className="text-orc" role="alert">
              {t(change.error.message === '429' ? 'Challenge.limit' : 'Lobby.stale')}
            </p>
          )}
        </Modal>
      )}
    </>
  )
}
