'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronsDown } from 'lucide-react'
import { useTranslations } from 'next-intl'
import '@fontsource/cinzel/latin-600.css'
import '@fontsource/cinzel/latin-900.css'
import '@fontsource/cormorant-sc/cyrillic-700.css'
import '../landing/landing.css'
import '../landing/armies.css'
import { portraitUrl } from '../warriors'
import { champions, lessons, type Champion } from '../landing/champions'
import { clash } from '../landing/clash'
import { animateSiege } from '../landing/siege'
import { Armies } from './Armies'
import { weather } from '../landing/weather'
import { Duel } from './Duel'
import { GameLink } from './GameLink'
import { Header } from './Header'
import { LessonDiagram } from './LessonDiagram'
import { useOrigin } from './Origin'

const numbers = [1, 2, 3, 4] as const
const learned = 3

function Roster({ current, pick }: { current: Champion; pick: (champion: Champion) => void }) {
  const t = useTranslations()
  return (
    <div className="roster" role="group" aria-label={t('Landing.choose')}>
      {champions.map((champion) => {
        const { race, soon } = champion
        const name = t(`Landing.${race}Name`) + ', ' + t(`Arena.${race}`)
        return (
          <button
            key={race}
            aria-label={soon ? name + ', ' + t('Landing.soon').toLowerCase() : name}
            title={name}
            aria-pressed={race === current.race}
            onClick={() => pick(champion)}
          >
            <img src={portraitUrl({ race, portrait: 0 })} alt="" />
          </button>
        )
      })}
    </div>
  )
}

export function Landing() {
  const t = useTranslations()
  const [current, setCurrent] = useState(champions[0])
  // The last playable champion on show is the one a newcomer enlists.
  const [fighter, setFighter] = useState(champions[0])
  const [scrolled, setScrolled] = useState(false)
  const [signedIn, setSignedIn] = useState(false)
  const game = useOrigin()
  const main = useRef<HTMLElement>(null)

  useEffect(() => {
    fetch(game + '/api/session', { credentials: 'include', cache: 'no-store' })
      .then((res) => res.json())
      .then((session) => setSignedIn(!!session.signedIn))
      // Without an answer the page greets a newcomer.
      .catch(() => {})
  }, [game])

  useEffect(() => {
    const root = main.current!
    const find = <E extends Element>(selector: string) => root.querySelector<E>(selector)!
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches
    const scene = find<HTMLElement>('#hero .battlefield')
    const warriors = find<HTMLElement>('.theatre')
    const siege = find<HTMLElement>('#siege')
    const stops = calm ? [] : [
      clash(scene, find('.clash')),
      weather(find('.weather'), warriors, siege),
      animateSiege(siege),
    ]
    const scroll = () => setScrolled(scrollY > 40)
    scroll()
    addEventListener('scroll', scroll, { passive: true })
    return () => {
      for (const stop of stops) stop()
      removeEventListener('scroll', scroll)
    }
  }, [])

  const enlist = (label: ReactNode) => (
    <GameLink className="btn gold" href={{ pathname: '/join', query: { hero: fighter.race } }}>
      {label}
    </GameLink>
  )
  const pick = useCallback((champion: Champion) => {
    setCurrent(champion)
    if (!champion.soon) setFighter(champion)
  }, [])
  const { race, soon } = current
  const name = t(`Landing.${race}Name`)
  const { games, wins } = current
  const record = { games, wins, losses: games - wins }
  return (
    <>
      <div className={'landing-head' + (scrolled ? ' on' : '')}>
        <Header />
      </div>
      <main ref={main} className="landing">
        <canvas className="weather" aria-hidden="true" />

        <section id="hero">
          <div className="title">
            <h1>
              <img src="/landing/title.webp" width="1400" height="556" alt="War of Light" />
            </h1>
            <p>{t('Landing.tagline')}</p>
            <div className="pair">
              {signedIn ? (
                <GameLink className="btn gold" href="/arena">
                  {t('HowTo.arena')}
                </GameLink>
              ) : (
                enlist(t('Landing.fight'))
              )}
            </div>
          </div>
          <div className="battlefield">
            <img
              src="/landing/four-armies.webp"
              width="1882"
              height="836"
              fetchPriority="high"
              alt={t('Landing.battlefieldAlt')}
            />
            <canvas className="clash" aria-hidden="true" />
          </div>
          <a className="descend" href="#warriors" aria-label={t('Landing.choose')}>
            <ChevronsDown size={23} />
          </a>
        </section>

        <Armies onChange={pick} />

        <section id="battle">
          <div className="paint">
            <img src="/landing/pass.webp" alt="" />
          </div>
          <div className="wrap lead">
            <h2>{t('Landing.battle')}</h2>
            {enlist(t('Landing.command'))}
          </div>
          <Duel />
        </section>

        <section id="memory">
          <div className="paint">
            <img src="/landing/memory.webp" alt={t('Landing.memoryAlt')} />
          </div>
          <div className="wrap">
            <div className="learn">
              <h2>{t('Landing.memory')}</h2>
              <div className="card">
                <img src={portraitUrl({ race, portrait: 0 })} alt="" />
                <div>
                  <h3>{name}</h3>
                  <dl>
                    {(['games', 'wins', 'losses'] as const).map((key) => (
                      <div key={key} className={key}>
                        <dt>{t(`Landing.${key}`)}</dt>
                        <dd>{record[key]}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
              <div className="lessons">
                {numbers.map((n) => (
                  <div key={race + n} className={'lesson' + (n <= learned ? ' got' : '')}>
                    <LessonDiagram champion={current} board={lessons[race][n - 1]} />
                    <span>{t(`Landing.${race}Lesson${n}`)}</span>
                  </div>
                ))}
              </div>
              <div className="pair">
                {soon ? (
                  <button className="btn gold train" disabled>
                    {t('Landing.soon')}
                  </button>
                ) : (
                  enlist(t('Landing.train'))
                )}
                <Roster current={current} pick={pick} />
              </div>
            </div>
          </div>
        </section>

        <section id="siege">
          <div className="siege-stage">
            <div className="siege-window">
              <div className="siege-art">
                <img src="/landing/siege-intact.webp" loading="lazy" alt="" />
                <img className="breach" src="/landing/siege.webp" loading="lazy" alt={t('Landing.siegeAlt')} />
                <canvas width="2172" height="724" aria-hidden="true" />
              </div>
            </div>
            {enlist(t('Landing.assault'))}
          </div>
        </section>
      </main>
    </>
  )
}
