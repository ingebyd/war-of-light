'use client'
import { useEffect, useRef, useState } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { Check, Dices, LoaderCircle, Monitor, Share2, Swords } from 'lucide-react'
import '@fontsource/cinzel/latin-900.css'
import '@fontsource/cormorant-sc/cyrillic-700.css'
import { Link, useRouter } from '../i18n/navigation'
import { playableRaces, portraitUrl, races, type Member } from '../warriors'
import { Command } from './Connections'
import { Header } from './Header'
import { GoogleSignIn, type Player } from './Profile'
import { mcpClients, type McpClient } from '../pairing'
import { battleCode } from '../battleCode'
import { pendingDuel } from './Challenge'
import { accountRequest, InstallCommand, useEntry } from './SignIn'

type Playable = (typeof playableRaces)[number]
const remembered = 'wol-hero'
const display = "font-['Cinzel','Cormorant_SC',serif] font-black leading-none text-balance"

// New players choose a commander, then connect the agent that plays for it and watch the first battle.
export function Join({ hero, duel: invited }: { hero?: Playable; duel?: string }) {
  const t = useTranslations('Join')
  const router = useRouter()
  const [account, setAccount] = useState<{ player: Player | null; google: boolean }>()
  const [failed, setFailed] = useState(false)
  const [race, setRace] = useState<Playable>(hero ?? 'human')
  const [duel, setDuel] = useState(invited)
  async function load() {
    try {
      const res = await fetch('/api/account', { cache: 'no-store' })
      if (!res.ok) throw Error()
      const { profile, googleReady } = await res.json()
      setAccount({ player: profile, google: googleReady })
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }
  useEffect(() => {
    // Signing in with Google leaves the page, so the choice waits in this tab.
    const saved = playableRaces.find((r) => r === sessionStorage.getItem(remembered))
    if (!hero && saved) setRace(saved)
    if (invited) sessionStorage.setItem(pendingDuel, invited)
    else setDuel(battleCode(sessionStorage.getItem(pendingDuel) ?? ''))
    void load()
  }, [hero, invited])
  function choose(next: Playable) {
    setRace(next)
    sessionStorage.setItem(remembered, next)
  }
  const player = account?.player
  const linked = player?.agents.some((a) => a.status === 'linked')
  // Set once the page starts to wait for an agent. Then it leads to the battle, not to the profile.
  const waiting = useRef(false)
  const warrior = player?.agents[0]
  if (player && warrior && !linked) waiting.current = true
  const back = !!duel && !!linked
  const away = back || (!!player && !waiting.current && (linked || player.connections.length > 0))
  useEffect(() => {
    if (away) router.replace(back ? '/duel/' + duel : hero ? '/arena' : '/profile')
  }, [away, back, duel, hero, router])

  const shown = warrior?.race ?? race
  return (
    <>
      <Header
        account={account && (player ?? null)}
        creating={false}
        create={() => router.push({ pathname: '/arena', query: { create: '1' } })}
      />
      <main className="relative isolate overflow-hidden min-h-[calc(100dvh-48px)] desk:min-h-[calc(100dvh-54px)] flex items-end desk:items-center">
        <div
          aria-hidden="true"
          className="absolute -z-10 inset-x-0 top-0 h-[88vw] desk:h-full mask-b-from-60% desk:mask-b-from-80%"
        >
          <img
            key={shown}
            src={`/landing/${shown}-0.webp`}
            alt=""
            className="size-full object-cover object-[84%_0] desk:object-top"
          />
        </div>
        <div className="w-full max-w-[1320px] mx-auto px-4 sm:px-8 pt-[62vw] desk:pt-10 pb-10">
          <div className="w-full max-w-[560px] grid grid-cols-1 gap-6">
            {duel && !away && (
              <p className="row gap-2.5 font-bold text-gold">
                <Swords size={18} className="shrink-0" />
                {t('duel')}
              </p>
            )}
            {failed && !account ? (
              <div role="alert" className="grid gap-4 justify-items-start">
                <p className="text-orc">{t('failed')}</p>
                <button className="control" onClick={load}>
                  {t('retry')}
                </button>
              </div>
            ) : !account || away ? (
              <p className="text-muted">{t('loading')}</p>
            ) : warrior ? (
              <Connect warrior={warrior} linked={!!linked} refresh={load} duel={duel} />
            ) : (
              <Choose
                race={race}
                choose={choose}
                google={account.google}
                player={player ?? undefined}
                done={load}
              />
            )}
          </div>
        </div>
      </main>
    </>
  )
}

function Choose({
  race,
  choose,
  google,
  player,
  done,
}: {
  race: Playable
  choose: (race: Playable) => void
  google: boolean
  player?: Player
  done: () => Promise<void>
}) {
  const t = useTranslations()
  const { busy, enter, alert } = useEntry(done)
  const [suggestion, setSuggestion] = useState('')
  const [roll, reroll] = useState(0)
  const [suggesting, setSuggesting] = useState(false)
  const name = player?.name ?? suggestion
  useEffect(() => {
    if (player) return
    let active = true
    setSuggesting(true)
    accountRequest({ action: 'suggest' })
      .then(({ name }) => {
        if (active) setSuggestion(name)
      })
      .catch(() => {
        // Keep the previous name and let the player retry with the dice.
      })
      .finally(() => {
        if (active) setSuggesting(false)
      })
    return () => {
      active = false
    }
  }, [player, race, roll])
  return (
    <>
      <h1 className={display + ' text-[clamp(34px,4vw,54px)]'}>{t('Join.title')}</h1>
      <div className="grid grid-cols-4 gap-2.5 max-w-[440px]" role="group" aria-label={t('Join.title')}>
        {races.map((option) => {
          const playable = playableRaces.find((r) => r === option)
          return (
            <button
              key={option}
              aria-pressed={option === race}
              disabled={!playable}
              title={playable ? t(`Arena.${option}`) : t('Landing.soon')}
              aria-label={t(`Arena.${option}`) + (playable ? '' : ', ' + t('Landing.soon').toLowerCase())}
              onClick={() => playable && choose(playable)}
              className="aspect-square rounded-lg overflow-hidden ring-1 ring-edge aria-pressed:ring-2 aria-pressed:ring-gold enabled:hover:ring-gold/60 disabled:grayscale disabled:opacity-35"
            >
              <img
                src={portraitUrl({ race: option, portrait: 0 })}
                alt=""
                className="size-full object-cover"
              />
            </button>
          )
        })}
      </div>
      <div>
        <p className="text-sm text-muted">{t('Join.name')}</p>
        <div className="row gap-2 min-h-10">
          <b aria-live="polite" className="min-w-0 text-2xl sm:text-3xl font-extrabold wrap-anywhere">
            {name}
          </b>
          {!player && (
            <button
              className="icon size-10 shrink-0 text-gold"
              aria-label={t('Join.reroll')}
              title={t('Join.reroll')}
              disabled={busy}
              onClick={() => reroll((n) => n + 1)}
            >
              <Dices size={24} />
            </button>
          )}
        </div>
      </div>
      {!player && google ? (
        <GoogleSignIn ready={google} commander={{ race, name: suggesting ? '' : name }} />
      ) : (
        <button
          className="control primary h-14 text-lg w-full max-w-[440px]"
          disabled={busy || suggesting || !name}
          onClick={() => enter({ action: 'enlist', race, name })}
        >
          {t('Join.start')}
        </button>
      )}
      {alert}
      {!player && !google && (
        <div className="max-w-[440px] grid grid-cols-1 gap-4">
          <details className="text-sm">
            <summary className="text-muted hover:text-ink cursor-pointer">{t('SignIn.agent')}</summary>
            <div className="grid grid-cols-1 gap-3 mt-3">
              <p className="text-muted">{t('SignIn.install')}</p>
              <InstallCommand />
              <p className="text-muted">{t('SignIn.paste')}</p>
              <Command value={t('SignIn.prompt')} />
            </div>
          </details>
        </div>
      )}
    </>
  )
}

function Connect({
  warrior,
  linked,
  refresh,
  duel,
}: {
  duel?: string
  warrior: Member
  linked: boolean
  refresh: () => Promise<void>
}) {
  const t = useTranslations('Join')
  const other = useTranslations('HowTo')('other')
  const router = useRouter()
  const { id, name } = warrior
  const [client, setClient] = useState<McpClient>('claude')
  const [code, setCode] = useState('')
  const [phone, setPhone] = useState(false)
  const [failed, setFailed] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => setPhone(matchMedia('(pointer: coarse) and (width < 58rem)').matches), [])
  // The command carries a one-time code. Replace it before it expires.
  useEffect(() => {
    if (linked || phone) return
    let active = true
    // A new code cancels the previous one, so a repeated effect must not ask twice.
    let timer = setTimeout(() => {
      accountRequest({ action: 'pair', id })
        .then(({ secret, expires }) => {
          if (!active) return
          setCode(secret)
          setFailed(false)
          timer = setTimeout(() => retry((n) => n + 1), expires - Date.now() - 60000)
        })
        .catch(() => active && setFailed(true))
    })
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [id, linked, phone, attempt])
  // Wait for the agent, then for its first battle.
  useEffect(() => {
    let active = true
    let checking = false
    const timer = setInterval(async () => {
      if (checking || document.hidden) return
      checking = true
      try {
        if (!linked) await refresh()
        else {
          const { room } = await accountRequest({ action: 'battle', id })
          if (active && room) {
            active = false
            router.push({ pathname: '/', query: { room, watch: '1' } })
          }
        }
      } catch {
        // The next check may succeed.
      } finally {
        checking = false
      }
    }, 2500)
    return () => {
      active = false
      clearInterval(timer)
    }
  }, [id, linked, refresh, router])

  const status = (
    <p role="status" className={'row gap-2.5 font-bold ' + (linked ? 'text-live' : 'text-gold')}>
      {linked ? <Check size={18} /> : <LoaderCircle size={18} className="motion-safe:animate-spin" />}
      {t(linked ? 'linked' : 'waiting')}
    </p>
  )
  return (
    <>
      <div>
        <p className="font-bold text-gold mb-2">{name}</p>
        <h1 className={display + ' text-[clamp(34px,4vw,54px)]'}>{t('mind')}</h1>
      </div>
      {phone ? (
        <Phone here={() => setPhone(false)} duel={duel} />
      ) : (
        <div className="grid grid-cols-1 gap-5 bg-panel/90 border border-edge rounded-2xl p-5 sm:p-6">
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('client')}>
            {(Object.keys(mcpClients) as McpClient[]).map((key) => (
              <button
                key={key}
                aria-pressed={client === key}
                onClick={() => setClient(key)}
                className="control px-3 h-11 flex-auto aria-pressed:border-gold aria-pressed:text-gold aria-pressed:bg-[#302b25]"
              >
                {mcpClients[key] || other}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 gap-2">
            <h2 className="font-bold">
              {!duel && '1. '}
              {t('install')}
            </h2>
            {code ? (
              <InstallCommand flags={` --client ${client} --pair ${code}`} />
            ) : (
              failed && (
                <button className="control justify-self-start" onClick={() => retry((n) => n + 1)}>
                  {t('retry')}
                </button>
              )
            )}
            {client === 'manual' && <p className="text-sm">{t('manual')}</p>}
            <p className="text-xs text-muted">{t('node')}</p>
          </div>
          {!duel && (
            <div className="grid grid-cols-1 gap-2">
              <h2 className="font-bold">2. {t('paste')}</h2>
              <Command value={t('prompt', { agent: name, to: id })} />
            </div>
          )}
          {status}
        </div>
      )}
      <Link href="/profile" className="text-muted hover:text-ink justify-self-start">
        {t('skip')}
      </Link>
    </>
  )
}

function Phone({ here, duel }: { here: () => void; duel?: string }) {
  const t = useTranslations('Join')
  const locale = useLocale()
  const [link, setLink] = useState('')
  const [state, setState] = useState<'copied' | 'failed'>()
  async function send() {
    setState(undefined)
    let url = ''
    try {
      url = (await accountRequest({ action: 'link', language: locale })).url
      if (duel) url = url.replace('#', '?duel=' + duel + '#')
      setLink(url)
      if (navigator.share) await navigator.share({ url })
      else {
        await navigator.clipboard.writeText(url)
        setState('copied')
      }
    } catch {
      // Without sharing or a clipboard the link below can be copied by hand.
      if (!url) setState('failed')
    }
  }
  return (
    <div className="grid grid-cols-1 gap-4 bg-panel/90 border border-edge rounded-2xl p-5">
      <h2 className="row gap-2.5 font-extrabold text-lg">
        <Monitor size={20} className="text-human" />
        {t('phone')}
      </h2>
      <p className="text-muted leading-relaxed">{t('phoneHint')}</p>
      <button className="control primary h-12" onClick={send}>
        <Share2 size={18} />
        {t('send')}
      </button>
      {link && <code className="text-xs select-all wrap-anywhere text-muted">{link}</code>}
      {state && <p role="status">{t(state)}</p>}
      <button className="text-muted hover:text-ink text-sm justify-self-start" onClick={here}>
        {t('here')}
      </button>
    </div>
  )
}
