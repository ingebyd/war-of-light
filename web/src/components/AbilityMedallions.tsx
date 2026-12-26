'use client'

import { useEffect, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { AbilityStates } from '../../../src/abilityDemo'
import type { Ability, Match, Side } from '../../../src/match'
import { moveIcons } from './moveIcons'
import styles from './AbilityMedallions.module.css'

const full = 20
type Race = 'human' | 'orc' | 'elf' | 'undead' | 'beast'
type Medal = { race: Race; ability: Ability; charge: number; mode: 'charging' | 'ready' | 'effect' }
const demoAbility: Record<Side, Ability> = { human: 'recalibrate', orc: 'crane' }

// What a real match shows: each side's charge, and whether its cairn or roots stand on the board.
function fromMatch(match: Match): Partial<Record<Side, Medal>> | undefined {
  if (!match.abilities?.length) return undefined
  const out: Partial<Record<Side, Medal>> = {}
  for (const a of match.abilities) {
    const acting =
      match.effects?.cairns?.some((c) => c.side === a.side) || match.effects?.roots?.some((r) => r.side === a.side)
    out[a.side] = {
      race: a.race as Race,
      ability: a.ability,
      charge: a.charge,
      mode: acting ? 'effect' : a.ready ? 'ready' : 'charging',
    }
  }
  return out
}

// Race ability medallions under the commander portraits. A real match feeds them from its state,
// the ability demo from scene events. The owner who plays for a warrior casts from its medallion.
export function AbilityMedallions({
  match,
  castable,
  casting,
  onCast,
}: {
  match?: Match
  castable?: Side
  casting?: boolean
  onCast?: () => void
}) {
  const t = useTranslations('Abilities')
  const [demo, setDemo] = useState<Partial<Record<Side, Medal>>>()
  const [flash, setFlash] = useState({ human: 0, orc: 0 })
  const live = match && fromMatch(match)
  const states = live ?? demo
  const prior = useRef<Partial<Record<Side, Medal['mode']>>>(undefined)
  useEffect(() => {
    const listen = (event: Event) => {
      const next = (event as CustomEvent<AbilityStates>).detail
      setDemo({
        human: { race: 'human', ability: demoAbility.human, ...next.human },
        orc: { race: 'orc', ability: demoAbility.orc, ...next.orc },
      })
    }
    window.addEventListener('wol:abilities', listen)
    return () => window.removeEventListener('wol:abilities', listen)
  }, [])
  const shown = !!states
  // The journal starts below the right medallion only while medallions are shown.
  useEffect(() => {
    if (!shown) return
    document.documentElement.dataset.abilities = '1'
    return () => {
      delete document.documentElement.dataset.abilities
    }
  }, [shown])
  const humanMode = states?.human?.mode,
    orcMode = states?.orc?.mode
  useEffect(() => {
    const now = { human: humanMode, orc: orcMode }
    for (const side of ['human', 'orc'] as const)
      if (prior.current?.[side] && prior.current[side] !== 'effect' && now[side] === 'effect')
        setFlash((f) => ({ ...f, [side]: f[side] + 1 }))
    prior.current = now
  }, [humanMode, orcMode])
  if (!states) return null
  return (
    <>
      {(['human', 'orc'] as const).map((side) => {
        const state = states[side]
        if (!state) return null
        const Icon = moveIcons[state.ability]
        const charge = Math.min(state.charge, full)
        const percent = state.mode === 'effect' && !live ? 0 : (charge / full) * 100
        const status =
          state.mode === 'effect'
            ? t('acting')
            : state.mode === 'ready'
              ? t('ready')
              : t('charging', { count: full - charge })
        const canCast = castable === side && state.mode === 'ready' && !!onCast
        return (
          <div
            key={side}
            className={[styles.ability, styles[side], styles[state.mode], casting && canCast ? styles.casting : '']
              .filter(Boolean)
              .join(' ')}
            style={{ '--fill': percent + '%' } as React.CSSProperties}
          >
            <button
              type="button"
              key={flash[side]}
              className={styles.medal + (flash[side] ? ' ' + styles.flash : '') + (canCast ? ' ' + styles.castable : '')}
              aria-label={t(`${state.race}Name`) + ' · ' + status}
              aria-pressed={canCast ? !!casting : undefined}
              aria-disabled={!canCast}
              onClick={canCast ? onCast : undefined}
            >
              <div className={styles.disc}>
                <Icon strokeWidth={1.8} />
              </div>
            </button>
            <div className={styles.bar}>
              <i />
            </div>
            <div
              role="tooltip"
              className={styles.card + ' rounded-xl border border-edge bg-panel/98 shadow-xl shadow-black/40'}
            >
              <div
                className={
                  'row gap-2.5 border-b border-edge px-3 py-2.5 ' +
                  (side === 'orc' ? 'bg-orc/10 text-orc' : 'bg-human/10 text-human')
                }
              >
                <span className={styles.icon}>
                  <Icon strokeWidth={1.8} />
                </span>
                <div>
                  <div className="text-[11px] tracking-wider uppercase font-bold">{t(`${state.race}Kind`)}</div>
                  <h3 className="font-bold text-ink leading-5">{t(`${state.race}Name`)}</h3>
                </div>
              </div>
              <div className="p-3 grid gap-2 text-[13px] leading-[1.45]">
                <p>{t(`${state.race}Effect`)}</p>
                <p className="text-muted">
                  {t(`${state.race}Resource`)} {charge}/{full} · {status}
                </p>
                <p className="text-muted">{t(canCast ? 'castHint' : 'turn')}</p>
              </div>
            </div>
          </div>
        )
      })}
    </>
  )
}
