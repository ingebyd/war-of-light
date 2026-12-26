import Image from 'next/image'
import { ArrowRight, ArrowUp } from 'lucide-react'
import { getLocale, getTranslations } from 'next-intl/server'
import { PageHeader } from '../../../components/Battles'
import { Link } from '../../../i18n/navigation'
import { experience, gameExperience, winExperience } from '../../../ranks'
import { pageMeta } from '../../../server/meta'
import { AbilityShowcase, Beastfolk, Contents, CopyButton, Gallery, Insignia } from './examples'
import '@fontsource/cormorant-sc/cyrillic-700.css'
import styles from './updates.module.css'

export async function generateMetadata() {
  const t = await getTranslations('Changelog')
  return pageMeta({ path: '/changelog', title: t('title'), description: t('description') })
}

export default async function ChangelogPage() {
  const locale = await getLocale()
  const t = await getTranslations('Changelog')
  const nav = await getTranslations('Nav')
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' })
  const day = (iso: string) => (
    <time className={styles.day} dateTime={iso}>
      {date.format(new Date(iso))}
    </time>
  )
  return (
    <>
      <PageHeader />
      <main className={styles.page}>
        <div className={styles.banner}>
          <Image src="/landing/clash.webp" alt="" fill unoptimized preload className="object-cover" />
          <div className="relative text-center">
            <div className={styles.brand}>War of Light</div>
            <h1>{t('title')}</h1>
          </div>
        </div>
        <div className={styles.layout}>
          <Contents
            latestDate={date.format(new Date('2026-12-19'))}
            olderDates={[date.format(new Date('2026-12-18')), date.format(new Date('2026-12-17'))]}
          />
          <div className="min-w-0">
            <article id="abilities">
              {day('2026-12-19')}
              <section>
                <div className={styles.pack + ' ' + styles.spell}>
                  <div className="cap text-gold">{t('abilitiesKind')}</div>
                  <h3>{t('abilitiesTitle')}</h3>
                  <p>{t('abilitiesIntro')}</p>
                </div>
                <AbilityShowcase />
                <p>{t('abilitiesCharge')}</p>
              </section>
            </article>

            <article id="models">
              {day('2026-12-18')}
              <div className={styles.dateline}>
                <span>{t('major')}</span>
              </div>
              <h2>{t('headline')}</h2>
              <p>{t('intro')}</p>
              <Gallery />

              <section id="beast">
                <div className={styles.pack}>
                  <div className="cap text-gold">{t('preview')}</div>
                  <h3>{t('beastTitle')}</h3>
                  <p>{t('beastIntro')}</p>
                </div>
                <Beastfolk />
              </section>

              <section id="ranks">
                <h3>{t('ranks')}</h3>
                <p>{t('rankIntro')}</p>
                <dl className={styles.scores}>
                  {(
                    [
                      ['win', winExperience],
                      ['draw', gameExperience],
                      ['practice', 0],
                    ] as const
                  ).map(([key, score]) => (
                    <div key={key}>
                      <dt>{t(key)}</dt>
                      <dd>
                        {score > 0 && '+'}
                        {score}
                      </dd>
                    </div>
                  ))}
                </dl>
                <p>{t('rankExample', { number: experience(4, 3) })}</p>
                <Insignia />
              </section>

              <section id="orders">
                <h3>{t('ordersTitle')}</h3>
                <p>{t('ordersIntro')}</p>
                {(
                  [
                    ['defend', 'human'],
                    ['attack', 'orc'],
                  ] as const
                ).map(([key, race]) => (
                  <div className={styles.order} key={key}>
                    <Image unoptimized src={'/heroes/' + race + '-0.webp'} width={96} height={96} alt="" />
                    <div>
                      <div className="row flex-wrap justify-between gap-x-2">
                        <h4 className="font-bold text-ink">{t(key)}</h4>
                        <CopyButton value={t(`${key}Example`)} />
                      </div>
                      <blockquote>{t(`${key}Example`)}</blockquote>
                    </div>
                  </div>
                ))}
                <p>{t('where')}</p>
                <Link href="/profile" className="row gap-2 w-fit text-human font-bold hover:underline">
                  {nav('profile')} <ArrowRight size={17} />
                </Link>
              </section>

              <section id="fixes">
                <h3>{t('fixes')}</h3>
                <ul className="list-disc pl-5 space-y-3 marker:text-gold">
                  {(['toss', 'drawOffer', 'memory'] as const).map((key) => (
                    <li key={key}>{t(key)}</li>
                  ))}
                </ul>
              </section>
            </article>

            <article id="undead">
              {day('2026-12-17')}
              <div className={styles.older}>
                <div className={styles.dateline}>
                  <span>{t('army')}</span>
                </div>
                <h2>{t('undead')}</h2>
                <p>{t('veil')}</p>
                <p>{t('portals')}</p>
              </div>
            </article>
            <a href="#" className="row gap-2 mt-8 w-fit text-muted hover:text-ink">
              <ArrowUp size={16} /> {t('top')}
            </a>
          </div>
        </div>
      </main>
    </>
  )
}
