import { ArrowDown, ArrowRight, Volume2, VolumeX } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { armyTypes, type ArmyRace } from '../../../src/armyRaces'
import { champions, type Champion } from '../landing/champions'
import { GameLink } from './GameLink'
import { moveIcons } from './moveIcons'

const worlds = {
  human: ['/landing/pass.webp', 'recalibrate'],
  orc: ['/art/foundry-sky.webp', 'crane'],
  elf: ['/art/grove-sky.webp', 'roots'],
  undead: ['/art/veil-sky.webp', 'cairn'],
  beast: ['/art/hollow-sky.webp', 'howl'],
} as const
const armies = armyTypes.map(race => ({ ...champions.find(c => c.race === race)!, race }))

function Ability({ race }: { race: ArmyRace }) {
  const t = useTranslations()
  const [playing, setPlaying] = useState(false)
  const audio = useRef<HTMLAudioElement>(null)
  const Icon = moveIcons[worlds[race][1]]
  return (
    <div className="talent">
      <button
        type="button"
        aria-label={t('Landing.listen', { ability: t(`Abilities.${race}Name`) })}
        aria-pressed={playing}
        onClick={() => {
          const clip = audio.current!
          if (clip.paused) {
            clip.volume = 0.6
            clip.currentTime = 0
            void clip.play().catch(() => setPlaying(false))
          } else clip.pause()
        }}
      >
        <Icon strokeWidth={1.55} />
        {playing ? <VolumeX size={16} /> : <Volume2 size={16} />}
      </button>
      <audio
        ref={audio}
        src={`/sfx/${race}/cast.wav`}
        preload="none"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <div>
        <h3>{t(`Abilities.${race}Name`)}</h3>
        <p>{t(`Landing.${race}Power`)}</p>
      </div>
    </div>
  )
}

export function Armies({ onChange }: { onChange: (c: Champion) => void }) {
  const t = useTranslations()
  const track = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const [index, setIndex] = useState(0)
  const { race, color } = armies[index]
  const name = t(`Landing.${race}Name`)

  useEffect(() => {
    const section = track.current!
    const scene = stage.current!
    let last = -1
    let frame = 0
    function measure() {
      frame = 0
      const start = section.getBoundingClientRect().top
      const range = Math.max(1, section.offsetHeight - scene.offsetHeight)
      const progress = Math.min(1, Math.max(0, -start / range))
      const position = progress * (armies.length - 1)
      const next = Math.round(position)
      if (last !== next) {
        last = next
        setIndex(next)
        onChange(armies[next])
      }
      scene.style.setProperty('--progress', String(progress))
    }
    const schedule = () => { frame ||= requestAnimationFrame(measure) }
    const observer = new ResizeObserver(schedule)
    observer.observe(section)
    observer.observe(scene)
    measure()
    addEventListener('scroll', schedule, { passive: true })
    return () => {
      observer.disconnect()
      removeEventListener('scroll', schedule)
      cancelAnimationFrame(frame)
    }
  }, [onChange])

  function jump(i: number) {
    const section = track.current!
    const range = section.offsetHeight - stage.current!.offsetHeight
    const top = scrollY + section.getBoundingClientRect().top + range * i / (armies.length - 1)
    window.scrollTo({ top, behavior: 'instant' })
  }

  return (
    <section id="warriors" ref={track} aria-label={t('Landing.choose')}>
      <div
        ref={stage}
        className="theatre"
        data-army={race}
        style={{ '--race': color } as CSSProperties}
      >
        {armies.map(({race: id}, i) => (
          <div className={i === index ? 'world active' : 'world'} key={id} aria-hidden="true">
            <img className="realm" src={worlds[id][0]} loading="lazy" alt="" />
            <img className="commander-art" src={`/landing/${id}-0.webp`} loading="lazy" alt="" />
          </div>
        ))}
        <div className="army-layout">
          <div className="army-copy" key={race}>
            <div className="inscription">{t(`Arena.${race}`)}</div>
            <h2>{name}</h2>
            <blockquote>{t('Landing.quote', { agent: t(`Landing.${race}Line`) })}</blockquote>
            <Ability race={race} />
            <GameLink className="btn gold" href={{ pathname: '/join', query: { hero: race } }}>
              {t('Landing.fightAs', { agent: name })}<ArrowRight size={19} />
            </GameLink>
          </div>
          <div className="army-foot">
            <nav className="armory" aria-label={t('Landing.choose')}>
              {armies.map(({race: id}, i) => (
                <button
                  key={id}
                  type="button"
                  aria-label={t(`Arena.${id}`)}
                  aria-pressed={i === index}
                  onClick={() => jump(i)}
                >
                  <img src={`/landing/portrait-${id}.webp`} alt="" />
                  <span>{t(`Arena.${id}`)}</span>
                </button>
              ))}
            </nav>
            <a className="watch-duel" href="#battle">{t('Landing.watchBattle')}<ArrowDown size={16} /></a>
          </div>
        </div>
      </div>
    </section>
  )
}
