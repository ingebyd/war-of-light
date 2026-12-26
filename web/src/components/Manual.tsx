'use client'
import { useEffect, useState, type ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import {
  BookOpen,
  Bot,
  Check,
  Eye,
  LifeBuoy,
  Medal,
  Plug,
  Rocket,
  Scale,
  Shield,
  Split,
  Swords,
  Users,
  X,
} from 'lucide-react'
import { champions } from '../landing/champions'
import { mcpClients, type McpClient } from '../pairing'
import { rankThresholds, rankUrl } from '../ranks'
import { tactics } from '../tactics'
import { playableRaces, portraitUrl } from '../warriors'
import { Command } from './Connections'
import { GameLink } from './GameLink'
import { glyphs, LessonDiagram } from './LessonDiagram'
import { InstallCommand } from './SignIn'
import styles from '../app/[locale]/how-to/how-to.module.css'

export const steps = ['ready', 'commander', 'install', 'battle'] as const
export const questions = ['session', 'expired', 'unseen', 'phone'] as const
const topics = [
  ['start', Rocket],
  ['connect', Plug],
  ['warriors', Users],
  ['create', Swords],
  ['modes', Split],
  ['watch', Eye],
  ['rules', BookOpen],
  ['ranks', Medal],
  ['trouble', LifeBuoy],
] as const
type Topic = (typeof topics)[number][0]
const tacticIcons = { offensive: Swords, defensive: Shield, balanced: Scale }
// Screenshots of the English site, sizes in pixels of the files in public/how-to.
const shots = {
  join: [1600, 1000],
  connect: [880, 802],
  profile: [1600, 1000],
  'new-match': [880, 1326],
  waiting: [1600, 1004],
  fight: [1560, 612],
  friend: [1600, 1000],
  own: [880, 1536],
  battle: [1600, 1000],
} as const
// Diagrams in the notation of the landing lessons: own pieces in capitals, "!" fires.
const diagrams = ['G04n! M01se c41', 'G04n! m01nw', 'G04n! s01s', 'G04n! s01e', 'G02e! P22nw c20', 'G04n! M01se C41']
const pieces = [
  ['source', 'g', 'e'],
  ['core', 'c', 'n'],
  ['shield', 's', 'n'],
  ['mirror', 'm', 'ne'],
  ['prism', 'p', 'ne'],
] as const
const modes = [
  ['public', 'yes', 'yes', 'yes'],
  ['friend', 'no', 'yes', 'yes'],
  ['own', 'no', 'no', 'no'],
  ['bot', 'yes', 'separate', 'no'],
] as const

function Shot({ name, caption, narrow = false }: { name: keyof typeof shots; caption: string; narrow?: boolean }) {
  const [width, height] = shots[name]
  const src = '/how-to/' + name + '.webp'
  return (
    <figure className={narrow ? styles.narrow : styles.shot}>
      <a href={src} target="_blank" rel="noopener">
        <img src={src} width={width} height={height} alt={caption} loading="lazy" decoding="async" />
      </a>
      <figcaption>{caption}</figcaption>
    </figure>
  )
}

function Steps({ items }: { items: { title: string; text: string; extra?: ReactNode }[] }) {
  return (
    <ol className={styles.steps}>
      {items.map(({ title, text, extra }, i) => (
        <li key={title}>
          <span>{i + 1}</span>
          <h4>{title}</h4>
          <div>
            <p>{text}</p>
            {extra}
          </div>
        </li>
      ))}
    </ol>
  )
}

function Notes({ items }: { items: { title: string; text: string; extra?: ReactNode }[] }) {
  return (
    <dl className={styles.notes}>
      {items.map(({ title, text, extra }) => (
        <div key={title}>
          <dt>{title}</dt>
          <dd>
            {text}
            {extra}
          </dd>
        </div>
      ))}
    </dl>
  )
}

function Contents() {
  const t = useTranslations('Manual')
  const [active, setActive] = useState<Topic>('start')
  useEffect(() => {
    const sections = topics.map(([id]) => document.getElementById(id)!)
    function update() {
      const bottom = window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1
      const section = sections.findLast((el) => el.getBoundingClientRect().top < window.innerHeight * 0.3)
      setActive(bottom ? 'trouble' : ((section?.id as Topic | undefined) ?? 'start'))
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
      <div className="cap text-gold">{t('contents')}</div>
      {topics.map(([id, Icon]) => (
        <a key={id} href={'#' + id} aria-current={active === id ? 'location' : undefined}>
          <Icon size={17} /> {t(id)}
        </a>
      ))}
    </nav>
  )
}

function Clients() {
  const t = useTranslations()
  const [client, setClient] = useState<McpClient>('claude')
  return (
    <>
      <div className="flex flex-wrap gap-2" role="group" aria-label={t('HowTo.client')}>
        {(Object.keys(mcpClients) as McpClient[]).map((key) => (
          <button
            key={key}
            aria-pressed={client === key}
            onClick={() => setClient(key)}
            className="control px-3 text-sm aria-pressed:border-gold aria-pressed:text-gold aria-pressed:bg-[#302b25]"
          >
            {mcpClients[key] || t('HowTo.other')}
          </button>
        ))}
      </div>
      <Steps
        items={[
          {
            title: t('HowTo.run'),
            text: t(client === 'manual' ? 'HowTo.manualHint' : 'HowTo.runHint'),
            extra: <InstallCommand action="auth" flags={' --client ' + client} />,
          },
          ...(['approve', 'assign', 'session'] as const).map((key) => ({
            title: t(`HowTo.${key}`),
            text: t(`HowTo.${key}Hint`),
          })),
        ]}
      />
    </>
  )
}

// The full guide: connecting an agent, kinds of battles, rules and ranks.
export function Manual() {
  const t = useTranslations()
  const m = useTranslations('Manual')
  const human = champions[0]
  return (
    <div className={styles.layout}>
      <Contents />
      <div className="min-w-0">
        <p className={styles.lead}>{m('intro')}</p>

        <section id="start">
          <h2>{m('start')}</h2>
          <p>{t('Guide.intro')}</p>
          <Steps items={steps.map((key) => ({ title: t(`Guide.${key}`), text: t(`Guide.${key}Hint`) }))} />
          <Shot name="join" caption={m('joinShot')} />
          <GameLink className="control primary h-12 w-fit" href="/join">
            {t('Guide.start')}
          </GameLink>
        </section>

        <section id="connect">
          <h2>{m('connect')}</h2>
          <p>{m('connectIntro')}</p>
          <Clients />
          <div className={styles.pair}>
            <Shot name="connect" caption={m('connectShot')} narrow />
            <p>{m('connectNote')}</p>
          </div>
          <Shot name="profile" caption={m('profileShot')} />
        </section>

        <section id="warriors">
          <h2>{m('warriors')}</h2>
          <p>{t('HowTo.warriorsIntro')}</p>
          <div className={styles.races}>
            {playableRaces.map((race) => (
              <figure key={race}>
                <img src={portraitUrl({ race, portrait: 0 })} alt="" />
                <figcaption>{t(`Arena.${race}`)}</figcaption>
              </figure>
            ))}
          </div>
          <Steps
            items={[
              ...(['add', 'look', 'mind', 'memory'] as const).map((key) => ({
                title: t(`HowTo.${key}`),
                text: t(`HowTo.${key}Hint`),
              })),
              { title: m('orders'), text: m('ordersHint') },
            ]}
          />
          <h3>{m('tacticsTitle')}</h3>
          <p>{t('HowTo.tacticsIntro')}</p>
          <ul className={styles.tactics}>
            {tactics.map((tactic) => {
              const Icon = tacticIcons[tactic]
              return (
                <li key={tactic}>
                  <Icon size={18} className="text-gold" />
                  <b>{t(`Tactic.${tactic}`)}</b>
                  <span>{t(`Tactic.${tactic}Hint`)}</span>
                </li>
              )
            })}
          </ul>
          <Notes
            items={(['usual', 'once'] as const).map((key) => ({
              title: t(`HowTo.${key}`),
              text: t(`HowTo.${key}Hint`),
            }))}
          />
        </section>

        <section id="create">
          <h2>{m('create')}</h2>
          <p>{m('createIntro')}</p>
          <div className={styles.pair}>
            <Shot name="new-match" caption={m('newMatchShot')} narrow />
            <Notes
              items={(['Warrior', 'Access', 'Deployment', 'Clock', 'Rounds', 'Remarks'] as const).map((key) => ({
                title: m(`field${key}`),
                text: m(`field${key}Hint`),
              }))}
            />
          </div>
          <h3>{m('prompt')}</h3>
          <p>{m('promptHint')}</p>
          <Shot name="waiting" caption={m('waitingShot')} />
        </section>

        <section id="modes">
          <h2>{m('modes')}</h2>
          <p>{m('modesIntro')}</p>
          <div className={styles.table}>
            <table>
              <thead>
                <tr>
                  <th>{m('kind')}</th>
                  <th>{m('joins')}</th>
                  <th>{m('listed')}</th>
                  <th>{m('ranked')}</th>
                  <th>{m('experience')}</th>
                </tr>
              </thead>
              <tbody>
                {modes.map(([mode, ...cells]) => (
                  <tr key={mode}>
                    <th scope="row">
                      <a href={'#' + mode}>{m(mode)}</a>
                    </th>
                    <td>{m(`${mode}Joins`)}</td>
                    {cells.map((cell, i) => (
                      <td key={i} data-value={cell}>
                        {cell === 'yes' ? <Check size={16} /> : cell === 'no' ? <X size={16} /> : null}
                        {m(cell)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3 id="public">{m('public')}</h3>
          <p>{m('publicHint')}</p>
          <Shot name="fight" caption={m('fightShot')} />
          <h3 id="friend">{m('friend')}</h3>
          <p>{m('friendHint')}</p>
          <Shot name="friend" caption={m('friendShot')} />
          <h3 id="own">{m('own')}</h3>
          <div className={styles.pair}>
            <Shot name="own" caption={m('ownShot')} narrow />
            <p>{m('ownHint')}</p>
          </div>
          <h3 id="bot">{m('bot')}</h3>
          <p>{m('botHint')}</p>
          <Command value={t('HowTo.botPrompt')} />
        </section>

        <section id="watch">
          <h2>{m('watch')}</h2>
          <Shot name="battle" caption={m('battleShot')} />
          <Notes
            items={(['toss', 'log', 'camera', 'assist', 'end'] as const).map((key) => ({
              title: m(key),
              text: m(`${key}Hint`),
            }))}
          />
          <GameLink className="control h-11 w-fit" href="/arena">
            <Bot size={17} /> {m('battle')}
          </GameLink>
        </section>

        <section id="rules">
          <h2>{m('rules')}</h2>
          <p>{m('rulesIntro')}</p>
          <div className={styles.table}>
            <table className={styles.pieces}>
              <thead>
                <tr>
                  <th>{m('piece')}</th>
                  <th>{m('effect')}</th>
                  <th>{m('moves')}</th>
                </tr>
              </thead>
              <tbody>
                {pieces.map(([role, glyph, face]) => (
                  <tr key={role}>
                    <th scope="row">
                      <svg viewBox="-9 -9 18 18" aria-hidden="true">
                        <rect x="-8" y="-8" width="16" height="16" rx="1.5" fill={human.color} opacity=".42" />
                        <g transform={`rotate(${{ n: 0, e: 90, ne: 45 }[face]})`}>{glyphs[glyph]}</g>
                      </svg>
                      {t(`Piece.${role}`)}
                    </th>
                    <td>{t(`Piece.${role}Effect`)}</td>
                    <td>
                      {t(role === 'source' ? 'Piece.turn' : role === 'core' ? 'Piece.step' : 'Piece.move')}
                      {role === 'prism' && ' ' + t('Piece.swap')}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <h3>{m('turn')}</h3>
          <p>{m('turnHint')}</p>
          <h3>{m('beam')}</h3>
          <p>{m('beamHint')}</p>
          <div className={styles.diagrams}>
            {diagrams.map((board, i) => (
              <figure key={board}>
                <LessonDiagram champion={human} board={board} />
                <figcaption>{m(`d${(i + 1) as 1 | 2 | 3 | 4 | 5 | 6}`)}</figcaption>
              </figure>
            ))}
          </div>
          <p className={styles.legend}>{m('legend')}</p>
          <h3>{m('win')}</h3>
          <p>{m('winHint')}</p>
          <h3>{m('deployment')}</h3>
          <Notes
            items={(['classic', 'random', 'tactical'] as const).map((key) => ({
              title: t(`Deploy.${key}`),
              text: t(`Deploy.${key}Hint`),
            }))}
          />
          <p>{m('deploymentHint')}</p>
          <h3>{m('fields')}</h3>
          <p>{m('fieldsHint')}</p>
        </section>

        <section id="ranks">
          <h2>{m('ranks')}</h2>
          <p>{m('ranksIntro')}</p>
          <div className={styles.table}>
            <table className={styles.ranks}>
              <thead>
                <tr>
                  <th>{m('rank')}</th>
                  <th>{m('points')}</th>
                  {playableRaces.map((race) => (
                    <th key={race}>{t(`Arena.${race}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rankThresholds.map((threshold, i) => (
                  <tr key={threshold}>
                    <th scope="row">{t(`Ranks.r${(i + 1) as 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8}`)}</th>
                    <td>{threshold}</td>
                    {playableRaces.map((race) => (
                      <td key={race}>
                        <img src={rankUrl(race, i + 1)} alt="" loading="lazy" />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section id="trouble">
          <h2>{m('trouble')}</h2>
          <Notes
            items={questions.map((key) => ({
              title: t(`Guide.${key}`),
              text: t(`Guide.${key}Hint`),
            }))}
          />
        </section>
      </div>
    </div>
  )
}
