'use client'
import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Link, useRouter } from '../i18n/navigation'
import { PlayerAvatar, type PlayerSummary } from './Header'
import { accountRequest } from './SignIn'
import { pendingDuel } from './Challenge'
import { battleCode } from '../battleCode'

export function Enter() {
  const t = useTranslations('Enter')
  const router = useRouter()
  const key = useRef('')
  const [player, setPlayer] = useState<PlayerSummary>()
  const [current, setCurrent] = useState<string>()
  const [failed, setFailed] = useState(false)
  const [busy, wait] = useState(false)
  useEffect(() => {
    const duel = battleCode(new URLSearchParams(location.search).get('duel') ?? '')
    if (duel) sessionStorage.setItem(pendingDuel, duel)
    // Keep the secret out of the address bar and browser history.
    if (location.hash) {
      key.current = location.hash.slice(1)
      history.replaceState(history.state, '', location.pathname)
    }
    let active = true
    accountRequest({ action: 'inspect', key: key.current })
      .then((data) => {
        if (!active) return
        setPlayer(data.player)
        setCurrent(data.current)
      })
      .catch(() => active && setFailed(true))
    return () => {
      active = false
    }
  }, [])
  async function enter() {
    wait(true)
    try {
      await accountRequest({ action: 'enter', key: key.current })
      router.replace('/join')
    } catch {
      setFailed(true)
      wait(false)
    }
  }
  return (
    <main className="mountains min-h-dvh grid place-items-center p-4">
      <section className="bg-panel rounded-2xl shadow-2xl border border-edge w-full max-w-[440px] p-6 sm:p-8 grid grid-cols-1 gap-5 justify-items-center text-center">
        {failed ? (
          <>
            <h1 className="text-2xl font-extrabold">{t('expired')}</h1>
            <p className="text-muted">{t('expiredHint')}</p>
            <Link href="/profile" className="control">
              {t('profile')}
            </Link>
          </>
        ) : !player ? (
          <p className="text-muted">{t('loading')}</p>
        ) : (
          <>
            <PlayerAvatar player={player} large />
            <h1 className="text-2xl font-extrabold wrap-anywhere">{t('title', { agent: player.name })}</h1>
            <p className="text-muted leading-relaxed">
              {current && current !== player.name ? t('switch', { agent: current }) : t('hint')}
            </p>
            <button className="control primary h-12 w-full" disabled={busy} onClick={enter}>
              {t('enter')}
            </button>
          </>
        )}
      </section>
    </main>
  )
}
