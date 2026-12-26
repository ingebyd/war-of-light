import { getLocale } from 'next-intl/server'
import { permanentRedirect } from 'next/navigation'
import { getPathname } from '../../../i18n/navigation'

// The short connection guide grew into the full How to page.
export default async function GuidePage() {
  permanentRedirect(getPathname({ locale: await getLocale(), href: '/how-to' }))
}
