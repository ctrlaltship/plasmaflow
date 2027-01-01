import { synopses } from './synopses.mjs'
import { publishReferences } from './agents.mjs'
import { catalog } from './catalog.mjs'
import { emit, escape, files, icon, read, rootAt } from './io.mjs'
import { lead, link } from './components.mjs'
import { page } from './layout.mjs'
import { renderGuide } from './markdown.mjs'

const topics = [
  ['Introduction', [
    ['getting-started', 'Get started'],
    ['architecture', 'Architecture'],
    ['packages', 'Package boundaries'],
    ['protocol', 'Execution protocol'],
  ]],
  ['Write workflows', [
    ['sdk', 'Workflow SDK'],
    ['operations', 'Operations'],
    ['inbox', 'Durable inbox'],
    ['parallel', 'Parallel operations'],
    ['coordination', 'Locks and children'],
    ['authoring', 'Rehearsal and reports'],
  ]],
  ['Check workflows', [
    ['checks', 'Check a workflow'],
    ['compatibility', 'Compare releases'],
    ['admission', 'Program admission'],
  ]],
  ['Run a host', [
    ['supervision', 'Local supervisor'],
    ['executor', 'Concurrent executor'],
    ['storage', 'SQLite and PostgreSQL'],
    ['audit', 'Checkpoints and audit'],
    ['resolution', 'Interrupted sends'],
    ['lineage', 'Retry a failed run'],
  ]],
  ['Remote workers', [
    ['distributed-example', 'Run across processes'],
    ['agent', 'Worker lifecycle'],
    ['remote-admission', 'Checked workflows'],
    ['remote-scheduling', 'Scheduling'],
    ['remote-parallel', 'Parallel operations'],
    ['remote-coordination', 'Locks and children'],
    ['remote-recovery', 'Recovery'],
  ]],
  ['Transport', [
    ['transport', 'Loopback transport'],
    ['tls', 'TLS connections'],
    ['control-frames', 'Control frames'],
    ['concurrent-ingress', 'Concurrent listeners'],
    ['dispatch-cache', 'Dispatch cache'],
  ]],
  ['Evidence', [
    ['proofs/index', 'Verification ledger'],
    ['testing', 'Testing and review'],
    ['store-refinement', 'Store refinement'],
    ['powercut', 'SQLite power cuts'],
    ['performance', 'Performance'],
    ['queued-results', 'Queue benchmarks'],
    ['roadmap', 'Roadmap'],
  ]],
]

const collection = topics.flatMap(([topic, entries]) =>
  entries.map(([name, label]) => ({ topic, name, label, file: `docs/${name}.html` })))

function guideIndex(current, root) {
  const groups = topics.map(([topic, entries]) => {
    const links = entries.map(([name, label]) => {
      const active = name === current.name ? ' aria-current="page"' : ''
      return `<li><a href="${root}docs/${name}.html"${active}>${label}</a></li>`
    })
    return `<details${topic === current.topic ? ' open' : ''}><summary>${topic}${icon('down', 14)}</summary><ul>${links.join('')}</ul></details>`
  })
  return `<details class="guide-index" name="guide-panel">
    <summary>Browse guides ${icon('down', 16)}</summary>
    <nav aria-label="All guides">
      <label hidden><span class="sr-only">Filter guides</span>
        <input type="search" placeholder="Filter guides" autocomplete="off" spellcheck="false">
      </label>
      <div class="guide-groups">${groups.join('\n')}</div>
      <p role="status" hidden>No matching guides</p>
    </nav>
  </details>`
}

function adjacent(guide, direction, root) {
  if (!guide) return ''
  const label = direction === 'prev' ? 'Previous' : 'Next'
  return `<a href="${root}${guide.file}" rel="${direction}">
    <span>${label} ${icon('right', 16)}</span>${guide.label}
  </a>`
}

function article(current, index, packageIds) {
  const { file, topic, name } = current
  const root = rootAt(file)
  const { html, title, tokens } = renderGuide(name, packageIds, synopses[name])
  const overview = {
    sdk: 'SDK overview',
    architecture: 'Architecture overview',
    packages: 'Package explorer',
  }[name]
  page(file, {
    title, description: synopses[name],
    styles: ['reference', 'guides', ...(name === 'architecture' ? ['topology', 'relations'] : [])], scripts: ['guides'],
    content: `<div class="guide-layout wrap">
      ${guideIndex(current, root)}
      <main id="main">
        <div class="guide-trail">
          <a href="${root}docs/getting-started.html">Docs</a><span aria-hidden="true">/</span>${topic}
          ${overview ? `<a class="guide-overview" href="${root}${name}.html">${overview} ${icon('right', 15)}</a>` : ''}
        </div>
        <article class="guide-article">${html}</article>
        <nav class="guide-pager" aria-label="More guides">
          ${adjacent(collection[index - 1], 'prev', root)}
          ${adjacent(collection[index + 1], 'next', root)}
        </nav>
      </main>
    </div>`,
  })
  return { file, topic, title, tokens }
}

function directory() {
  const description = 'Learn how to build, test and deploy durable Blood workflows with Plasmaflow, from the first step to a multi-worker service.'
  const categories = topics.map(([topic, entries], index) => {
    const links = entries.map(([name, label]) => `<li><a href="${name}.html">
      <span>${escape(label)}</span><p>${escape(synopses[name])}</p>
    </a></li>`)
    return `<details${index === 0 ? ' open' : ''}><summary>${escape(topic)}</summary>
      <ul class="topic-list">${links.join('')}</ul></details>`
  })
  page('docs/index.html', {
    title: 'Docs',
    description,
    styles: ['reference', 'finder'],
    content: `<main class="wrap finder" id="main">
      ${lead('Plasmaflow', 'Docs', description)}
      ${link('Get started', 'getting-started.html')}
      <section class="directory" aria-label="All guides">${categories.join('')}</section>
    </main>`,
  })
}

export function guides(packages = catalog()) {
  directory()
  const sources = [...files('docs').filter(name => name.endsWith('.md')), 'proofs/index.md']
  const listed = new Set(collection.map(entry => `${entry.name}.md`))
  if (listed.size !== collection.length) throw new Error('Duplicate guide in navigation')
  for (const source of sources) {
    if (!listed.has(source)) throw new Error(`Add docs/${source} to the guide navigation`)
  }
  for (const folder of ['assets', 'results']) {
    for (const name of files(`docs/${folder}`)) {
      if (!/\.(svg|json)$/.test(name)) continue
      const path = `docs/${folder}/${name}`
      emit(path, read(path))
    }
  }
  const packageIds = new Map(packages.map(item => [item.path, item.name]))
  const articles = collection.map((current, index) => article(current, index, packageIds))
  publishReferences(articles, packageIds)
}
