export const domain = 'https://plasmaflow.dev/'

export function route(file, locale) {
  const language = locale === 'en' ? '' : locale.toLowerCase() + '/'
  const path = file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '/')
  return language + path
}

export function address(file, locale) {
  return domain + route(file, locale)
}
