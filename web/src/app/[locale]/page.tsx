import { existsSync } from 'node:fs'
import { randomInt } from 'node:crypto'
import { getLocale, getTranslations } from 'next-intl/server'
import { Landing } from '../../components/Landing'
import { Site } from '../../components/Site'
import { gameSchema, pageMeta } from '../../server/meta'
import { redirect } from '../../i18n/navigation'

interface Props {
  searchParams: Promise<{
    room?: string
    join?: string
    watch?: string
    create?: string
    warrior?: string
    demo?: string
    focus?: string
    source?: string
    tab?: string
  }>
}
function onLanding({ room, demo, create, tab, warrior }: Awaited<Props['searchParams']>) {
  return !room && demo !== '1' && create !== '1' && !tab && !warrior
}

export async function generateMetadata({ searchParams }: Props) {
  const landing = onLanding(await searchParams)
  const t = await getTranslations('Landing')
  return pageMeta({
    path: '',
    title: t(landing ? 'metaTitle' : 'battleTitle'),
    description: t('description'),
    landing,
    hidden: !landing,
  })
}

export default async function Home({ searchParams }: Props) {
  const params = await searchParams
  if (onLanding(params)) {
    const t = await getTranslations('Landing')
    const schema = gameSchema(await getLocale(), t('description'))
    return (
      <>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(schema) }} />
        <Landing />
      </>
    )
  }
  const { room, join, watch, create, warrior, demo, focus, source } = params
  if (!room && demo !== '1')
    redirect({
      href: {
        pathname: '/arena',
        query: {
          ...(create === '1' ? { create } : {}),
          ...(typeof warrior === 'string' ? { warrior } : {}),
        },
      },
      locale: await getLocale(),
    })
  const target = ['seed', 'crown', 'dew', 'twin', 'ridge', 'elves', 'static', 'grove'].includes(focus ?? '')
    ? 'equinox'
    : focus || source
  // Old preview links still work without the local prototype.
  const variant = target === 'bloom' && !existsSync('public/art/sun-bloom.glb') ? 'equinox' : target
  return (
    <Site
      coin={!room && focus === 'coin' ? { side: randomInt(2) ? 'human' : 'orc', startedAt: Date.now() } : undefined}
      id={typeof room === 'string' ? room : ''}
      seat={join === 'orc' || join === 'human' ? join : undefined}
      spectator={watch === '1'}
      grove={variant === 'equinox' || variant === 'bloom' ? variant : undefined}
    />
  )
}
