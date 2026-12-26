import { getRequestConfig } from 'next-intl/server'
import { supportedLocale } from './routing'

export default getRequestConfig(async ({ requestLocale }) => {
  const locale = supportedLocale(await requestLocale)
  const messages = (await import(`../../messages/${locale}.json`)).default
  return { locale, messages }
})
