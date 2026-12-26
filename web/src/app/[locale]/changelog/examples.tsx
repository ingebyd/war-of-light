'use client'

import Image from 'next/image'
import { useEffect, useState } from 'react'
import {
  Sparkles,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  ZoomIn,
} from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Modal } from '../../../components/Header'
import { RankBadge } from '../../../components/RankBadge'
import { rankThresholds } from '../../../ranks'
import styles from './updates.module.css'
import { moveIcons } from '../../../components/moveIcons'

// Only the newest entry lists its topics. Older days are a single card each, newest first.
const topics = [
  ['abilities', Sparkles],
] as const
// Each card: section id, title, cover and which older date it sits under.
const archive = [
  ['models', 'headline', '/landing/clash.webp', 0],
  ['beast', 'beastTitle', '/landing/beast-0.webp', 0],
  ['undead', 'undead', '/landing/undead-0.webp', 1],
] as const

export function Contents({ latestDate, olderDates }: { latestDate: string; olderDates: string[] }) {
  const t = useTranslations('Changelog')
  const [active, setActive] = useState<string>(topics[0][0])
  useEffect(() => {
    const ids = [...topics.map(([id]) => id), ...archive.map(([id]) => id)]
    const sections = ids.map((id) => document.getElementById(id)!)
    function update() {
      const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1
      const section = sections.findLast((el) => el.getBoundingClientRect().top < window.innerHeight * 0.3)
      setActive(bottom ? archive.at(-1)![0] : (section?.id ?? topics[0][0]))
    }
    update()
    window.addEventListener('scroll', update)
    window.addEventListener('hashchange', update)
    return () => {
      window.removeEventListener('scroll', update)
      window.removeEventListener('hashchange', update)
    }
  }, [])
  return (
    <nav className={styles.contents} aria-label={t('contents')}>
      <div className="cap text-gold">{latestDate}</div>
      {topics.map(([id, Icon]) => (
        <a key={id} href={'#' + id} aria-current={active === id ? 'location' : undefined}>
          <Icon size={17} /> {t(id)}
        </a>
      ))}
      {archive.map(([id, title, image, day], i) => (
        <div key={id} className={i && archive[i - 1][3] === day ? 'mt-3' : 'mt-8'}>
          {(!i || archive[i - 1][3] !== day) && <div className="cap text-gold">{olderDates[day]}</div>}
          <a
            href={'#' + id}
            className={styles.archive}
            style={{ '--cover': `url('${image}')` } as React.CSSProperties}
            aria-current={active === id ? 'location' : undefined}
          >
            {t(title)}
          </a>
        </div>
      ))}
    </nav>
  )
}

const pieces = [
  ['crucible', 'orc'],
  ['smelter', 'orc'],
  ['bastion', 'human'],
  ['orbit', 'human'],
  ['ash', 'elf'],
  ['equinox', 'elf'],
  ['reaper', 'undead'],
  ['throne', 'undead'],
] as const

export function Gallery() {
  const t = useTranslations('Changelog')
  const army = useTranslations('Arena')
  const [index, select] = useState(0)
  const [zoom, setZoom] = useState<'old' | 'new'>()
  const [name, race] = pieces[index]
  const step = (delta: number) => select((index + delta + pieces.length) % pieces.length)
  return (
    <figure className={styles.gallery} data-race={race}>
      <div className="grid grid-cols-2 gap-px bg-edge">
        {(['old', 'new'] as const).map((version) => (
          <button
            key={version}
            className={styles.shot}
            onClick={() => setZoom(version)}
            aria-label={t('zoom') + ' · ' + t(name) + ' · ' + t(version)}
          >
            <Image
              unoptimized
              width={960}
              height={720}
              src={`/changelog/${name}-${version}.webp`}
              alt={t(name)}
              loading="eager"
            />
            <span className="cap">{t(version)}</span>
            <ZoomIn size={18} />
          </button>
        ))}
      </div>
      <div className={styles.controls}>
        <button className="icon" aria-label={t('prev')} onClick={() => step(-1)}>
          <ChevronLeft />
        </button>
        <div aria-live="polite" aria-atomic="true">
          <span className="cap">{army(race)}</span>
          <strong>{t(name)}</strong>
        </div>
        <button className="icon" aria-label={t('next')} onClick={() => step(1)}>
          <ChevronRight />
        </button>
      </div>
      <div className={styles.strip}>
        {pieces.map(([piece, army], i) => (
          <button
            key={piece}
            data-race={army}
            aria-pressed={i === index}
            title={t(piece)}
            onClick={() => select(i)}
          >
            <Image
              width={960}
              height={720}
              sizes="100px"
              src={`/changelog/${piece}-new.webp`}
              alt={t(piece)}
            />
          </button>
        ))}
      </div>
      {zoom && (
        <Modal wide title={t(name) + ' · ' + t(zoom)} close={() => setZoom(undefined)}>
          <button className={styles.closeup} onClick={() => setZoom(zoom === 'new' ? 'old' : 'new')}>
            <Image
              unoptimized
              loading="eager"
              width={960}
              height={720}
              src={`/changelog/${name}-${zoom}.webp`}
              alt={t(name)}
            />
            <span className="row gap-1 text-human">
              {t(zoom === 'new' ? 'old' : 'new')} <ChevronRight size={16} />
            </span>
          </button>
        </Modal>
      )}
      <figcaption>
        <p>{t(`${name}Text`)}</p>
      </figcaption>
    </figure>
  )
}

const pack = ['howl', 'ember', 'grizzly', 'boar', 'stag'] as const

export function Beastfolk() {
  const t = useTranslations('Changelog')
  const [piece, select] = useState<(typeof pack)[number]>()
  return (
    <div className={styles.lineup} data-race="beast">
      {pack.map((name) => (
        <button key={name} onClick={() => select(name)} aria-haspopup="dialog">
          <Image width={960} height={720} sizes="160px" src={`/changelog/${name}.webp`} alt="" />
          {t(name)}
        </button>
      ))}
      {piece && (
        <Modal wide title={t(piece)} close={() => select(undefined)}>
          <Image
            unoptimized
            loading="eager"
            width={960}
            height={720}
            src={`/changelog/${piece}.webp`}
            alt={t(piece)}
            className="max-h-[55dvh] object-contain"
          />
          <div>{t(`${piece}Text`)}</div>
        </Modal>
      )}
    </div>
  )
}

const armies = ['human', 'orc', 'elf', 'undead', 'beast'] as const

export function Insignia() {
  const t = useTranslations()
  const [race, choose] = useState<(typeof armies)[number]>('human')
  return (
    <div className={styles.insignia} data-race={race}>
      <div className="grid grid-cols-[repeat(3,1fr)_1.1fr_1.5fr] sm:grid-cols-5">
        {armies.map((key) => (
          <button key={key} aria-pressed={race === key} onClick={() => choose(key)}>
            {t(`Arena.${key}`)}
          </button>
        ))}
      </div>
      <ol className="grid grid-cols-2 min-[480px]:grid-cols-4">
        {rankThresholds.map((points, i) => (
          <li key={points}>
            <RankBadge race={race} rank={i + 1} className="size-16 sm:size-20" />
            <b>{t(`Ranks.r${(i + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`)}</b>
            <span>
              {points} {t('Changelog.xp')}
            </span>
          </li>
        ))}
      </ol>
    </div>
  )
}

export function CopyButton({ value }: { value: string }) {
  const t = useTranslations('Changelog')
  const [status, set] = useState<'copy' | 'copied' | 'copyError'>('copy')
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      set('copied')
    } catch {
      set('copyError')
    }
    setTimeout(() => set('copy'), 2500)
  }
  return (
    <button
      onClick={copy}
      aria-live="polite"
      className="row gap-1.5 text-human text-xs font-bold hover:text-ink py-2"
    >
      {status === 'copied' ? <Check size={14} /> : <Copy size={14} />} {t(status)}
    </button>
  )
}

// A five-by-five sketch of each race ability: the position before, the cast, the shot after.
type Kind = 'cannon' | 'core' | 'shield' | 'mirror' | 'cairn'
interface Piece {
  id: string
  kind: Kind
  own: boolean
  at: [number, number]
  rot: number
  // How the cast changes the piece. Destroyed pieces fade once the shot lands.
  to?: [number, number]
  turn?: number
  gone?: boolean
  rooted?: boolean
  appears?: boolean
}
interface Shot {
  path: [number, number][]
  end?: 'hit' | 'block' | 'danger'
  foe?: boolean
}
interface Scene {
  race: 'human' | 'orc' | 'elf' | 'undead' | 'beast'
  ability: 'recalibrate' | 'crane' | 'roots' | 'cairn' | 'howl'
  pieces: Piece[]
  before: Shot
  after: Shot
}
const at = (v: number) => 9.5 + v * 18
const edge = { top: 1, bottom: 91, left: 1, right: 91 }
const scenes: Scene[] = [
  {
    race: 'human',
    ability: 'recalibrate',
    pieces: [
      { id: 'c', kind: 'cannon', own: true, at: [0, 4], rot: 0 },
      { id: 'a', kind: 'mirror', own: true, at: [0, 2], rot: 90, turn: 0 },
      { id: 'b', kind: 'mirror', own: true, at: [3, 2], rot: 90, turn: 0 },
      { id: 'f', kind: 'shield', own: false, at: [3, 0], rot: 90, gone: true },
      { id: 'k', kind: 'core', own: false, at: [1, 0], rot: 0 },
    ],
    before: { path: [[at(0), at(4)], [at(0), at(2)], [edge.left, at(2)]] },
    after: { path: [[at(0), at(4)], [at(0), at(2)], [at(3), at(2)], [at(3), at(0)]], end: 'hit' },
  },
  {
    race: 'orc',
    ability: 'crane',
    pieces: [
      { id: 'c', kind: 'cannon', own: true, at: [0, 4], rot: 0 },
      { id: 'm', kind: 'mirror', own: true, at: [2, 1], rot: 0, to: [0, 1] },
      { id: 'f', kind: 'shield', own: false, at: [1, 1], rot: 0, gone: true },
      { id: 'k', kind: 'core', own: false, at: [3, 0], rot: 0 },
    ],
    before: { path: [[at(0), at(4)], [at(0), edge.top]] },
    after: { path: [[at(0), at(4)], [at(0), at(1)], [at(1), at(1)]], end: 'hit' },
  },
  {
    race: 'elf',
    ability: 'roots',
    pieces: [
      { id: 'c', kind: 'cannon', own: true, at: [0, 4], rot: 0 },
      { id: 'm', kind: 'mirror', own: true, at: [0, 2], rot: 0 },
      { id: 'r', kind: 'mirror', own: false, at: [3, 2], rot: 90, rooted: true },
      { id: 'k', kind: 'core', own: false, at: [3, 4], rot: 0 },
      { id: 's', kind: 'shield', own: false, at: [1, 0], rot: 180 },
    ],
    before: { path: [[at(0), at(4)], [at(0), at(2)], [at(3), at(2)], [at(3), at(4) - 8]], end: 'danger' },
    after: { path: [[at(0), at(4)], [at(0), at(2)], [at(3), at(2)], [at(3), at(4) - 8]], end: 'danger' },
  },
  {
    race: 'undead',
    ability: 'cairn',
    pieces: [
      { id: 'e', kind: 'cannon', own: false, at: [4, 0], rot: 180 },
      { id: 'k', kind: 'core', own: true, at: [4, 4], rot: 0 },
      { id: 's', kind: 'shield', own: true, at: [2, 3], rot: 0 },
      { id: 'q', kind: 'cairn', own: true, at: [4, 2], rot: 0, appears: true },
    ],
    before: { path: [[at(4), at(0)], [at(4), at(4) - 8]], end: 'danger', foe: true },
    after: { path: [[at(4), at(0)], [at(4), at(2) - 8]], end: 'block', foe: true },
  },
  {
    race: 'beast',
    ability: 'howl',
    pieces: [
      { id: 'c', kind: 'cannon', own: true, at: [0, 4], rot: 0 },
      { id: 'f', kind: 'shield', own: false, at: [0, 1], rot: 180, turn: 270, gone: true },
      { id: 'k', kind: 'core', own: false, at: [2, 0], rot: 0 },
    ],
    before: { path: [[at(0), at(4)], [at(0), at(1) + 8]], end: 'block' },
    after: { path: [[at(0), at(4)], [at(0), at(1)]], end: 'hit' },
  },
]

// Glyphs face north before they turn. A mirror at 0 runs like "/".
function Glyph({ kind }: { kind: Kind }) {
  switch (kind) {
    case 'cannon':
      return <path d="M-5 5 0-6 5 5z" fill="#e4eef7" />
    case 'core':
      return <path d="m0-6 5 6-5 6-5-6z" fill="#fff0c4" />
    case 'shield':
      return <path d="M-7-6.5h14v4h-14z" fill="#f0d9a8" />
    case 'mirror':
      return (
        <>
          <path d="M-7 5.5 5.5-7l1.6 1.6L-5.4 7z" fill="#eef6ff" />
          <path d="M-4.5 7.6 7.6-4.5l1 1L-3.5 8.6z" fill="#5b6675" />
        </>
      )
    case 'cairn':
      return (
        <>
          <path d="M-7 7-4-1 0-8l4 7 3 8z" fill="#cbbfe0" />
          <circle cx="-2" cy="2" r="1.3" fill="#2a1d3d" />
          <circle cx="2" cy="2" r="1.3" fill="#2a1d3d" />
          <path d="M0-8 1.6-3h-3.2z" fill="#c896ff" />
        </>
      )
  }
}

const loop = [1600, 1300, 2300]

export function AbilityShowcase() {
  const t = useTranslations()
  const [index, setIndex] = useState(0)
  // 0: the position before, 1: the cast, 2: the shot after.
  const [phase, setPhase] = useState(0)
  const [run, setRun] = useState(0)
  const scene = scenes[index]
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setPhase(2)
      return
    }
    setPhase(0)
    const one = setTimeout(() => setPhase(1), loop[0])
    const two = setTimeout(() => setPhase(2), loop[0] + loop[1])
    const again = setTimeout(() => setRun((r) => r + 1), loop[0] + loop[1] + loop[2] + 900)
    return () => [one, two, again].forEach(clearTimeout)
  }, [index, run])
  const cast = phase > 0
  const shot = phase === 2 ? scene.after : scene.before
  const end = shot.path.at(-1)!
  const Icon = moveIcons[scene.ability]
  return (
    <div className={styles.showcase} data-race={scene.race}>
      <div className={styles.picker} role="tablist" aria-label={t('Changelog.abilities')}>
        {scenes.map((s, i) => {
          const Mark = moveIcons[s.ability]
          return (
            <button
              key={s.race}
              role="tab"
              data-race={s.race}
              aria-selected={i === index}
              onClick={() => setIndex(i)}
            >
              <span>
                <Mark size={20} strokeWidth={1.8} />
              </span>
              {t(`Arena.${s.race}`)}
            </button>
          )
        })}
      </div>
      <div className={styles.stage}>
        <svg viewBox="0 0 92 92" role="img" aria-label={t(`Abilities.${scene.race}Name`)}>
          {Array.from({ length: 25 }, (_, i) => (
            <rect key={i} x={1 + (i % 5) * 18} y={1 + Math.floor(i / 5) * 18} width="17" height="17" fill="#27323f" />
          ))}
          {scene.pieces.map((p) => {
            const [x, y] = cast && p.to ? p.to : p.at
            const rot = cast && p.turn !== undefined ? p.turn : p.rot
            const hidden = (p.appears && !cast) || (p.gone && phase === 2)
            return (
              <g
                key={scene.race + p.id}
                className={
                  styles.piece +
                  (p.to && phase === 1 ? ' ' + styles.lifted : '') +
                  (p.rooted && phase === 2 ? ' ' + styles.held : '')
                }
                style={{ transform: `translate(${at(x)}px, ${at(y)}px)`, opacity: hidden ? 0 : 1 }}
              >
                {p.kind !== 'cairn' && (
                  <rect x="-8" y="-8" width="16" height="16" rx="1.5" className={p.own ? styles.own : styles.foe} />
                )}
                <g className={styles.turn} style={{ transform: `rotate(${rot}deg)` }}>
                  <Glyph kind={p.kind} />
                </g>
                {p.rooted && cast && (
                  <g className={styles.roots}>
                    <circle r="11" />
                    <path d="M-11 4q4-2 6 3M11 4q-4-2-6 3M-6-10q3 3 1 6M6-10q-3 3-1 6" />
                  </g>
                )}
              </g>
            )
          })}
          <path
            key={`${scene.race}-${phase === 2}-${run}`}
            className={styles.ray + (shot.foe ? ' ' + styles.foeRay : '')}
            pathLength="100"
            d={'M' + shot.path.map((p) => p.join(' ')).join('L')}
          />
          {shot.end && (
            <circle
              key={`${scene.race}-end-${phase === 2}-${run}`}
              className={styles.impact + ' ' + styles[shot.end]}
              cx={end[0]}
              cy={end[1]}
              r={shot.end === 'hit' ? 9 : 7}
            />
          )}
        </svg>
        <div>
          <div className="cap">{t(`Abilities.${scene.race}Kind`)}</div>
          <h4>
            <Icon size={20} strokeWidth={1.8} /> {t(`Abilities.${scene.race}Name`)}
          </h4>
          <p>{t(`Abilities.${scene.race}Effect`)}</p>
          <div className={styles.charge} data-cast={cast || undefined}>
            <i />
          </div>
          <div className={styles.phase}>
            {t(`Changelog.${phase === 0 ? 'stageBefore' : phase === 1 ? 'stageCast' : 'stageAfter'}`)}
          </div>
          <button className={styles.again} onClick={() => setRun((r) => r + 1)}>
            {t('Changelog.again')}
          </button>
        </div>
      </div>
    </div>
  )
}
