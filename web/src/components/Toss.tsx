import { useId, useState, type CSSProperties } from 'react'
import { useTranslations } from 'next-intl'
import { armyRaces } from '../../../src/armyRaces'
import { tossDuration, type CoinToss, type Room } from '../model'
import { portraitUrl, type Hero } from '../warriors'
import styles from './Toss.module.css'

function Face({ hero, reverse = false }: { hero: Hero; reverse?: boolean }) {
  const id = useId()
  const metal = 'url(#' + id + '-gold)'
  return (
    <svg viewBox="0 0 200 200" className={reverse ? styles.reverse : styles.obverse}>
      <defs>
        <linearGradient id={id + '-gold'} x1="0" x2=".65" y1="0" y2="1">
          {['#fff8d6', '#b77930', '#fff0a5', '#da9946', '#ffe198', '#965521', '#ffd992'].map((color, i) => (
            <stop key={color} offset={i / 6} stopColor={color} />
          ))}
        </linearGradient>
        <clipPath id={id + '-portrait'}>
          <circle cx="100" cy="100" r="70" />
        </clipPath>
        <radialGradient id={id + '-shade'}>
          <stop offset=".65" stopColor="#0d0918" stopOpacity="0" />
          <stop offset="1" stopColor="#0d0918" stopOpacity=".8" />
        </radialGradient>
      </defs>
      <circle cx="100" cy="100" r="99" fill={metal} stroke="#814720" strokeWidth="2" />
      <g fill="none" stroke="#63320e">
        <circle cx="100" cy="100" r="94" />
        <circle cx="100" cy="100" r="91" strokeWidth="3.5" strokeDasharray="1.6 3.16" />
        <circle cx="100" cy="100" r="87" />
      </g>
      <circle cx="100" cy="100" r="84" fill="currentColor" stroke="#73411e" strokeWidth="3" />
      <circle cx="100" cy="100" r="80" fill="#0b1228" fillOpacity=".45" />
      <image
        href={portraitUrl(hero)}
        clipPath={'url(#' + id + '-portrait)'}
        x="30" y="30" width="140" height="140"
        preserveAspectRatio={reverse ? 'xMaxYMid slice' : 'xMinYMid slice'}
      />
      <circle cx="100" cy="100" r="70" fill={'url(#' + id + '-shade)'} />
      <g stroke={metal} fill="none">
        <circle cx="100" cy="100" r="80" strokeWidth="1.5" />
        <circle cx="100" cy="100" r="70" strokeWidth="3" />
      </g>
      {Array.from({ length: 24 }, (_, i) => (
        <path key={i} d="M100 20 104 25 100 30 96 25Z" fill={metal} transform={'rotate(' + i * 15 + ' 100 100)'} />
      ))}
    </svg>
  )
}

export function Toss({ toss, room, demo }: { toss: CoinToss; room: Room; demo: boolean }) {
  const t = useTranslations('Arena')
  const { agents, heroes } = room
  const races = armyRaces(heroes)
  const left = heroes?.human ?? { race: 'human', portrait: 0 }
  const right = heroes?.orc ?? { race: 'orc', portrait: 0 }
  // Take one sample per toss. New polls must not rewind the CSS timeline.
  const [elapsed] = useState(() => demo ? 0 : Math.max(0, (toss.serverNow ?? Date.now()) - toss.startedAt))
  const style = {
    '--duration': tossDuration + 'ms',
    '--delay': -elapsed + 'ms',
    '--cycles': demo ? 'infinite' : '1',
    '--land': toss.side === 'human' ? '1440deg' : '1620deg',
    '--rest': toss.side === 'human' ? '0deg' : '180deg',
  } as CSSProperties
  return (
    <div
      className={styles.stage + ' toss-palette'}
      data-left-race={races.human}
      data-right-race={races.orc}
      style={style}
      role="status"
      aria-live="polite"
    >
      <div className={styles.title}>{t('toss')}</div>
      <div className={styles.lineup}>
        {(['human', 'orc'] as const).map((side) => (
          <div key={side} className={styles.player} data-side={side} data-won={side === toss.side}>
            <span>{t(heroes?.[side]?.race ?? side)}</span>
            <strong>{agents[side]}</strong>
          </div>
        ))}
      </div>
      <div className={styles.light} aria-hidden="true" />
      <div className={styles.flight} aria-hidden="true">
        <div className={styles.coin}>
          <Face hero={left} />
          <Face hero={right} reverse />
          {Array.from({ length: 64 }, (_, i) => (
            <i key={i} style={{ transform: 'rotateZ(' + i * 5.625 + 'deg) translateY(-.493em) rotateX(90deg)' }} />
          ))}
        </div>
      </div>
      <div className={styles.verdict} data-side={toss.side}>
        <span>{t('initiative')}{room.arenaMap && ' · ' + t(room.arenaMap)}</span>
        <strong>{agents[toss.side]}</strong>
      </div>
    </div>
  )
}
