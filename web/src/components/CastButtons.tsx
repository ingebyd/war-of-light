import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { armyTypes, type ArmyRace } from '../../../src/armyRaces'
import { portraitUrl } from '../warriors'

const colors = {
  human: '#81d7ff',
  orc: '#ffac61',
  elf: '#ffda73',
  undead: '#d5a2ff',
  beast: '#ff7889',
}

export function CastButtons({ selected, disabled, play }: {
  selected?: ArmyRace
  disabled: boolean
  play: (request: { race: ArmyRace }) => void
}) {
  const t = useTranslations()
  useEffect(() => {
    if (disabled) return
    function key(e: KeyboardEvent) {
      if (e.repeat || e.altKey || e.metaKey || e.ctrlKey || e.shiftKey || document.querySelector('dialog[open]')) return
      if (e.target instanceof HTMLElement && e.target.closest('input,textarea,select,[contenteditable]')) return
      const race = armyTypes[Number(e.key) - 1]
      if (race) play({ race })
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [disabled, play])

  return (
    <div className="grid grid-cols-5 gap-1 sm:gap-2 shrink-0 p-1.5 sm:p-2 bg-[#101821] border-b border-edge">
      {armyTypes.map((race, i) => {
        const name = t(`Abilities.${race}Name`)
        const label = t(`Arena.${race}`)
        return (
          <button
            key={race}
            type="button"
            title={label + ' · ' + name + ' (' + (i + 1) + ')'}
            aria-label={label + ' · ' + name}
            aria-pressed={selected === race}
            aria-keyshortcuts={String(i + 1)}
            disabled={disabled}
            onClick={() => play({ race })}
            style={{ color: colors[race] }}
            className="flex flex-col min-[760px]:flex-row items-center justify-center min-[950px]:justify-start rounded-lg gap-1 min-[760px]:gap-2 p-1 min-[950px]:px-2 border border-edge bg-white/3 hover:bg-white/8 hover:border-current aria-pressed:border-current aria-pressed:bg-current/10 focus-visible:outline-current disabled:opacity-50"
          >
            <img
              src={portraitUrl({ race, portrait: 0 })}
              alt=""
              className="size-8 min-[760px]:size-10 rounded-md border border-current/60"
            />
            <span className="min-w-0 min-[760px]:text-left">
              <span className="block text-[10px] min-[390px]:text-[11px] sm:text-xs font-bold tracking-wide">{label}</span>
              <span className="hidden min-[950px]:block font-bold text-[13px] text-ink">{name}</span>
            </span>
            <kbd className="hidden min-[1160px]:block ml-auto text-xs font-bold border border-current/35 rounded px-1.5 py-0.5">{i+1}</kbd>
          </button>
        )
      })}
    </div>
  )
}
