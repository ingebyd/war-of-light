'use client'

import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Check, RotateCcw, RotateCw, X } from 'lucide-react'
import { cell, index, type Action, type Match } from '../../../src/match'
import { label } from '../../../src/optics'
import { castStep, type CastChoice } from '../cast'
import type { viewer } from '../viewer'
import { moveIcons } from './moveIcons'

// The owner casts the warrior's ready ability: pick the targets on the board, then confirm.
// Every choice narrows the ability entries in legal, so only a legal cast can be confirmed.
export function CastPicker({
  match,
  submit,
  cancel,
  pending,
  view,
}: {
  match: Match
  submit: (action: Action) => void
  cancel: () => void
  pending: boolean
  view: Awaited<ReturnType<typeof viewer>> | null
}) {
  const t = useTranslations()
  const [choice, setChoice] = useState<CastChoice>({})
  const { kind, stage, pieces, cells, spins, chosen } = castStep(match.legal, choice)
  const at = (id?: string) => (id ? match.units.find((u) => u.id === id) : undefined)
  // The board marks candidate pieces and cells the same way it marks plain moves.
  const marks: Action[] =
    stage === 'unit' || stage === 'other'
      ? pieces.flatMap((id) => {
          const u = at(id)
          return u ? [{ unit: id, kind: 'step', to: index(u.at) } as Action] : []
        })
      : stage === 'cell'
        ? cells.map((n) => ({ unit: choice.unit ?? '', kind: 'step', to: n }) as Action)
        : []
  const selected = at(choice.other) ?? at(choice.unit)

  useEffect(() => {
    function pick(n: number) {
      if (stage === 'cell') {
        if (!cells.includes(n)) return false
        setChoice((c) => ({ ...c, to: n }))
        return true
      }
      if (stage === 'unit' || stage === 'other') {
        const id = pieces.find((p) => {
          const u = at(p)
          return u && index(u.at) === n
        })
        if (!id) return false
        setChoice((c) => (stage === 'unit' ? { ...c, unit: id } : { ...c, other: id }))
        return true
      }
      return false
    }
    view?.assist(pending ? undefined : pick, selected, marks)
    return () => view?.assist()
  }, [view, match, choice, pending])
  useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === 'Escape' && cancel()
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [cancel])

  if (!kind) return null
  const Icon = moveIcons[kind]
  const prompt =
    stage === 'cell'
      ? t('Cast.pickCell')
      : stage === 'unit'
        ? t(kind === 'roots' || kind === 'howl' ? 'Cast.pickEnemy' : 'Cast.pickOwn')
        : stage === 'other'
          ? t('Cast.pickSecond')
          : stage === 'spin'
            ? t('Cast.pickSpin')
            : ''
  const picked = [at(choice.unit), at(choice.other)]
    .map((u) => u && label(u.at))
    .concat(choice.to !== undefined ? [label(cell(choice.to))] : [])
    .filter(Boolean)
  return (
    <div
      className={
        'absolute top-2 sm:top-4 z-11 max-w-[calc(100%-16px)] ' +
        (match.side === 'orc' ? 'right-2 sm:right-4' : 'left-2 sm:left-4')
      }
    >
      <div className="grid grid-cols-1 gap-2 bg-panel/95 shadow-xl rounded-xl border border-gold/50 p-3 w-[min(256px,85vw)]">
        <div className="row gap-2 font-bold text-gold">
          <Icon size={16} />
          {t(`Cast.${kind}`)}
          <button className="icon ml-auto size-7" onClick={cancel} aria-label={t('UI.close')}>
            <X size={16} />
          </button>
        </div>
        {picked.length > 0 && <p className="text-xs text-muted">{picked.join(' · ')}</p>}
        {stage === 'spin' && (
          <div className="row gap-1">
            {(['left', 'right'] as const).map((s) => (
              <button
                key={s}
                disabled={!spins.includes(s) || pending}
                className="icon border border-edge size-10"
                title={t(`Log.${s}`)}
                aria-label={t(`Log.${s}`)}
                onClick={() =>
                  setChoice((c) => (kind === 'recalibrate' && c.spin ? { ...c, otherSpin: s } : { ...c, spin: s }))
                }
              >
                {s === 'left' ? <RotateCcw size={17} /> : <RotateCw size={17} />}
              </button>
            ))}
          </div>
        )}
        {prompt && <p className="text-xs text-muted">{prompt}</p>}
        {chosen ? (
          <button onClick={() => submit(chosen)} className="control primary px-1" disabled={pending}>
            <Check size={16} />
            {t('Cast.confirm')}
          </button>
        ) : (
          picked.length > 0 && (
            <button onClick={() => setChoice({})} className="control px-1 text-xs" disabled={pending}>
              {t('Cast.restart')}
            </button>
          )
        )}
      </div>
    </div>
  )
}
