import { page } from './layout.mjs'
import { link } from './components.mjs'
import { bloodVersion, escape, icon, read } from './io.mjs'

function anatomy() {
  const steps = [
    ['SDK', 'Describe the work', 'The function asks for a welcome email and a seven-day wait. The SDK gives each request a stable name.', 'sdk.html'],
    ['Worker', 'Run the handler', 'A worker calls the mail service with a permit for this attempt and reports the receipt.', 'architecture.html#worker'],
    ['Journal', 'Keep the deadline', 'The engine commits results and a wake time. SQLite or PostgreSQL keeps them across restarts.', 'architecture.html#journal'],
    ['Runtime', 'Resume the function', 'A fresh worker replays the saved results. At the deadline the function advances to the plan check.', 'architecture.html#runtime'],
  ]
  return `<section class="home-section anatomy" aria-labelledby="anatomy">
    <div class="section-heading">
      <h2 id="anatomy">What survives a restart?</h2>
      ${link('Explore the architecture', 'architecture.html')}
    </div>
    <ol class="route">
      ${steps.map(([role, title, text, target]) => `<li><a href="${target}"><span class="route-role">${role}</span><h3>${title}</h3><p>${text}</p></a></li>`).join('')}
    </ol>
    <p class="recovery-footnote">Lost a mail receipt? The worker checks for evidence before retrying. ${link('See how recovery works', 'docs/protocol.html#interrupted-operations')}</p>
  </section>`
}

function toolkit(count) {
  const parts = [
    ['plasmaflow', 'Workflow SDK', 'Write typed steps, wait for an approval or race independent calls.'],
    ['plasmaflow.client', 'Client', 'Start a run, inspect its state and send a signal.'],
    ['plasmaflow.runner', 'Runner', 'Connect workers to durable sessions and operation handlers.'],
    ['plasmaflow.server', 'Server', 'Expose the engine to applications in other processes.'],
    ['plasmaflow.sql', 'SQL journal', 'Commit history and wake times in the same transaction.'],
    ['plasmaflow.certify', 'Verification', 'Explore a finite workflow and replay a failing path.'],
  ]
  return `<section class="home-section toolkit" aria-labelledby="toolkit">
    <div class="guide-copy">
      <h2 id="toolkit">Choose the pieces<br>your app needs.</h2>
      <p>Start with the SDK and a virtual clock. Add a database or remote workers as your application grows.</p>
      ${link('Read the SDK guide', 'sdk.html')}
      ${link('Browse all {n} packages', 'packages.html', { count })}
    </div>
    <ul>${parts.map(([name, role, purpose]) => `<li><a href="packages.html#${name}"><div><strong>${role}</strong><code>${name}</code></div><p>${escape(purpose)}</p>${icon('right')}</a></li>`).join('')}</ul>
  </section>`
}

function resources() {
  const links = [
    ['Verification', 'What the finite models prove', 'docs/proofs/index.html'],
    ['Performance', 'Measured latency and allocations', 'docs/performance.html'],
    ['Deployment', 'Run the client, host and workers', 'docs/distributed-example.html'],
    ['Recovery', 'Resolve an interrupted operation', 'docs/resolution.html'],
  ]
  return `<section class="guide reading" aria-labelledby="guides-title">
    <div class="guide-copy">
      <h2 id="guides-title">Go deeper.</h2>
      <p>Inspect a counterexample, reproduce a benchmark or follow a real workflow across processes.</p>
      ${link('Browse the documentation', 'docs/getting-started.html')}
    </div>
    <ul>${links.map(([title, detail, href]) => `<li><a href="${href}">${title} <span>${detail}</span>${icon('right')}</a></li>`).join('')}</ul>
  </section>`
}

export function home(examples, count) {
  const content = read('site/index.html')
    .replaceAll('{{bloodVersion}}', bloodVersion)
    .replace('<!-- examples -->', () => examples)
    .replace('<!-- inside -->', () => anatomy() + toolkit(count) + resources())
  page('index.html', {
    title: 'Plasmaflow — Durable workflows in pure Blood',
    description: 'Plasmaflow is a durable workflow engine for Blood. Run it in your app or on a server with SQLite or PostgreSQL. Workers resume from recorded steps after a crash.',
    content,
    styles: ['examples', 'home'],
    scripts: ['replay'],
  })
}
