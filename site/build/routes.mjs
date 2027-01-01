import { readdirSync } from 'node:fs'
import { relative } from 'node:path/posix'
import { emit, escape, output, read } from './io.mjs'
import { languages, interfaceMessages } from './locales.mjs'
import { translatedHTML } from './messages.mjs'
import { picker } from './picker.mjs'

const domain = 'https://plasmaflow.dev/'
const locales = Object.keys(languages)
const globe = `<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
  <circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c-5.3 5.3-5.3 13.7 0 19m0-19c5.3 5.3 5.3 13.7 0 19"/>
</svg>`

export function route(file, locale) {
  const language = locale === 'en' ? '' : locale.toLowerCase() + '/'
  const path = file.replace(/(^|\/)index\.html$/, '$1').replace(/\.html$/, '/')
  return language + path
}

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

function metadata(file, locale) {
  const current = domain + route(file, locale)
  const links = [...locales, 'x-default'].map(code => {
    const path = route(file, code === 'x-default' ? 'en' : code)
    return `<link rel="alternate" hreflang="${code}" href="${domain}${path}">`
  })
  return `<link rel="canonical" href="${current}">\n  ${links.join('\n  ')}`
}

function vocabulary(translate) {
  const values = Object.entries(interfaceMessages).map(([key, text]) => `data-${key}="${escape(translate(text))}"`)
  return `<template id="words" ${values.join(' ')}></template>`
}

function translator(locale) {
  const entries = locale === 'en' ? {} : JSON.parse(read(`site/locales/${locale}.json`))
  return key => Object.hasOwn(entries, key) ? entries[key] : key
}

const translateByLocale = new Map(locales.map(locale => [locale, translator(locale)]))

export function publish(file, template) {
  for (const [locale, translate] of translateByLocale) {
    const document = translatedHTML(template, translate, {
      locale,
      link: href => localLink(file, locale, href),
    })
    const html = document.replace('<!-- languages -->', () => languageMenu(file, locale, translate))
      .replace('<!-- routes -->', () => metadata(file, locale))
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
