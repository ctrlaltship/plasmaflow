import { files, read } from './io.mjs'

export function translationSections(locale) {
  const folder = `site/locales/${locale}`
  const topics = files(folder).filter(name => name.endsWith('.json'))
  if (!topics.length) throw new Error(`No translation sections in ${folder}`)
  return topics.map(name => {
    const file = `${folder}/${name}`
    const text = read(file)
    return { name, file, bytes: Buffer.byteLength(text), entries: JSON.parse(text) }
  })
}

export function combineTranslations(sections) {
  const translations = Object.create(null)
  for (const { file, entries } of sections) {
    for (const [phrase, translation] of Object.entries(entries)) {
      if (Object.hasOwn(translations, phrase)) {
        throw new Error(`Duplicate phrase in ${file}: ${phrase}`)
      }
      translations[phrase] = translation
    }
  }
  return translations
}
