import { page } from './layout.mjs'
import { lead, link, next } from './components.mjs'
import { topology } from './topology.mjs'

const components = [
  ['client', 'Client', 'Submit an input and a version. The engine saves the run identity before acknowledging the start.', 'docs/architecture.html#follow-one-leased-run'],
  ['worker', 'Worker', 'Claim the run, call your Blood function and return the next decision. Only a fresh execution permit lets the worker send a request to a provider.', 'docs/agent.html'],
  ['runtime', 'Runtime', 'Walk through the function again. Matching steps consume saved results. A changed request or unread history stops replay.', 'docs/sdk.html#worker-activation'],
  ['engine', 'Engine', 'Check the proposed change against the run’s version, lease and revision. Reject an outdated worker before accepting a new result.', 'docs/protocol.html'],
  ['journal', 'Journal', 'Commit the event and the next wake together. After a restart a new worker can recover the same history from SQLite or PostgreSQL.', 'docs/storage.html'],
]

function handoffs() {
  const rows = components.map(([id, title, copy, target], index) =>
    `<li id="${id}"><span class="eyebrow">0${index + 1}</span><div><h3><a href="${target}">${title}</a></h3><p>${copy}</p></div></li>`)
  return `<ol class="handoffs">${rows.join('')}</ol>`
}

export function architecturePage() {
  const description = 'Runners execute your workflow code. The server keeps the history so another runner can pick up where the first one stopped.'
  page('architecture.html', {
    title: 'Architecture overview', description,
    styles: ['reference', 'topology'],
    content: `<main class="wrap" id="main">
      ${lead('Architecture', 'One server, <em>many runners.</em>', description)}
      <div class="architecture-split">
        ${topology()}
        <section class="roles">
          <h2>Who runs the code?</h2>
          <p>Each runner is a process you deploy with your Blood workflows. It can host several workers. Each worker asks the server for work and reports the result.</p>
          <h2>What does the server do?</h2>
          <p>The server grants time-limited leases and records progress in SQLite or PostgreSQL. Only the current owner can commit a change to that run.</p>
          <h2>What if a runner stops?</h2>
          <p>Another eligible runner can claim the run after the lease expires. Both talk to the server. They never need a direct connection to each other.</p>
          ${link('Run the two-worker example', 'docs/distributed-example.html')}
        </section>
      </div>
      <section class="responsibilities">
        <div class="explanation">
          <h2>Inside a runner.</h2>
          <p>The remote process uses <a href="packages.html#plasmaflow.agent"><code>plasmaflow.agent</code></a>. Its worker calls your workflow with a fresh SDK context. The runtime checks each step against the saved history.</p>
          <p>In embedded mode, <a href="packages.html#plasmaflow.runner"><code>plasmaflow.runner</code></a> connects the same worker to the local engine.</p>
          ${link('See the full protocol', 'docs/architecture.html#follow-one-leased-run')}
        </div>
        ${handoffs()}
      </section>
      ${next([
        ['docs/supervision.html', 'Embedded host', 'Run a reminder workflow and recover it after restarting the host.'],
        ['docs/distributed-example.html', 'Service deployment', 'Run a client, a host and two workers as separate processes.'],
      ])}
    </main>`,
  })
}
