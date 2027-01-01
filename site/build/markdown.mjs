import { guideContent, paragraphs } from './reading.mjs'
import { relations } from './relations.mjs'
import { synopses } from './synopses.mjs'
import { topology } from './topology.mjs'
import { basename, dirname, relative } from 'node:path/posix'
import { renderMermaidSVG } from 'beautiful-mermaid'
import GithubSlugger from 'github-slugger'
import { Marked, Renderer, TextRenderer } from 'marked'
import { codeBlock } from './components.mjs'
import { emit, escape, exists, icon, read, repository } from './io.mjs'

const examples = new Set(['onboarding', 'publication', 'mirrors'])
const syntax = { sh: 'Shell', text: 'Output', blood: 'Blood', json: 'JSON' }
const palette = {
  font: 'Arial', padding: 24, bg: '#ffffff', fg: '#23232e', muted: '#50515f',
  line: '#898992', accent: '#c42f4a', surface: '#fcfbfa', border: '#cdcbd0',
}

export function markdownPath(file) {
  const guide = file.match(/^docs\/(.+)\.html$/)
  const example = file.match(/^examples\/([^/]+)\.html$/)
  if (guide && Object.hasOwn(synopses, guide[1]) || example && examples.has(example[1])) {
    return file.replace(/(?:\/index)?\.html$/, '/index.md')
  }
}

function localTarget(path, hash, packageIds) {
  if (path === 'LICENSE') return 'license.html'
  if (path === 'README.md') return 'index.html'
  if (path.startsWith('docs/')) return path.replace(/\.md$/, '.html')
  if (path === 'packages/sdk' && hash === '#handling-a-failed-step') return 'sdk.html'

  const example = path.match(/^examples\/([^/]+)(?:\/([^/]+\.blood))?$/)
  if (example && examples.has(example[1])) {
    return `examples/${example[1]}.html${example[2] ? '#' + example[2] : ''}`
  }

  const folder = path.replace(/\/package\.blood$/, '')
  if (!hash && packageIds.has(folder) && (folder !== path || /^(packages|adapters)\//.test(path))) {
    return `packages.html#${packageIds.get(folder)}`
  }
}

// Resolve in the repository first. A link from the proofs ledger is one level deeper.
export function destination(source, href, packageIds) {
  if (href.startsWith('#') || /^https?:\/\//.test(href)) return href
  const url = new URL(href, `file:///${source}`)
  if (url.protocol !== 'file:' || url.host) throw new Error(`Unexpected link in ${source}: ${href}`)
  const path = decodeURIComponent(url.pathname.slice(1)).replace(/\/$/, '')
  if (!exists(path)) throw new Error(`Missing reference in ${source}: ${href}`)
  const target = localTarget(path, url.hash, packageIds)
  if (target) return relative(dirname(source), target) + url.search + url.hash
  const kind = basename(path).includes('.') ? 'blob' : 'tree'
  return `${repository}/${kind}/main/${path}${url.search}${url.hash}`
}

function diagram(text, label) {
  // Mermaid permits comma-separated keys. The SVG renderer reads whitespace-separated keys.
  const input = text.startsWith('erDiagram') ? text.replace(/\b(PK|FK|UK),\s*(?=PK|FK|UK)/g, '$1 ') : text
  const svg = renderMermaidSVG(input, palette)
    .replace(/^[ \t]*@import url\(.*\);\n/gm, '')
    .replace('<style>', () => `<title>${escape(label)}</title>\n<style>`)
  if (svg.includes('@import') || svg.includes('fonts.googleapis.com')) throw new Error(`Remote font in ${label}`)
  return svg
}

// Reserve the diagram's space before loading so section links land on the right heading.
function dimensions(svg) {
  const box = svg.match(/\bviewBox="0 0 ([\d.]+) ([\d.]+)"/)
  if (!box) throw new Error('Missing diagram bounds')
  return `width="${Math.round(box[1])}" height="${Math.round(box[2])}"`
}

class GuideRenderer extends Renderer {
  slugger = new GithubSlugger()
  plain = new TextRenderer()
  headings = []
  snippets = 0
  diagrams = 0

  constructor(source, packageIds) {
    super()
    this.source = source
    this.packageIds = packageIds
  }

  heading({ tokens, depth }) {
    const title = this.parser.parseInline(tokens, this.plain)
    const id = this.slugger.slug(title)
    this.headings.push({ id, title, depth })
    const anchor = `<a class="permalink" href="#${id}" aria-label="Link to ${escape(title)}"></a>`
    return `<h${depth} id="${id}">${this.parser.parseInline(tokens)}${anchor}</h${depth}>\n`
  }

  paragraph(token) {
    if (token.tokens[0].type === 'image' && token.tokens[0].href === 'assets/architecture.svg') {
      return topology('../')
    }
    if (token.tokens[0].type === 'link' && token.text.includes(' · ')) {
      return `<p class="related">${this.parser.parseInline(token.tokens)}</p>\n`
    }
    if (token.raw.length < 310) return super.paragraph(token)
    return paragraphs(token.tokens).map(tokens => super.paragraph({ ...token, tokens })).join('')
  }

  link(token) {
    return super.link({ ...token, href: destination(this.source, token.href, this.packageIds) })
  }

  image(token) {
    const href = destination(this.source, token.href, this.packageIds)
    let image = super.image({ ...token, href })
    if (href.endsWith('.svg')) {
      const path = new URL(token.href, `file:///${this.source}`).pathname.slice(1)
      image = image.replace('<img ', `<img ${dimensions(read(path))} `)
    }
    return `<a class="guide-image" href="${escape(href)}">${image}</a>`
  }

  code({ text, lang }) {
    if (lang === 'mermaid') {
      if (this.source === 'docs/architecture.md') return relations(text)
      const file = `docs/diagrams/${basename(this.source, '.md')}-${++this.diagrams}.svg`
      const label = this.headings.at(-1).title
      const svg = diagram(text, label)
      emit(file, svg)
      const url = relative(dirname(this.source), file)
      return `<figure class="guide-diagram">
        <a href="${url}"><img loading="lazy" ${dimensions(svg)} src="${url}" alt="${escape(label)}">
          <span>Open full diagram ${icon('out', 15)}</span></a>
      </figure>\n`
    }
    return codeBlock(`snippet-${++this.snippets}`, syntax[lang] ?? 'Code', text, lang)
  }

  table(token) {
    const columns = token.header.map(cell => this.parser.parseInline(cell.tokens, this.plain))
    return `<div class="table-scroll" tabindex="0" role="region" aria-label="${escape(columns.join(', '))}">
      ${super.table(token)}
    </div>\n`
  }
}

export function renderGuide(name, packageIds, synopsis) {
  const source = `docs/${name}.md`
  const renderer = new GuideRenderer(source, packageIds)
  const parser = new Marked()
  const tokens = parser.lexer(read(source))
  const render = items => parser.parser(items, { renderer })
  const html = guideContent({ tokens, render, name, synopsis })
  const title = renderer.headings[0]?.title
  if (!title || !synopsis) throw new Error(`Missing heading or introduction in ${source}`)
  return { html, title, tokens }
}
