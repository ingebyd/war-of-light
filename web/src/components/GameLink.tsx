'use client'
import { useLocale } from 'next-intl'
import { getPathname } from '../i18n/navigation'
import { useOrigin } from './Origin'

// The landing page is on another domain, so links into the game need the full address.
export function GameLink({
  href,
  ...props
}: { href: Parameters<typeof getPathname>[0]['href'] } & Omit<React.ComponentProps<'a'>, 'href'>) {
  const locale = useLocale()
  return <a href={useOrigin() + getPathname({ locale, href })} {...props} />
}
