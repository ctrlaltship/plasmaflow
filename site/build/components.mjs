import { escape, icon } from './io.mjs'

export function link(label, target, { count } = {}) {
  const quantity = count === undefined ? '' : ` data-count="${escape(String(count))}"`
  return `<a class="more" href="${target}"${quantity}>${escape(label)} ${icon('right')}</a>`
}

export function lead(section, title, description) {
  return `<header class="page-lead">
    <p class="eyebrow">${escape(section)}</p>
    <h1>${title}</h1>
    <p class="standfirst">${escape(description)}</p>
  </header>`
}

export function paint(source) {
  const pattern = /\/\/.*|"(?:\\.|[^"\\])*"|\b(?:pub|priv|enum|test|struct|match|let|if|else|fn|mut|needs|fails|move|fail|return|try|namespace|for|in|provide|catch)\b|\b[A-Za-z_]\w*(?=\s*(?:\(|<))|\b(?:[A-Z]\w*|str|bool|u64|u32)\b|\b\d+\b/g
  let cursor = 0
  let html = ''
  for (const token of source.matchAll(pattern)) {
    const [value] = token
    const end = token.index + value.length
    const kind = value.startsWith('//') ? 'comment'
      : value.startsWith('"') ? 'literal'
      : /^\d/.test(value) ? 'value'
      : /^[A-Z]|^(str|bool|u64|u32)$/.test(value) ? 'type'
      : /^(?:\s*)(?:\(|<)/.test(source.slice(end)) ? 'call'
      : 'keyword'
    html += escape(source.slice(cursor, token.index)) + `<span class="${kind}">${escape(value)}</span>`
    cursor = end
  }
  return html + escape(source.slice(cursor))
}

export function codeBlock(id, title, source, language = 'blood') {
  const code = language === 'blood' ? paint(source) : escape(source)
  return `<div class="snippet">
    <div class="toolbar">
      <span>${icon('file', 17)} ${escape(title)}</span>
      <button class="icon-button" type="button" aria-label="Copy ${escape(title)}" title="Copy" data-copy="${id}" hidden>${icon('copy')}</button>
    </div>
    <pre tabindex="0" aria-label="${escape(title)}"><code id="${id}">${code}</code></pre>
  </div>`
}

export function sections(items, title = 'On this page') {
  return `<nav class="section-links" aria-label="${title}">${items.map(([id, name]) =>
    `<a href="#${id}">${escape(name)}</a>`
  ).join('')}</nav>`
}

export function next([...items]) {
  return `<section class="next-pages" aria-label="Explore further">${items.map(([target, title, text]) =>
    `<a href="${target}"><h2>${escape(title)} ${icon('right', 21)}</h2><p>${escape(text)}</p></a>`
  ).join('')}</section>`
}
