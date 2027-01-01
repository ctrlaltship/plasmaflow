import { escape } from './io.mjs'

// A paragraph break can only occur inside plain Markdown text. Links, code
// and emphasis stay intact even when they contain punctuation.
export function paragraphs(tokens) {
  const groups = [[]]
  let length = 0
  for (const token of tokens) {
    if (token.type !== 'text' || token.tokens) {
      groups.at(-1).push(token)
      length += token.raw.length
      continue
    }
    const parts = token.raw.split(/(?<=[.!?]) (?=[A-Z0-9])/)
    for (const [index, raw] of parts.entries()) {
      if (index && length > 155) {
        groups.push([])
        length = 0
      }
      const text = index && length ? ' ' + raw : raw
      groups.at(-1).push({ ...token, raw: text, text })
      length += text.length
    }
  }
  return groups
}

function divide(tokens, depth) {
  const groups = [{ tokens: [] }]
  for (const token of tokens) {
    if (token.type === 'heading' && token.depth === depth) groups.push({ heading: token, tokens: [] })
    else groups.at(-1).tokens.push(token)
  }
  return groups
}

function chapter(summary, content, open, level = 'chapter') {
  return `<details class="${level}"${open ? ' open' : ''}>
    <summary>${summary}</summary>
    <div class="chapter-body">${content}</div>
  </details>`
}

function content(tokens, render) {
  const [lead, ...subsections] = divide(tokens, 3)
  const body = [render(lead.tokens)]
  for (const { heading, tokens } of subsections) {
    const title = render([heading])
    const section = render(tokens)
    body.push(subsections.length > 2 ? chapter(title, section, false, 'subchapter') : title + section)
  }
  return body.join('\n')
}

function isIllustration(token) {
  return token.type === 'paragraph' && token.tokens[0]?.type === 'image'
}

function isDirectory(token) {
  return token.type === 'paragraph' && token.tokens[0]?.type === 'link' && token.text.includes(' · ')
}

export function guideContent({ tokens, render, synopsis, name }) {
  const [intro, ...sections] = divide(tokens, 2)
  const title = render([intro.tokens[0]])
  const before = intro.tokens.slice(1)
  const opening = before.filter(token => !isDirectory(token) && !isIllustration(token))
  const illustration = before.filter(isIllustration)
  const context = render(opening)
  const quickStart = name === 'getting-started'
  const blocks = []
  if (quickStart) {
    const install = sections.shift()
    blocks.push(chapter(render([install.heading]), content(install.tokens, render), true))
  }
  const alwaysVisible = ['tls', 'proofs/index'].includes(name)
  if (context.trim() && !alwaysVisible) {
    blocks.push(chapter('<h2>Overview</h2>', context, false))
  }
  for (const { heading, tokens } of sections) {
    blocks.push(chapter(render([heading]), content(tokens, render), false))
  }
  const related = render(before.filter(isDirectory))
  if (related) blocks.push(chapter('<h2>Related pages</h2>', related, false))
  return `${title}
    <p class="guide-lead">${escape(synopsis)}</p>
    ${render(illustration)}
    ${alwaysVisible ? `<div class="scope-note">${context}</div>` : ''}
    <div class="chapter-bar">
      <span>In this guide</span>
      <button type="button" class="more" data-expand="Expand all" data-collapse="Collapse all" hidden>Expand all</button>
    </div>
    ${blocks.join('\n')}`
}
