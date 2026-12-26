'use client'
import Image from 'next/image'
import LocaleLink from 'next/link'
import { useState, useRef, useEffect } from 'react'
import {
  BookOpen, ChevronDown, CircleHelp, Globe, History, LogOut, Menu, Newspaper,
  Plus, ScrollText, Swords, Trophy, UserRound, X,
} from 'lucide-react'
import { useTranslations, useLocale } from 'next-intl'
import { getPathname, Link, usePathname } from '../i18n/navigation'
import { routing } from '../i18n/routing'
import { useOrigins } from './Origin'
import { GameLink } from './GameLink'

// Loaded on demand: the dialog itself uses the Modal from this file.

export function Live({ demo, finished }: { demo: boolean; finished?: boolean }) {
  const t = useTranslations()
  if (finished) return <span className="cap text-gold">{t('UI.gameover')}</span>
  return (
    <span className="row gap-2 cap text-live shrink-0" title={t(demo ? 'UI.pause' : 'UI.info')}>
      <i className="rounded-full bg-live size-[7px]" />
      {t(demo ? 'UI.demo' : 'Arena.live')}
    </span>
  )
}

export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: React.ReactNode
  close: () => void
  wide?: boolean
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const t = useTranslations()
  useEffect(() => {
    ref.current?.showModal()
    // The page behind stays still. The gutter keeps it from jumping where the scrollbar takes space.
    const root = document.documentElement
    const { overflow, scrollbarGutter } = root.style
    if (innerWidth > root.clientWidth) root.style.scrollbarGutter = 'stable'
    root.style.overflow = 'hidden'
    return () => {
      root.style.overflow = overflow
      root.style.scrollbarGutter = scrollbarGutter
    }
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      className={
        'm-auto rounded-xl bg-panel text-ink backdrop:bg-black/65 border border-edge ' +
        (wide ? 'w-[min(860px,94vw)]' : 'w-[min(440px,92vw)]')
      }
    >
      <div className="p-4 sm:p-6 grid grid-cols-1 gap-5 leading-relaxed">
        <div className="row justify-between">
          <h2 className="text-xl font-extrabold">{title}</h2>
          <button className="icon" aria-label={t('UI.close')} onClick={close}>
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  )
}

export type PlayerSummary = { name: string; avatar: string | null }
export function PlayerAvatar({
  player,
  large = false,
  hero = false,
}: {
  player: PlayerSummary
  large?: boolean
  // The biggest size, at the top of the profile.
  hero?: boolean
}) {
  const [failed, setFailed] = useState<string>()
  const initials = player.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => Array.from(word)[0])
    .join('')
    .toUpperCase()
  return (
    <span
      aria-hidden="true"
      className={
        'grid place-items-center shrink-0 overflow-hidden rounded-full border bg-[#213447] text-human font-extrabold ' +
        (hero
          ? 'size-20 sm:size-24 border-human/50 text-2xl'
          : large
          ? 'size-14 sm:size-16 border-human/50 text-xl'
          : 'size-8 desk:size-9 border-[#425975] text-xs group-hover:border-cyan')
      }
    >
      {player.avatar && failed !== player.avatar ? (
        <img
          className="size-full object-cover"
          alt=""
          src={player.avatar}
          referrerPolicy="no-referrer"
          onError={() => setFailed(player.avatar ?? undefined)}
        />
      ) : (
        initials
      )}
    </span>
  )
}
interface HeaderProps {
  account?: PlayerSummary | null
  finished?: boolean
  // Without it the header shows only the logo and language, as on the landing page.
  create?: () => void
  creating?: boolean
  setup?: boolean
  // A battle is on, also between the rounds of a series.
  playing?: boolean
  demo?: boolean
  query?: Record<string, string>
}
export function Header({
  create,
  creating = false,
  setup = false,
  playing = false,
  demo = false,
  query = {},
  finished,
  account,
}: HeaderProps) {
  const bare = !create
  const { site } = useOrigins()
  const [menu, setMenu] = useState('')
  const pathname = usePathname()
  const profile = pathname === '/profile'
  const arena =
    pathname === '/arena' ||
    pathname.startsWith('/duel/') ||
    (pathname === '/' && (demo || Object.keys(query).length > 0))
  const archive = pathname === '/history'
  const leaders = pathname === '/leaderboard'
  const updates = pathname === '/changelog'
  const manual = pathname === '/how-to'
  const watching = arena && pathname !== '/arena' && !!(query.room || demo || pathname.startsWith('/duel/'))
  // The Arena page has its own buttons for a new match. Nothing offers one in the middle of a battle.
  const creates = !!create && pathname !== '/arena' && !setup && !playing
  const [arenaPlayer, setArenaPlayer] = useState<PlayerSummary | null>(null)
  const player = account === undefined ? arenaPlayer : account
  const [loggingOut, setLoggingOut] = useState(false)
  const accountButton = useRef<HTMLButtonElement>(null)
  const accountBox = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (account !== undefined || bare) return
    const controller = new AbortController()
    const update = () =>
      fetch('/api/account', { cache: 'no-store', signal: controller.signal })
        .then((res) => {
          if (!res.ok) throw Error()
          return res.json()
        })
        .then(({ profile }) => {
          if (!controller.signal.aborted)
            setArenaPlayer(profile ? { name: profile.name, avatar: profile.avatar } : null)
        })
        .catch(() => {})
    void update()
    window.addEventListener('focus', update)
    return () => {
      controller.abort()
      window.removeEventListener('focus', update)
    }
  }, [account, bare])
  async function signOut() {
    setLoggingOut(true)
    try {
      const res = await fetch('/api/account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'logout' }),
      })
      if (!res.ok) throw Error()
      window.location.reload()
    } catch {
      setLoggingOut(false)
      setMenu('')
      setLogoutError(true)
    }
  }
  const [logoutError, setLogoutError] = useState(false)
  const t = useTranslations(),
    locale = useLocale()
  const toggle = (v: string) => setMenu(menu === v ? '' : v)
  useEffect(() => {
    const hide = () => setMenu('')
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (accountBox.current?.contains(document.activeElement)) accountButton.current?.focus()
        hide()
      }
    }
    window.addEventListener('click', hide)
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('click', hide)
      window.removeEventListener('keydown', key)
    }
  }, [])
  const links = (
    <>
      <Link
        href="/arena"
        aria-current={arena ? 'page' : undefined}
        onClick={() => setMenu('')}
        className="menu-link"
      >
        <Swords aria-hidden />
        {t('Nav.arena')}
      </Link>
      {player && (
        <>
          <Link
            href="/leaderboard"
            aria-current={leaders ? 'page' : undefined}
            onClick={() => setMenu('')}
            className="menu-link"
          >
            <Trophy aria-hidden />
            {t('Leaders.title')}
          </Link>
          <Link
            href="/history"
            aria-current={archive ? 'page' : undefined}
            onClick={() => setMenu('')}
            className="menu-link"
          >
            <ScrollText aria-hidden />
            {t('Nav.history')}
          </Link>
        </>
      )}
      <Link
        href="/changelog"
        aria-current={updates ? 'page' : undefined}
        onClick={() => setMenu('')}
        className="menu-link"
      >
        <Newspaper aria-hidden />
        {t('Changelog.title')}
      </Link>
      <Link
        href="/how-to"
        aria-current={manual ? 'page' : undefined}
        onClick={() => setMenu('')}
        // A battle keeps playing in its own tab while the player reads the rules.
        {...(watching && { target: '_blank' })}
        className="menu-link"
      >
        <BookOpen aria-hidden />
        {t('HowTo.open')}
      </Link>
    </>
  )
  const newButton = (
    <button
      data-new-room="true"
      aria-label={t('Nav.create')}
      className="control primary h-[34px]"
      disabled={creating}
      onClick={() => {
        setMenu('')
        create?.()
      }}
    >
      <Plus size={17} />
      <span className="desk:max-[1200px]:hidden">{t('Nav.create')}</span>
    </button>
  )
  return (
    <header
      onClick={(e) => {
        e.stopPropagation()
        if (!(e.target as Element).closest('button,a')) setMenu('')
      }}
      className="relative z-30 row h-12 desk:h-[54px] border-b border-edge px-3 sm:px-4 min-[87.5rem]:px-9 bg-[#101721] gap-3 desk:gap-6 min-[87.5rem]:gap-10"
    >
      <a
        href={site + getPathname({ locale, href: '/' })}
        onClick={() => setMenu('')}
        className="row shrink-0"
        aria-label="War of Light"
      >
        <Image
          unoptimized
          priority
          src="/landing/wordmark.webp"
          width={738}
          height={96}
          alt=""
          className="w-auto h-[21px] max-[390px]:h-[17px] sm:h-6 min-[87.5rem]:h-7"
        />
      </a>
      {create && (
        <nav className="hidden desk:flex items-center h-full gap-1 min-[87.5rem]:gap-2 text-[13px] min-[96rem]:text-sm shrink-0">
          {links}
        </nav>
      )}
      <div className="row ml-auto min-w-0 gap-2 sm:gap-4 min-[87.5rem]:gap-[22px]">
        {bare && (
          <GameLink
            href="/changelog"
            aria-label={t('Changelog.title')}
            className="row gap-1.5 h-9 text-[13px] font-bold hover:text-cyan"
          >
            <Newspaper size={16} className="text-muted" />
            <span className="hidden sm:inline">{t('Changelog.title')}</span>
          </GameLink>
        )}
        {bare && (
          <GameLink
            href="/how-to"
            aria-label={t('HowTo.open')}
            className="row gap-1.5 h-9 text-[13px] font-bold hover:text-cyan"
          >
            <CircleHelp size={16} className="text-muted" />
            <span className="hidden min-[410px]:inline">{t('HowTo.open')}</span>
          </GameLink>
        )}
        {!setup && arena && (query.room || demo) && (
          <div className="desk:hidden max-[380px]:hidden">
            <Live demo={demo} finished={finished} />
          </div>
        )}
        {creates && (
          <>
            <div className="hidden desk:block shrink-0">{newButton}</div>
            <span className="hidden desk:block h-7 w-px bg-edge" />
          </>
        )}
        <div className="relative">
          <button
            className="row gap-1.5 h-9 text-[13px] font-bold hover:text-cyan"
            onClick={() => toggle('locale')}
            aria-label={t('Nav.language')}
            aria-expanded={menu === 'locale'}
          >
            <Globe size={16} className="text-muted" />
            {locale.toUpperCase()}
            <ChevronDown size={14} className="hidden desk:block" />
          </button>
          {menu === 'locale' && (
            <div className="pop">
              {routing.locales.map((l) => (
                <LocaleLink
                  key={l}
                  className={'option ' + (l === locale ? 'text-cyan' : '')}
                  onClick={() => setMenu('')}
                  hrefLang={l}
                  href={getPathname({ locale: l, href: { pathname, query } })}
                >
                  {l === 'ru' ? 'Русский' : 'English'}
                </LocaleLink>
              ))}
            </div>
          )}
        </div>
        {bare ? null : player ? (
          <div
            className="relative min-w-0"
            ref={accountBox}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget) && menu === 'account') setMenu('')
            }}
          >
            <button
              ref={accountButton}
              className={
                'group row gap-2 font-bold hover:text-cyan max-w-full rounded-full h-10 ' +
                (profile || menu === 'account' ? 'text-cyan' : '')
              }
              onClick={() => toggle('account')}
              aria-label={player.name}
              aria-expanded={menu === 'account'}
              aria-controls={menu === 'account' ? 'profile-links' : undefined}
            >
              <PlayerAvatar player={player} />
              <span className="hidden min-[1120px]:block max-w-48 truncate">{player.name}</span>
              <ChevronDown
                size={14}
                className={
                  'hidden desk:block transition-transform ' + (menu === 'account' ? 'rotate-180' : '')
                }
              />
            </button>
            {menu === 'account' && (
              <div id="profile-links" className="pop top-[calc(100%+6px)] w-64 max-w-[78vw]">
                <div className="row gap-3 border-b border-edge px-2.5 pt-2 pb-3 mb-1">
                  <PlayerAvatar player={player} />
                  <b className="wrap-anywhere min-w-0">{player.name}</b>
                </div>
                <Link
                  href="/profile"
                  onClick={() => setMenu('')}
                  className={'option ' + (profile ? 'text-cyan' : '')}
                  aria-current={profile ? 'page' : undefined}
                >
                  <UserRound size={16} />
                  {t('Nav.profile')}
                </Link>
                <Link
                  href="/history"
                  onClick={() => setMenu('')}
                  aria-current={archive ? 'page' : undefined}
                  className={'option ' + (archive ? 'text-cyan' : '')}
                >
                  <History size={16} />
                  {t('Nav.history')}
                </Link>
                <div className="border-t border-edge pt-1 mt-1">
                  <button
                    className="option w-full text-muted hover:text-orc"
                    onClick={signOut}
                    disabled={loggingOut || (creating && profile)}
                  >
                    <LogOut size={16} />
                    {t('Profile.logout')}
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <Link
            href="/profile"
            aria-label={t('Nav.profile')}
            className="row gap-2 min-w-0 font-bold hover:text-cyan"
            onClick={() => setMenu('')}
          >
            <span className="grid place-items-center shrink-0 size-8 desk:size-9 rounded-full bg-[#243346] border border-[#425063]">
              <UserRound size={17} />
            </span>
            <span className="hidden min-[1120px]:block truncate">{t('Nav.profile')}</span>
          </Link>
        )}
        {create && (
          <button className="desk:hidden h-10" aria-label={t('Nav.menu')} onClick={() => toggle('nav')}>
            <Menu size={22} />
          </button>
        )}
        {menu === 'nav' && (
          <nav className="pop grid gap-1.5 p-2 right-3 desk:hidden min-w-52 max-h-[calc(100dvh-64px)] overflow-y-auto">
            {links}
            {creates && newButton}
          </nav>
        )}
      </div>
      {logoutError && (
        <Modal title={t('Profile.logout')} close={() => setLogoutError(false)}>
          <p role="alert">{t('Profile.error')}</p>
        </Modal>
      )}
    </header>
  )
}
