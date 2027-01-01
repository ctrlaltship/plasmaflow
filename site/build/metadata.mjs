import { bloodVersion, escape, repository } from './io.mjs'
import { languages } from './locales.mjs'
import { markdownPath } from './markdown.mjs'
import { address, domain } from './paths.mjs'

const brand = 'Plasmaflow'
const preview = domain + 'social.png'
const locales = Object.keys(languages)
const regions = {
  en: 'en_US', de: 'de_DE', es: 'es_ES', fr: 'fr_FR',
  'pt-BR': 'pt_BR', ja: 'ja_JP', ko: 'ko_KR', 'zh-CN': 'zh_CN',
}
const website = { '@id': domain + '#website' }
const software = { '@id': domain + '#software' }

function alternates(file) {
  const links = locales.map(lang =>
    `<link rel="alternate" hreflang="${lang}" href="${address(file, lang)}">`)
  links.push(`<link rel="alternate" hreflang="x-default" href="${address(file, 'en')}">`)
  const source = markdownPath(file)
  if (source) links.push(`<link rel="alternate" type="text/markdown" hreflang="en" href="${domain}${source}">`)
  links.push(`<link rel="describedby" type="text/plain" href="${domain}llms.txt">`)
  return links
}

function social({ title, description, locale, url, guide }) {
  const properties = {
    'og:site_name': brand,
    'og:type': guide ? 'article' : 'website',
    'og:locale': regions[locale],
    'og:url': url,
    'og:title': title,
    'og:description': description,
    'og:image': preview,
    'og:image:type': 'image/png',
    'og:image:width': '1200',
    'og:image:height': '630',
    'og:image:alt': brand,
    'twitter:card': 'summary_large_image',
    'twitter:title': title,
    'twitter:description': description,
    'twitter:image': preview,
    'twitter:image:alt': brand,
  }
  return Object.entries(properties).map(([name, value]) => {
    const attribute = name.startsWith('og:') ? 'property' : 'name'
    return `<meta ${attribute}="${name}" content="${escape(value)}">`
  })
}

function breadcrumbs({ file, locale, name, url }, translate) {
  const trail = [[brand, address('index.html', locale)]]
  for (const [section, label] of [['docs', 'Docs'], ['examples', 'Workflow examples']]) {
    const start = section + '/index.html'
    if (file.startsWith(section + '/') && file !== start) trail.push([translate(label), address(start, locale)])
  }
  trail.push([name, url])
  return {
    '@type': 'BreadcrumbList',
    itemListElement: trail.map(([name, item], index) => ({
      '@type': 'ListItem', position: index + 1, name, item,
    })),
  }
}

function structuredData(page, translate) {
  const { home, name, url, description, locale, guide } = page
  const site = home ? { ...website, '@type': 'WebSite', name: brand, url: domain, inLanguage: locales } : website
  const project = home ? {
    ...software, '@type': 'SoftwareSourceCode', name: brand, url: domain,
    description, codeRepository: repository, programmingLanguage: 'Blood',
    runtimePlatform: `Blood ${bloodVersion}`, license: domain + 'license/', image: domain + 'icon-512.png',
  } : software
  const data = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': url + '#page',
    url, name, description, inLanguage: locale, image: preview, isPartOf: site, about: project,
  }
  if (!home) data.breadcrumb = breadcrumbs(page, translate)
  if (guide) {
    data.mainEntity = {
      '@type': 'TechArticle', headline: name, description, inLanguage: locale, image: preview,
      about: software, mainEntityOfPage: { '@id': data['@id'] },
    }
  }
  const json = JSON.stringify(data).replaceAll('<', '\\u003c')
  return `<script type="application/ld+json">${json}</script>`
}

export function metadata(file, locale, translate, source) {
  const home = file === 'index.html'
  const name = translate(source.title)
  const page = {
    file, home, name, locale, url: address(file, locale),
    guide: file.startsWith('docs/') && file !== 'docs/index.html',
    title: home ? name : `${name} · ${brand}`,
    description: translate(source.description),
  }
  return [
    `<title>${escape(page.title)}</title>`,
    `<meta name="description" content="${escape(page.description)}">`,
    '<meta name="robots" content="index, follow, max-image-preview:large">',
    `<link rel="canonical" href="${page.url}">`,
    ...alternates(file),
    ...social(page),
    structuredData(page, translate),
  ].join('\n  ')
}
