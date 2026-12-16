const lang = document.documentElement.lang
export const locale = lang === 'fr' || lang === 'es' ? lang : 'en'
export const intlLocale = { en: 'en-CA', fr: 'fr-CA', es: 'es-MX' }[locale]
const tenths = new Intl.NumberFormat(intlLocale, { minimumFractionDigits: 1, maximumFractionDigits: 1 })
export const tenth = (n) => tenths.format(n)
const messages = JSON.parse(document.getElementById('live-engine').textContent)
const plurals = new Intl.PluralRules(intlLocale)

export function t(key, vars) {
  const one = vars?.count != null && messages[key + 'One']
  const text = one && plurals.select(Number(String(vars.count).replace(',', '.'))) === 'one' ? one : messages[key]
  return vars ? text.replace(/\{(\w+)\}/g, (match, name) => vars[name] ?? match) : text
}

export const href = (path) => locale === 'en' ? path : `/${locale}${path.replace(/^\/(?=[?#]|$)/, '')}`
