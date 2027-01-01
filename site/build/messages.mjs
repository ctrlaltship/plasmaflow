import { parse, serialize } from 'parse5'

const standalone = /^[\d\s.,+%#•·/–↑↓→×≤<>=:()[\]―−—-]*$/
const literals = /^(?:(?:[\w-]+\/)*[\w-]+\.(?:blood|json)|plasmaflow(?:\.\w+)*|Shell|PostgreSQL|SQLite|SQL|GitHub|Blood|Plasmaflow|SDK|TLS|JSON|CLI|HTTP|CPU|stdin|stdout|MIT)$/i
const inline = new Set(['a', 'strong', 'em', 'small'])
const hidden = new Set(['svg', 'br', 'wbr', 'code'])
const attribute = (node, field) => node.attrs?.find(attr => attr.name === field)?.value
const isToken = node => hidden.has(node.tagName) || attribute(node, 'class') === 'permalink'
const text = node => node.nodeName === '#text'
const normalize = str => str.trim().replace(/\s+/g, ' ')

function translateText(source, translate, count) {
  const clean = normalize(source)
  if (!clean || standalone.test(clean) || literals.test(clean)) return source
  const label = count === undefined ? translate(clean) : countedLabel(clean, count, translate)
  return source.replace(source.trim(), () => label)
}

// A statically rendered page can be translated again without making its
// current package total part of the catalog key.
function countedLabel(label, count, translate) {
  if (!/^\d+$/.test(count)) throw new Error(`Invalid count for ${label}`)
  const key = label.includes('{n}') ? label : label.replace(count, '{n}')
  const translated = translate(key)
  if (!translated.includes('{n}')) throw new Error(`Missing count in ${translated}`)
  return translated.replace('{n}', count)
}

function translatableInline(node) {
  return text(node) || isToken(node) || (inline.has(node.tagName) && node.childNodes.every(translatableInline))
}

// Keep the original markup and attributes. A catalog can rearrange inline
// elements or code, but cannot supply HTML, scripts or link destinations.
function phrase(parent, translate, options) {
  const tags = []
  function collect(node) {
    if (text(node)) return node.value
    attributes(node, translate, options)
    const id = tags.push(node) - 1
    if (isToken(node)) return `{${id}}`
    return `[${id}]${node.childNodes.map(collect).join('')}[/${id}]`
  }
  const key = normalize(parent.childNodes.map(collect).join(''))
  if (!/[A-Za-z]/.test(key)) return
  const translation = translate(key)
  if (key === translation) return
  const stack = [parent]
  const seen = new Set()
  parent.childNodes = []
  for (const token of translation.split(/(\{\d+\}|\[\/?\d+\])/)) {
    if (!token) continue
    const current = stack.at(-1)
    if (!/^(\{\d+\}|\[\/?\d+\])$/.test(token)) {
      current.childNodes.push({ nodeName: '#text', value: token, parentNode: current })
      continue
    }
    const original = tags[Number(token.match(/\d+/)[0])]
    if (!original) throw new Error(`Unknown placeholder in ${translation}`)
    if (token.startsWith('[/')) {
      if (current !== original) throw new Error(`Unbalanced translation ${translation}`)
      stack.pop()
      continue
    }
    if (seen.has(original) || isToken(original) !== token.startsWith('{')) {
      throw new Error(`Invalid placeholder in ${translation}`)
    }
    current.childNodes.push(original)
    original.parentNode = current
    seen.add(original)
    if (!isToken(original)) {
      original.childNodes = []
      stack.push(original)
    }
  }
  if (stack.length !== 1 || seen.size !== tags.length) throw new Error(`Missing placeholder in ${translation}`)
}

function replay(node, translate) {
  const content = node.childNodes[0]
  const data = JSON.parse(content.value)
  for (const trace of data.traces) {
    for (const frame of trace) {
      frame.message = translate(frame.message)
      for (const event of Object.values(frame.history)) event.text = translateText(event.text, translate)
    }
  }
  content.value = JSON.stringify(data).replaceAll('<', '\\u003c')
}

function attributes(node, translate, { locale, link }) {
  for (const attr of node.attrs || []) {
    if (node.tagName === 'html' && attr.name === 'lang') attr.value = locale
    if (attr.name === 'href' || attr.name === 'src') attr.value = link(attr.value)
    if (attr.name === 'data-expand' || attr.name === 'data-collapse') attr.value = translate(attr.value)
    if (['aria-label', 'title', 'placeholder', 'alt'].includes(attr.name)) {
      if (attr.value.startsWith('Link to ')) attr.value = translate('Link to section')
      else if (attr.value.startsWith('Copy ')) {
        const subject = translateText(attr.value.slice(5), translate)
        attr.value = ['ko', 'ja'].includes(locale) ? subject + ' ' + translate('Copy') : translate('Copy') + ' ' + subject
      }
      else if (attribute(node, 'class') === 'table-scroll') attr.value = translate('Reference table')
      else attr.value = translateText(attr.value, translate)
    }
    if (attr.name === 'content' && attribute(node, 'name') === 'description') attr.value = translate(attr.value)
  }
}

function inspect(node, translate, options) {
  if (text(node)) {
    node.value = translateText(node.value, translate, attribute(node.parentNode, 'data-count'))
    return
  }
  attributes(node, translate, options)
  if (node.tagName === 'script') {
    if (attribute(node, 'type') === 'application/json' && !attribute(node, 'id')) replay(node, translate)
    return
  }
  if (node.tagName === 'svg' || attribute(node, 'translate') === 'no') return
  if (!node.childNodes?.length || node.tagName === 'code' || node.tagName === 'pre') return
  if (node.tagName === 'title') {
    const title = node.childNodes[0]
    title.value = title.value.replace(/^(.+) · Plasmaflow$/, (_, label) => translate(label) + ' · Plasmaflow')
    if (!title.value.endsWith(' · Plasmaflow')) title.value = translate(title.value)
    return
  }
  const sentence = node.childNodes.some(child => text(child) && /[A-Za-z]/.test(child.value))
  const mixed = node.childNodes.some(child => (inline.has(child.tagName) && !isToken(child)) || child.tagName === 'code')
  if (sentence && mixed && node.childNodes.every(translatableInline)) {
    phrase(node, translate, options)
    return
  }
  for (const child of node.childNodes) inspect(child, translate, options)
}

export function translatedHTML(html, translate, options = { locale: 'en', link: value => value }) {
  const document = parse(html)
  inspect(document, translate, options)
  return serialize(document)
}
