import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { test } from 'node:test'
import { Marked } from 'marked'
import { parse } from 'parse5'
import { bloodVersion, files, output, read, repository } from '../build/io.mjs'
import { markdownPath } from '../build/markdown.mjs'
import { domain } from '../build/paths.mjs'

const parser = new Marked()
const built = path => readFileSync(join(output, path), 'utf8')
const names = root => readdirSync(root, { recursive: true }).map(name => name.replaceAll('\\', '/'))
const inventory = new Set(names(output))
const pages = [...inventory].filter(path => path.endsWith('.md'))
const examples = ['onboarding', 'publication', 'mirrors']
const guides = names(new URL('../../docs/', import.meta.url)).filter(path => path.endsWith('.md'))

function tokens(markdown) {
  const result = []
  parser.walkTokens(parser.lexer(markdown), token => { result.push(token) })
  return result
}

test('each guide and example has one English Markdown counterpart', () => {
  const routes = guides.map(path => 'docs/' + path.replace(/\.md$/, '.html'))
  routes.push(...examples.map(name => `examples/${name}.html`))
  const paths = routes.map(markdownPath)
  assert.deepEqual(pages.toSorted(), paths.toSorted())
  for (const path of paths) assert(inventory.has(path.replace(/index\.md$/, 'index.html')), path)
  assert.equal(markdownPath('docs/proofs/index.html'), 'docs/proofs/index.md')
  assert.equal(markdownPath('docs/sdk.html'), 'docs/sdk/index.md')
  for (const path of ['docs/index.html', 'examples/index.html', 'sdk.html', 'docs/unknown.html']) {
    assert.equal(markdownPath(path), undefined)
  }
})

test('llms.txt introduces Plasmaflow and links every Markdown page exactly once by topic', () => {
  const text = built('llms.txt')
  assert(text.startsWith('# Plasmaflow\n\n> '))
  for (const phrase of [`Blood ${bloodVersion}`, 'blood pkg fetch', 'blood run onboarding.main --frozen',
    'SQLite', 'PostgreSQL', 'finite workflow declarations', 'assumptions']) assert(text.includes(phrase), phrase)
  const blocks = parser.lexer(text).filter(token => token.type !== 'space')
  assert.equal(blocks.filter(token => token.depth === 1).length, 1)
  const directory = blocks.slice(blocks.findIndex(token => token.depth === 2))
  assert.equal(directory.length % 2, 0)
  const urls = []
  for (const [index, block] of directory.entries()) {
    if (index % 2 === 0) {
      assert.equal(block.depth, 2)
      continue
    }
    assert.equal(block.type, 'list')
    for (const item of block.items) {
      const link = tokens(item.text).find(token => token.type === 'link')
      assert.equal(link?.raw, item.text)
      urls.push(link.href)
    }
  }
  assert.deepEqual(urls.filter(url => url.endsWith('.md')).sort(), pages.map(path => domain + path).sort())
  assert(urls.includes(domain + 'llms-full.txt'))
  assert(urls.includes(repository))
})

function content(markdown) {
  return tokens(markdown).flatMap(token => {
    if (token.type === 'text' && !token.tokens) return [token.text]
    if (token.type === 'link' || token.type === 'image') return [[token.type, token.text]]
    if (token.type === 'html') return [...token.raw.matchAll(/<summary>(.+)<\/summary>/g)].map(match => match[1])
    if (token.type === 'code' || token.type === 'codespan') return [[token.type, token.lang, token.text]]
    return []
  })
}

test('Markdown preserves the guide prose, tables and code samples from the repository', () => {
  for (const guide of guides) {
    const source = 'docs/' + guide
    const page = built(markdownPath(source.replace(/\.md$/, '.html')))
    assert.deepEqual(content(page), content(read(source)), source)
  }
})

test('each walkthrough includes runnable commands and the complete Blood files', () => {
  for (const name of examples) {
    const folder = 'examples/' + name
    const markdown = built(folder + '/index.md')
    const code = tokens(markdown).filter(token => token.type === 'code')
    assert.equal(code[0].text, [
      'blood pkg fetch',
      `blood run ${name}.main --frozen`,
      `blood test ${folder} --engine vm --frozen`,
    ].join('\n'))
    const paths = files(folder).filter(file => file.endsWith('.blood')).map(file => folder + '/' + file)
    assert.equal(code.length, paths.length + 1)
    for (const path of paths) {
      const source = read(path).trimEnd()
      assert(markdown.includes(`## ${path}\n\n\`\`\`blood\n${source}\n\`\`\``), path)
    }
  }
})

test('llms-full.txt contains every standalone document once, with nested headings', () => {
  const chapters = new Map()
  let chapter
  for (const token of parser.lexer(built('llms-full.txt'))) {
    if (token.type === 'heading' && token.depth === 2) {
      assert(!chapters.has(token.text), token.text)
      chapter = []
      chapters.set(token.text, chapter)
    }
    if (chapter) chapter.push(token.type === 'heading' ? token.raw.slice(1) : token.raw)
  }
  assert.equal(chapters.size, pages.length)
  for (const path of pages) {
    const page = built(path)
    const title = page.split('\n')[0].slice(2)
    assert.equal(chapters.get(title)?.join('').trimEnd(), page.trimEnd(), path)
  }
})

function* ids(node) {
  const id = node.attrs?.find(attr => attr.name === 'id')
  if (id) yield id.value
  for (const child of node.childNodes ?? []) yield* ids(child)
}

function checkSource(href) {
  const [kind, branch, ...parts] = href.slice(repository.length + 1).split('/')
  assert.equal(branch, 'main', href)
  const source = statSync(new URL('../../' + parts.join('/'), import.meta.url))
  assert.equal(kind, source.isFile() ? 'blob' : 'tree', href)
}

function checkSiteLink(url, anchors) {
  const path = decodeURIComponent(url.pathname.slice(1))
  const file = path.endsWith('/') ? path + 'index.html' : path
  assert(!path.endsWith('.html') && inventory.has(file), url.href)
  if (!url.hash) return
  if (!anchors.has(file)) anchors.set(file, new Set(ids(parse(built(file)))))
  assert(anchors.get(file).has(decodeURIComponent(url.hash.slice(1))), url.href)
}

test('agent documents contain public, resolvable URLs and no HTML or build paths', () => {
  const anchors = new Map()
  const urls = new Set()
  for (const path of ['llms.txt', 'llms-full.txt', ...pages]) {
    const text = built(path)
    assert.doesNotMatch(text, /file:\/\/|\/Users\/|\/var\/folders\/|\.blood\/web\//)
    for (const token of tokens(text)) {
      assert.notEqual(token.type, 'html', path)
      if (token.type === 'image' || token.type === 'link') urls.add(token.href)
    }
  }
  for (const href of urls) {
    const url = new URL(href)
    assert.equal(url.protocol, 'https:', href)
    if (href.startsWith(repository + '/')) checkSource(href)
    if (url.origin === new URL(domain).origin) checkSiteLink(url, anchors)
  }
  for (const path of ['docs/proofs/#shortest-counterexamples', 'docs/architecture/index.md',
    'docs/inbox/#approvals-and-participants', 'examples/onboarding/#workflow.blood',
    'packages/#plasmaflow', 'docs/assets/architecture.svg']) assert(urls.has(domain + path), path)
})
