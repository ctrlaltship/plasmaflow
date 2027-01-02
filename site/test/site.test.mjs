import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { parse } from 'parse5'
import { output, read, repository } from '../build/io.mjs'
import { languages, translateFrom } from '../build/locales.mjs'
import { translatedHTML } from '../build/messages.mjs'
import { combineTranslations, translationSections } from '../build/translations.mjs'

const origin = 'https://plasmaflow.dev'
const files = new Set(readdirSync(output, { recursive: true }).map(name => name.replaceAll('\\', '/')))
const html = file => parse(readFileSync(join(output, file), 'utf8'))
const text = node => node.value ?? node.childNodes.map(text).join('')

function* elements(node) {
  if (node.tagName) yield node
  for (const child of node.childNodes ?? []) yield* elements(child)
}

function inspect(file) {
  const path = '/' + file.replace(/index\.html$/, '')
  const ids = new Set()
  const headScripts = []
  const meta = {}
  const discovery = []
  const links = []
  const alternatives = {}
  const switches = {}
  let headings = 0
  let locale, canonical, title
  for (const node of elements(html(file))) {
    const attrs = Object.fromEntries(node.attrs.map(attr => [attr.name, attr.value]))
    if (node.tagName === 'html') locale = attrs.lang
    if (node.tagName === 'h1') headings++
    if (node.parentNode.tagName === 'head') {
      if (node.tagName === 'title') title = text(node)
      if (node.tagName === 'script') {
        headScripts.push({ src: attrs.src, async: 'async' in attrs, type: attrs.type, code: text(node) })
      }
      if (node.tagName === 'link') discovery.push(attrs)
      if (node.tagName === 'meta' && attrs.content) {
        const name = attrs.name ?? attrs.property
        assert(!Object.hasOwn(meta, name), `Duplicate ${name} in ${path}`)
        meta[name] = attrs.content
      }
    }
    if (attrs.id) {
      assert(!ids.has(attrs.id), `Duplicate id ${attrs.id} in ${path}`)
      ids.add(attrs.id)
    }
    if (attrs.rel === 'canonical') canonical = attrs.href
    if (attrs.rel === 'alternate' && !attrs.type) alternatives[attrs.hreflang] = attrs.href
    if (attrs['data-lang']) switches[attrs['data-lang']] = new URL(attrs.href, origin + path).href
    for (const key of ['href', 'src']) {
      if (key in attrs) links.push(attrs[key])
    }
    for (const key of ['data-copy', 'aria-controls', 'aria-labelledby', 'aria-describedby']) {
      if (attrs[key]) links.push(...attrs[key].split(' ').map(id => '#' + id))
    }
  }
  assert.equal(headings, 1, path)
  assert.equal(canonical, origin + path, file)
  return [path, { locale, links, ids, alternatives, switches, headScripts, meta, title, discovery }]
}

const pages = new Map([...files].filter(name => name.endsWith('index.html')).map(inspect))

test('every page has the same routes in every language', () => {
  const locales = Object.keys(languages)
  const english = [...pages.keys()].filter(path => pages.get(path).locale === 'en')
  assert(english.includes('/'))
  assert.equal(pages.size, english.length * locales.length)
  for (const path of english) {
    const urls = Object.fromEntries(locales.map(lang => [
      lang, origin + (lang === 'en' ? '' : '/' + lang.toLowerCase()) + path,
    ]))
    for (const [locale, url] of Object.entries(urls)) {
      const current = pages.get(new URL(url).pathname)
      assert.equal(current?.locale, locale, url)
      assert.deepEqual(current.switches, urls, url)
      assert.deepEqual(current.alternatives, { ...urls, 'x-default': urls.en }, url)
    }
  }
})

test('search and sharing metadata describe each localized page once', () => {
  const titles = new Set()
  const summaries = new Set()
  for (const [path, page] of pages) {
    const { locale, title, meta } = page
    assert(title && meta.description, path)
    assert(!titles.has(locale + title), path)
    assert(!summaries.has(locale + meta.description), path)
    titles.add(locale + title)
    summaries.add(locale + meta.description)
    assert.equal(meta['og:url'], origin + path)
    assert.equal(meta['og:locale'].split('_')[0], locale.split('-')[0])
    assert.equal(meta['twitter:card'], 'summary_large_image')
    for (const type of ['og', 'twitter']) {
      assert.equal(meta[type + ':title'], title)
      assert.equal(meta[type + ':description'], meta.description)
      assert.equal(meta[type + ':image'], origin + '/social.png')
    }
  }
})

test('every page links to the tab icons and agent references', () => {
  for (const [path, { discovery, alternatives }] of pages) {
    const linked = new Set(discovery.map(link => new URL(link.href, origin + path).pathname))
    for (const file of ['favicon.ico', 'favicon-96x96.png', 'icon.svg', 'apple-touch-icon.png', 'site.webmanifest', 'llms.txt']) {
      assert(linked.has('/' + file), path + ' → ' + file)
    }
    const logical = new URL(alternatives.en).pathname
    const hasSource = /^\/(docs|examples)\/.+\/$/.test(logical)
    const alternate = discovery.filter(link => link.type === 'text/markdown')
    assert.equal(alternate.length, hasSource ? 1 : 0, path)
    if (hasSource) assert.equal(alternate[0].href, origin + logical + 'index.md')
    if (hasSource) assert.equal(alternate[0].hreflang, 'en')
  }
})

test('structured data identifies the project and the path through the localized site', () => {
  for (const [path, page] of pages) {
    const { locale, headScripts, meta } = page
    const schemas = headScripts.filter(script => script.type === 'application/ld+json')
    assert.equal(schemas.length, 1, path)
    const schema = JSON.parse(schemas[0].code)
    assert.equal(schema.url, origin + path)
    assert.equal(schema.inLanguage, locale)
    assert.equal(schema.description, meta.description)
    const logical = new URL(page.alternatives.en).pathname
    if (logical === '/') {
      assert.equal(schema.about.codeRepository, repository)
      assert.equal(schema.about.programmingLanguage, 'Blood')
      assert.equal(schema.isPartOf['@type'], 'WebSite')
      continue
    }
    const items = schema.breadcrumb.itemListElement
    assert.equal(items[0].item, pages.get('/').alternatives[locale])
    assert.equal(items.at(-1).item, schema.url)
    for (const item of items) assert.equal(pages.get(new URL(item.item).pathname)?.locale, locale)
    if (logical.startsWith('/docs/') && logical !== '/docs/') assert.equal(schema.mainEntity['@type'], 'TechArticle')
  }
})

test('each page loads Plausible asynchronously and initializes it once', () => {
  for (const [path, { headScripts }] of pages) {
    const loaders = headScripts.filter(script => script.src?.startsWith('https://plausible.io/js/'))
    assert.equal(loaders.length, 1, path)
    assert(loaders[0].async, path)
    const inline = headScripts.map(script => script.code).join('\n')
    assert.equal(inline.match(/\bplausible\.init\(\)/g)?.length, 1, path)
  }
})

test('links, local assets, fragments and control targets resolve', () => {
  const missing = new Set()
  for (const [path, page] of pages) {
    for (const link of page.links) {
      const target = new URL(link, origin + path)
      if (target.origin !== origin) continue
      const file = decodeURIComponent(target.pathname)
      const id = decodeURIComponent(target.hash.slice(1))
      const found = file.endsWith('/') ? pages.has(file) : files.has(file.slice(1)) && !file.endsWith('.html')
      if (!found || (id && !pages.get(file)?.ids.has(id))) missing.add(`${path} → ${link}`)
    }
  }
  assert.deepEqual([...missing], [])
})

test('workflow code matches the executable examples in every language', () => {
  for (const locale of Object.keys(languages)) {
    const file = locale === 'en' ? 'index.html' : locale.toLowerCase() + '/index.html'
    const nodes = [...elements(html(file))]
    for (const name of ['onboarding', 'publication', 'mirrors']) {
      const code = nodes.find(node => node.attrs.some(attr => attr.name === 'id' && attr.value === 'workflow-' + name))
      assert(code, name)
      assert.equal(text(code), read(`examples/${name}/workflow.blood`).replaceAll('\r\n', '\n'), file)
    }
  }
})

test('translations preserve inline elements and reject broken placeholders', () => {
  const snippet = '<p>Read <a href="#sdk">the guide</a> for <code>SDK</code>.</p>'
  const result = translatedHTML(snippet, () => '{1} [0]Guía[/0] <b>')
  assert(result.includes('<code>SDK</code> <a href="#sdk">Guía</a> &lt;b&gt;'))
  for (const value of ['{1}', '{1}{1}', '{0}', '[0]text[/1]', '{2}']) {
    assert.throws(() => translatedHTML(snippet, () => value), /placeholder|Unbalanced/)
  }
})

test('the sitemap lists exactly the published canonical routes', () => {
  const robots = readFileSync(join(output, 'robots.txt'), 'utf8')
  assert(robots.includes(`Sitemap: ${origin}/sitemap.xml`))
  const xml = readFileSync(join(output, 'sitemap.xml'), 'utf8')
  const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(match => match[1])
  assert.deepEqual(locations.sort(), [...pages.keys()].map(path => origin + path).sort())
})

test('both deployment modes use the same journal and storage backends', () => {
  for (const locale of Object.keys(languages)) {
    const prefix = locale === 'en' ? '' : locale.toLowerCase() + '/'
    for (const route of ['architecture/', 'docs/architecture/']) {
      const file = prefix + route + 'index.html'
      const nodes = [...elements(html(file))]
      const journals = nodes.filter(node => node.attrs.some(attr =>
        attr.name === 'class' && attr.value.split(' ').includes('database')))
      assert.equal(journals.length, 2, file)
      const [service, embedded] = journals
      const title = node => text([...elements(node)].find(item => item.tagName === 'strong'))
      assert.equal(title(service), title(embedded), file)
      for (const journal of journals) {
        const link = journal.attrs.find(attr => attr.name === 'href').value
        const target = new URL(link, origin + '/' + file)
        assert.equal(target.pathname, '/' + prefix + 'packages/')
        assert.equal(target.hash, '#plasmaflow.store')
        assert.equal(text([...elements(journal)].find(item => item.tagName === 'small')), 'SQLite · PostgreSQL')
      }
    }
  }
})

test('a phrase absent from every catalog still reports a fallback in each language', () => {
  const missing = []
  const spanish = translateFrom({ Copy: 'Copiar', Error: 'Error' }, source => missing.push(['es', source]))
  const french = translateFrom({ Copy: 'Copier' }, source => missing.push(['fr', source]))
  assert.equal(spanish('Copy'), 'Copiar')
  assert.equal(spanish('Error'), 'Error')
  assert.equal(spanish('New guide'), 'New guide')
  assert.equal(spanish('New guide'), 'New guide')
  assert.equal(french('New guide'), 'New guide')
  assert.equal(french('constructor'), 'constructor')
  assert.deepEqual(missing, [['es', 'New guide'], ['fr', 'New guide'], ['fr', 'constructor']])
})

test('a shared phrase cannot be silently overridden by another topic', () => {
  const sections = [
    { file: 'common.json', entries: { Copy: 'Copiar' } },
    { file: 'transport.json', entries: { Copy: 'Copia' } },
  ]
  assert.throws(() => combineTranslations(sections), /Duplicate phrase in transport\.json: Copy/)
})

const catalogs = new Map(Object.keys(languages).filter(locale => locale !== 'en').map(locale => {
  const sections = translationSections(locale)
  return [locale, { sections, entries: combineTranslations(sections) }]
}))

test('translations match by topic and each file stays within 1 MiB', () => {
  const maxBytes = 1024 * 1024
  let expected
  for (const [locale, { sections }] of catalogs) {
    const topics = new Map()
    for (const { name, file, bytes, entries } of sections) {
      assert(bytes <= maxBytes, `Split the oversized topic ${file}`)
      const phrases = new Set(Object.keys(entries))
      assert(phrases.size > 0, `Empty topic in ${file}`)
      topics.set(name, phrases)
    }
    expected ??= topics
    assert.deepEqual(topics, expected, `${locale} has different phrases per topic`)
  }
})

test('catalogs preserve code, link and count markers', () => {
  const markers = value => (value.match(/\{(?:n|\d+)\}|\[\/?\d+\]/g) ?? []).sort()
  for (const [locale, { entries }] of catalogs) {
    for (const [source, translation] of Object.entries(entries)) {
      assert(translation.trim(), `${locale} has no translation for ${source}`)
      assert.deepEqual(markers(translation), markers(source), `${locale} changed markers in ${source}`)
    }
  }
})

test('localized package totals follow the actual catalog without client scripts', () => {
  for (const locale of Object.keys(languages)) {
    const prefix = locale === 'en' ? '' : locale.toLowerCase() + '/'
    const labels = locale === 'en' ? {} : catalogs.get(locale).entries
    const page = [...elements(html(prefix + 'packages/index.html'))]
    const total = page.filter(node => node.tagName === 'details' &&
      node.attrs.some(attr => attr.name === 'class' && attr.value === 'package')).length
    assert(total > 0)
    const expected = key => (labels[key] ?? key).replace('{n}', String(total))
    const home = [...elements(html(prefix + 'index.html'))]
    const browse = home.find(node => node.tagName === 'a' && node.attrs.some(attr => attr.name === 'data-count'))
    assert.equal(text(browse).trim(), expected('Browse all {n} packages'), locale)
    assert.equal(text(page.find(node => node.tagName === 'output')), expected('{n} packages'), locale)
  }
})

test('translated counts use a stable phrase and leave literal numbers alone', () => {
  const keys = []
  const translate = key => { keys.push(key); return key.replace('{n} packages', 'Pakete ({n})') }
  for (const count of [2, 102]) {
    const template = `<output data-count="${count}">{n} packages</output><p>Blood 0.0.30</p>`
    const rendered = translatedHTML(template, translate)
    assert(rendered.includes(`>Pakete (${count})</output>`))
    assert(rendered.includes('<p>Blood 0.0.30</p>'))
  }
  assert.deepEqual(keys, ['{n} packages', 'Blood 0.0.30', '{n} packages', 'Blood 0.0.30'])
  assert.throws(() => translatedHTML('<output data-count="-1">{n} packages</output>', translate), /Invalid count/)
  assert.throws(() => translatedHTML('<output data-count="12">{n} packages</output>', () => 'Pakete'), /Missing count/)
})
