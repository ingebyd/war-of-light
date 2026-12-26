import Image from 'next/image'
import { getTranslations } from 'next-intl/server'
import { PageHeader } from '../../../components/Battles'
import { Manual } from '../../../components/Manual'
import { pageMeta } from '../../../server/meta'
import '@fontsource/cormorant-sc/cyrillic-700.css'
import styles from './how-to.module.css'

export async function generateMetadata() {
  const t = await getTranslations('Manual')
  return pageMeta({ path: '/how-to', title: t('title'), description: t('description') })
}

export default async function HowToPage() {
  const t = await getTranslations('Manual')
  return (
    <>
      <PageHeader />
      <main className={styles.page}>
        <div className={styles.banner}>
          <Image src="/landing/pass.webp" alt="" fill unoptimized preload className="object-cover" />
          <div className="relative text-center">
            <div className={styles.brand}>War of Light</div>
            <h1>{t('title')}</h1>
          </div>
        </div>
        <Manual />
      </main>
    </>
  )
}
