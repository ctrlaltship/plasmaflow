import { Marked } from 'marked'
import { parseFragment } from 'parse5'
import { exampleCommands, examples } from './examples.mjs'
import { bloodVersion, emit, files, read, repository } from './io.mjs'
import { destination, markdownPath } from './markdown.mjs'
import { domain, route } from './paths.mjs'

const parser = new Marked()
const origin = new URL(domain).origin
const summary = '> Plasmaflow is a durable workflow engine written in pure Blood. A workflow is a function that can pause for a timer, a signal or a human decision and resume on another worker.'

// Reuse the HTML guide resolver for source files, packages and nested guides.
// Fragments need a real HTML anchor. Whole guides can link directly to Markdown.
function referenceURL(href, base = domain) {
  const target = new URL(href, base)
  if (target.origin !== origin || !target.pathname.endsWith('.html')) return target.href
  const logical = target.pathname.slice(1)
  const alternate = target.hash ? undefined : markdownPath(logical)
  target.pathname = alternate ?? route(logical, 'en')
  return target.href
}

function visibleText(node) {
  return node.value ?? (node.childNodes ?? []).map(visibleText).join('')
}

// Preserve the authors' formatting, including tables, inline code and fences.
// Only change destinations that the Markdown lexer recognized as links.
function referenceBlock(block, resolve) {
  if (block.type === 'html') {
    const text = visibleText(parseFragment(block.raw)).trim()
    return text ? `**${text}**` : ''
  }
  let result = ''
  let cursor = 0
  parser.walkTokens([block], token => {
    if (token.type !== 'link' && token.type !== 'image') return
    const index = block.raw.indexOf(token.raw, cursor)
    if (index < 0) throw new Error(`Missing Markdown link ${token.raw}`)
    const label = token.raw.slice(0, token.raw.lastIndexOf(']') + 1)
    result += block.raw.slice(cursor, index) + `${label}(${resolve(token.href)})`
    cursor = index + token.raw.length
  })
  return result + block.raw.slice(cursor)
}

function guideReference({ file, topic, title, tokens }, packageIds) {
  const source = file.replace(/\.html$/, '.md')
  const resolve = href => referenceURL(destination(source, href, packageIds), domain + file)
  const markdown = tokens.map(token => referenceBlock(token, resolve)).join('').trimEnd()
  return { topic, title, path: markdownPath(file), markdown }
}

function exampleReference([name, example]) {
  const folder = `examples/${name}`
  const file = folder + '.html'
  const sources = files(folder).filter(path => path.endsWith('.blood') && path !== 'workflow.blood')
  const steps = example.points.map(([time, title, detail]) => `- **${time} · ${title}.** ${detail}`)
  const blocks = [
    `# ${example.title}`,
    example.intro,
    `[Walkthrough](${domain}${route(file, 'en')}) · [${example.feature}](${referenceURL(example.guide)})`,
    '## Run locally',
    `Use [Blood ${bloodVersion}](${domain}docs/getting-started/#install) in the repository root. The example uses simulated services.`,
    `\`\`\`sh\n${exampleCommands(name)}\n\`\`\``,
    steps.join('\n'),
    example.lesson,
  ]
  for (const source of ['workflow.blood', ...sources]) {
    const path = `${folder}/${source}`
    blocks.push(`## ${path}`, `\`\`\`blood\n${read(path).trimEnd()}\n\`\`\``)
  }
  const title = `${example.title} · ${example.feature}`
  return { topic: 'Examples', title, path: markdownPath(file), markdown: blocks.join('\n\n') }
}

function directory(entries) {
  const sections = [
    '# Plasmaflow',
    summary,
    'The engine commits named steps and their results to a journal. A worker replays the function from the beginning and reuses matching results. An interrupted external request can still be in flight, so a missing reply alone cannot justify a retry.',
    'Embed a worker in your application or run a service with separate workers. A runner hosts a worker pool and the registered programs. Use SQLite or PostgreSQL to recover after a process restart. A memory journal lasts only for the life of its host.',
    `Install Blood ${bloodVersion} and a compatible native toolchain. From a repository checkout, run \`blood pkg fetch\` and then \`blood run onboarding.main --frozen\` to rehearse seven days on a virtual clock.`,
    'The checker explores finite workflow declarations. Each proof has a stated domain and assumptions. The results do not establish correctness for arbitrary Blood callbacks or a complete distributed deployment.',
  ]
  for (const [topic, pages] of Map.groupBy(entries, entry => entry.topic)) {
    const links = pages.map(page => `- [${page.title}](${domain}${page.path})`)
    sections.push(`## ${topic}`, links.join('\n'))
  }
  sections.push('## Reference', [
    `- [All guides and runnable examples in one Markdown file](${domain}llms-full.txt)`,
    `- [MIT license](${domain}license/)`,
    `- [Source repository](${repository})`,
  ].join('\n'))
  return sections.join('\n\n') + '\n'
}

// Demote only Markdown headings, leaving comments inside code samples intact.
function chapter({ markdown }) {
  return parser.lexer(markdown).map(token => token.type === 'heading' ? '#' + token.raw : token.raw).join('')
}

export function publishReferences(articles, packageIds) {
  const guides = articles.map(article => guideReference(article, packageIds))
  const walkthroughs = Object.entries(examples).map(exampleReference)
  const entries = [...guides, ...walkthroughs]
  for (const { path, markdown } of entries) emit(path, markdown + '\n')
  emit('llms.txt', directory(entries))
  emit('llms-full.txt', ['# Plasmaflow', summary, ...entries.map(chapter)].join('\n\n') + '\n')
}
