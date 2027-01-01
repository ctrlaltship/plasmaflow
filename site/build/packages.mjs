import { interfaceMessages } from './locales.mjs'
import { picker } from './picker.mjs'
import { escape, icon } from './io.mjs'
import { page } from './layout.mjs'
import { lead, next } from './components.mjs'

const examples = new Set(['onboarding', 'publication', 'mirrors'])

function edges(names, known) {
  if (!names.length) return '<span class="no-edges">None</span>'
  return names.map(name => known.has(name)
    ? `<a class="edge" translate="no" href="#${name}">${name}</a>`
    : `<span class="edge external" translate="no">${name} <small>Blood</small></span>`
  ).join('')
}

function packageRow(item, known) {
  const { name, path, description, deps, tests, consumers, caps } = item
  const body = [
    ['Depends on', edges(deps, known)],
    ['Used by', edges(consumers, known)],
    ['Test dependencies', edges(tests, known)],
    ['Capabilities', caps.length ? caps.map(cap => `<code>.${cap}</code>`).join('') : '<span class="no-edges">None</span>'],
  ]
  const walkthrough = examples.has(name) ? `<a class="more" href="examples/${name}.html">Walk through the example ${icon('right')}</a>` : ''
  return `<details class="package" id="${name}">
    <summary>
      <code>${name}</code>
      <span>${escape(description)}</span>
      <span class="dep-count" title="Direct dependencies">${deps.length}</span>
      <span class="expand" aria-hidden="true"></span>
    </summary>
    <div class="package-detail">
      <div><code>${path}/package.blood</code>${walkthrough}</div>
      <dl>${body.map(([key, value]) => `<div><dt>${key}</dt><dd>${value}</dd></div>`).join('')}</dl>
    </div>
  </details>`
}

function explorer(items) {
  const names = new Set(items.map(item => item.name))
  const groups = [...new Set(items.map(item => item.group))]
  const layers = groups.map((group, i) => {
    const packages = items.filter(item => item.group === group)
    return `<section class="package-group" data-group="${i}">
      <h2>${escape(group)} <span>${packages.length}</span></h2>
      ${packages.map(item => packageRow(item, names)).join('')}
    </section>`
  })
  return `<section id="explorer" aria-label="Package explorer">
    <div class="filters" hidden>
      <label class="find"><span class="sr-only">Find a package</span>
        <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><circle cx="10" cy="10" r="6.8"/><path d="m15 15 6 6"/></svg>
        <input type="search" aria-controls="packages" placeholder="Search by name or responsibility" autocomplete="off" spellcheck="false">
      </label>
      ${picker('layers', 'Filter by layer', [
        ['', 'All layers'], ...groups.map((group, i) => [String(i), group]),
      ], { selected: '' })}
      <output aria-live="polite" data-count="${items.length}">${interfaceMessages.packages}</output>
    </div>
    <p class="search-help">Select a package to see dependencies and capabilities. <small>Blood</small> marks a toolchain package.</p>
    <div id="packages">${layers.join('')}</div>
    <div class="empty-search" hidden><h2>No matching packages</h2><button class="more" type="button">Clear filters ${icon('right')}</button></div>
  </section>`
}

export function packagePage(items) {
  const description = 'Write workflows with plasmaflow. Start and inspect runs with plasmaflow.client. Choose storage and transport in your host.'
  page('packages.html', {
    title: 'Package explorer',
    description,
    styles: ['reference', 'packages'],
    scripts: ['packages'],
    content: `<main class="wrap" id="main">
      ${lead('Workspace', 'Package <em>explorer.</em>', description)}
      ${explorer(items)}
      ${next([
        ['architecture.html', 'Follow a run', 'See how the pieces connect in a single process or a service.'],
        ['docs/packages.html#enforcement', 'Dependency rules', 'Check the exact allowed dependencies and capabilities.'],
      ])}
    </main>`,
  })
}
