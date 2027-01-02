import { readdirSync } from 'node:fs'
import { relative } from 'node:path/posix'
import { emit, escape, output } from './io.mjs'
import { languages, interfaceMessages, translateFrom } from './locales.mjs'
import { translatedHTML } from './messages.mjs'
import { metadata } from './metadata.mjs'
import { domain, route } from './paths.mjs'
import { picker } from './picker.mjs'
import { combineTranslations, translationSections } from './translations.mjs'

const globe = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
  <circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c-5.3 5.3-5.3 13.7 0 19m0-19c5.3 5.3 5.3 13.7 0 19"/>
</svg>`

function localLink(file, locale, value) {
  if (value.startsWith('#') || /^[a-z][\w+-]*:/i.test(value)) return value
  const destination = new URL(value, domain + file)
  const logical = destination.pathname.slice(1)
  const page = logical.endsWith('.html')
  const target = page ? route(logical, locale) : logical
  const base = relative(route(file, locale), target) || '.'
  return base + (page ? '/' : '') + destination.search + destination.hash
}

function languageMenu(file, current, translate) {
  const label = translate('Language')
  const options = Object.entries(languages)
  const menu = picker('languages', label, options, { selected: current, symbol: globe })
  const destinations = options.map(([locale, name]) => {
    const link = relative(route(file, current), route(file, locale)) || '.'
    return `<a lang="${locale}" hreflang="${locale}" data-lang="${locale}" href="${link}/">${escape(name)}</a>`
  })
  return menu + `<details class="other-languages">
    <summary>${escape(label)}</summary>${destinations.join('')}
  </details>`
}

function vocabulary(translate) {
  const values = Object.entries(interfaceMessages).map(([key, text]) => `data-${key}="${escape(translate(text))}"`)
  return `<template id="words" ${values.join(' ')}></template>`
}

function translator(locale) {
  if (locale === 'en') return source => source
  const entries = combineTranslations(translationSections(locale))
  return translateFrom(entries, source => {
    console.warn(`Missing ${locale} translation for ${JSON.stringify(source)}`)
  })
}

const translateByLocale = new Map(Object.keys(languages).map(locale => [locale, translator(locale)]))

export function publish(file, template, source) {
  for (const [locale, translate] of translateByLocale) {
    const document = translatedHTML(template, translate, {
      locale,
      link: href => localLink(file, locale, href),
    })
    const html = document.replace('<!-- languages -->', () => languageMenu(file, locale, translate))
      .replace('<!-- metadata -->', () => metadata(file, locale, translate, source))
      .replace('<!-- vocabulary -->', () => vocabulary(translate))
    emit(route(file, locale) + 'index.html', html)
  }
}

export function sitemap() {
  const urls = readdirSync(output, { recursive: true })
    .map(name => name.replaceAll('\\', '/'))
    .filter(name => /(^|\/)index\.html$/.test(name))
    .sort()
    .map(name => `  <url><loc>${escape(domain + name.replace(/index\.html$/, ''))}</loc></url>`)
  emit('sitemap.xml', [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls,
    '</urlset>',
    '',
  ].join('\n'))
  emit('robots.txt', `User-agent: *\nAllow: /\nSitemap: ${domain}sitemap.xml\n`)
}
