import { useTranslations } from 'next-intl'
import { Check } from 'lucide-react'
import { playableRaces, portraitUrl, type Hero } from '../warriors'

// Race cards and the four portraits of the chosen race. A warrior gets its hero once, when it is created.
export function HeroPicker({ value, onChange }: { value: Hero; onChange: (hero: Hero) => void }) {
  const t = useTranslations()
  return (
    <div className="grid gap-4">
      <div className="grid gap-2" role="radiogroup" aria-label={t('Profile.race')}>
        <b>{t('Profile.race')}</b>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-2 sm:gap-3">
          {playableRaces.map((race) => {
            const chosen = value.race === race
            return (
              <button
                key={race}
                type="button"
                role="radio"
                aria-checked={chosen}
                onClick={() => !chosen && onChange({ race, portrait: 0 })}
                className="group relative aspect-[3/4] rounded-lg overflow-hidden ring-1 ring-edge hover:ring-human aria-checked:ring-2 aria-checked:ring-gold"
              >
                <img
                  src={portraitUrl({ race, portrait: 0 })}
                  alt=""
                  className="size-full object-cover grayscale-[0.55] brightness-75 transition group-hover:grayscale-0 group-hover:brightness-100 group-aria-checked:grayscale-0 group-aria-checked:brightness-100"
                />
                <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/60 to-transparent pt-8 pb-2 px-2 text-left text-sm font-bold">
                  {t(`Arena.${race}`)}
                </span>
                {chosen && (
                  <span className="absolute top-1.5 right-1.5 size-5 grid place-items-center bg-gold text-black rounded-full">
                    <Check size={14} strokeWidth={3} />
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
      <div className="grid gap-2" role="radiogroup" aria-label={t('Profile.portrait')}>
        <b>{t('Profile.portrait')}</b>
        <div className="grid grid-cols-4 gap-2 sm:gap-3">
          {[0, 1, 2, 3].map((portrait) => {
            const chosen = value.portrait === portrait
            return (
              <button
                key={portrait}
                type="button"
                role="radio"
                aria-checked={chosen}
                aria-label={t('Profile.portrait') + ' ' + (portrait + 1)}
                onClick={() => onChange({ race: value.race, portrait })}
                className="relative aspect-square rounded-lg overflow-hidden ring-1 ring-edge hover:ring-human aria-checked:ring-2 aria-checked:ring-gold"
              >
                <img src={portraitUrl({ race: value.race, portrait })} alt="" className="size-full object-cover" />
                {chosen && (
                  <span className="absolute bottom-1 right-1 size-5 grid place-items-center bg-gold text-black rounded-full">
                    <Check size={14} strokeWidth={3} />
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>
      <p className="text-gold text-xs">{t('Profile.heroFinal')}</p>
    </div>
  )
}
